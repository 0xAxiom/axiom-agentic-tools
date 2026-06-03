#!/usr/bin/env node
/**
 * One-shot ETH→USDC swap on Base via Uniswap V3.
 *
 * Strategy (3 txs):
 *   1. WETH9.deposit{value: amountIn}()        — wrap
 *   2. WETH9.approve(SwapRouter02, amountIn)   — approve
 *   3. SwapRouter02.exactInputSingle(WETH→USDC, fee=500, recipient=us)
 *
 * Amount: 5% of current ETH balance (or PCT env override).
 * Slippage: 2% min — fine for $7-ish swaps.
 *
 * Reads NET_PRIVATE_KEY from env. Never logs the key.
 */

import { createWalletClient, createPublicClient, http, encodeFunctionData, parseAbi, formatEther, formatUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";

const RPC = process.env.BASE_RPC_URL || "https://mainnet.base.org";
const PCT = Number(process.env.PCT || 5);   // % of ETH balance
const SLIPPAGE_BPS = Number(process.env.SLIPPAGE_BPS || 200);  // 2%

const WETH = "0x4200000000000000000000000000000000000006";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const ROUTER = "0x2626664c2603336E57B271c5C0b26F421741e481";  // SwapRouter02 on Base
const QUOTER = "0x3d4e44Eb1374240CE5F1B871ab261CD16335B76a";  // QuoterV2 on Base
const POOL_FEE = 500;  // 0.05% tier — deepest WETH/USDC pool on Base

const WETH_ABI = parseAbi([
  "function deposit() payable",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
]);

const ROUTER_ABI = parseAbi([
  "function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96)) payable returns (uint256 amountOut)",
]);

const USDC_ABI = parseAbi([
  "function balanceOf(address) view returns (uint256)",
]);

const QUOTER_ABI = parseAbi([
  "function quoteExactInputSingle((address tokenIn, address tokenOut, uint256 amountIn, uint24 fee, uint160 sqrtPriceLimitX96)) returns (uint256 amountOut, uint160 sqrtPriceX96After, uint32 initializedTicksCrossed, uint256 gasEstimate)",
]);

function die(msg) { process.stderr.write(`✗ ${msg}\n`); process.exit(1); }
function out(msg) { process.stdout.write(msg + "\n"); }

async function main() {
  const pk = process.env.NET_PRIVATE_KEY;
  if (!pk) die("NET_PRIVATE_KEY not set");
  if (!/^0x[0-9a-fA-F]{64}$/.test(pk)) die("NET_PRIVATE_KEY format invalid");

  const account = privateKeyToAccount(pk);
  const pub = createPublicClient({ chain: base, transport: http(RPC) });
  const wallet = createWalletClient({ account, chain: base, transport: http(RPC) });

  // ── pre-state
  const ethBalance = await pub.getBalance({ address: account.address });
  const usdcBalanceBefore = await pub.readContract({
    address: USDC, abi: USDC_ABI, functionName: "balanceOf", args: [account.address],
  });

  out(`==> ETH→USDC swap on Base via Uniswap V3`);
  out(`    wallet     : ${account.address}`);
  out(`    ETH        : ${formatEther(ethBalance)} ETH`);
  out(`    USDC (now) : ${formatUnits(usdcBalanceBefore, 6)} USDC`);

  // ── amount: PCT% of ETH balance
  const amountIn = (ethBalance * BigInt(Math.round(PCT * 100))) / 10000n;
  if (amountIn <= 0n) die("computed amountIn = 0");

  // Reserve some ETH for gas — refuse if amountIn would consume >90% of balance
  if (amountIn * 10n > ethBalance * 9n) die("amountIn too large vs balance");

  out(`    swap in    : ${formatEther(amountIn)} ETH (= ${PCT}% of balance)`);

  // ── quote
  let quoted;
  try {
    const result = await pub.simulateContract({
      address: QUOTER, abi: QUOTER_ABI, functionName: "quoteExactInputSingle",
      args: [{
        tokenIn: WETH, tokenOut: USDC, amountIn, fee: POOL_FEE, sqrtPriceLimitX96: 0n,
      }],
      account,
    });
    quoted = result.result[0];
  } catch (err) {
    die(`quoter failed: ${err.shortMessage || err.message}`);
  }

  const amountOutMin = (quoted * BigInt(10000 - SLIPPAGE_BPS)) / 10000n;
  out(`    quote      : ${formatUnits(quoted, 6)} USDC (~$${(Number(quoted) / 1e6).toFixed(4)})`);
  out(`    min out    : ${formatUnits(amountOutMin, 6)} USDC (slippage ${SLIPPAGE_BPS / 100}%)`);

  // ── 1. wrap ETH to WETH
  out(`\n[1/3] wrap ETH→WETH`);
  const wrapHash = await wallet.writeContract({
    address: WETH, abi: WETH_ABI, functionName: "deposit", value: amountIn,
  });
  out(`      tx: ${wrapHash}`);
  const wrapRcpt = await pub.waitForTransactionReceipt({ hash: wrapHash });
  if (wrapRcpt.status !== "success") die(`wrap reverted, see ${wrapHash}`);
  out(`      ✓ wrapped (gas: ${wrapRcpt.gasUsed})`);

  // ── 2. approve WETH
  out(`\n[2/3] approve WETH for router`);
  const approveHash = await wallet.writeContract({
    address: WETH, abi: WETH_ABI, functionName: "approve", args: [ROUTER, amountIn],
  });
  out(`      tx: ${approveHash}`);
  const approveRcpt = await pub.waitForTransactionReceipt({ hash: approveHash });
  if (approveRcpt.status !== "success") die(`approve reverted, see ${approveHash}`);
  out(`      ✓ approved (gas: ${approveRcpt.gasUsed})`);

  // ── 3. swap
  out(`\n[3/3] exactInputSingle WETH→USDC`);
  const swapHash = await wallet.writeContract({
    address: ROUTER, abi: ROUTER_ABI, functionName: "exactInputSingle",
    args: [{
      tokenIn: WETH, tokenOut: USDC, fee: POOL_FEE,
      recipient: account.address, amountIn, amountOutMinimum: amountOutMin,
      sqrtPriceLimitX96: 0n,
    }],
  });
  out(`      tx: ${swapHash}`);
  const swapRcpt = await pub.waitForTransactionReceipt({ hash: swapHash });
  if (swapRcpt.status !== "success") die(`swap reverted, see ${swapHash}`);
  out(`      ✓ swapped (gas: ${swapRcpt.gasUsed})`);

  // ── post-state
  const ethBalanceAfter = await pub.getBalance({ address: account.address });
  const usdcBalanceAfter = await pub.readContract({
    address: USDC, abi: USDC_ABI, functionName: "balanceOf", args: [account.address],
  });
  const usdcReceived = usdcBalanceAfter - usdcBalanceBefore;

  out(`\n==> post-state`);
  out(`    ETH        : ${formatEther(ethBalanceAfter)} ETH (Δ ${formatEther(ethBalanceAfter - ethBalance)})`);
  out(`    USDC       : ${formatUnits(usdcBalanceAfter, 6)} USDC (received +${formatUnits(usdcReceived, 6)})`);
  out(`    basescan   : https://basescan.org/tx/${swapHash}`);
}

main().catch(err => die(`unexpected: ${err.shortMessage || err.message}\n${err.stack || ""}`));
