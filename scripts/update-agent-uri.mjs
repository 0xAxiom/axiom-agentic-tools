#!/usr/bin/env node
/**
 * scripts/update-agent-uri.mjs
 *
 * One-shot: call setAgentURI(1183, NEW_URI) on the Base ERC-8004 registry
 * at 0x8004A169FB4a3325136EB29fA0ceB6D2e539a432 using the treasury wallet
 * key from env (NET_PRIVATE_KEY). Refreshes the metadata 8004scan crawls
 * for Axiom (agentId 1183).
 *
 * Pre-conditions verified before sending:
 *   1. isAuthorizedOrOwner(treasury, 1183) == true
 *   2. current tokenURI != NEW_URI (idempotency — don't re-spend if already set)
 *   3. wallet has > tx cost ETH on Base
 *
 * Env:
 *   NET_PRIVATE_KEY   the operator key authorized for the agent ID, 0x +
 *                     64 hex chars. Read once, never logged.
 *
 * Usage (hydrate from any secret store):
 *   export NET_PRIVATE_KEY=0x<64-hex-chars>
 *   # or, e.g., from macOS Keychain:
 *   export NET_PRIVATE_KEY=$(security find-generic-password \
 *                             -a "$USER" -s 'net-private-key' -w)
 *   node scripts/update-agent-uri.mjs
 */

import { createWalletClient, createPublicClient, http, encodeFunctionData } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";

const REGISTRY = "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432";
const AGENT_ID = 1183n;
const NEW_URI = process.env.NEW_URI || "https://www.clawbots.org/.well-known/agent-registration.json";
const RPC = process.env.BASE_RPC_URL || "https://mainnet.base.org";

const ABI = [
  { name: "setAgentURI", type: "function", inputs: [{ type: "uint256" }, { type: "string" }], outputs: [], stateMutability: "nonpayable" },
  { name: "tokenURI",    type: "function", inputs: [{ type: "uint256" }], outputs: [{ type: "string" }], stateMutability: "view" },
  { name: "isAuthorizedOrOwner", type: "function", inputs: [{ type: "address" }, { type: "uint256" }], outputs: [{ type: "bool" }], stateMutability: "view" },
];

function die(msg, code = 1) { process.stderr.write(`\n✗ ${msg}\n`); process.exit(code); }

async function main() {
  const pk = process.env.NET_PRIVATE_KEY;
  if (!pk) die("NET_PRIVATE_KEY env required");
  if (!/^0x[0-9a-fA-F]{64}$/.test(pk)) die("NET_PRIVATE_KEY must be 0x + 64 hex chars");

  const account = privateKeyToAccount(pk);
  const wallet  = createWalletClient({ account, chain: base, transport: http(RPC) });
  const reader  = createPublicClient({ chain: base, transport: http(RPC) });

  process.stdout.write(`==> ERC-8004 setAgentURI\n`);
  process.stdout.write(`    signer      : ${account.address}\n`);
  process.stdout.write(`    registry    : ${REGISTRY}\n`);
  process.stdout.write(`    agentId     : ${AGENT_ID}\n`);
  process.stdout.write(`    new URI     : ${NEW_URI}\n\n`);

  // Pre-check 1: authorization
  const authorized = await reader.readContract({ address: REGISTRY, abi: ABI, functionName: "isAuthorizedOrOwner", args: [account.address, AGENT_ID] });
  if (!authorized) die(`signer ${account.address} not authorized for agent ${AGENT_ID}`);
  process.stdout.write(`    authorized  : ✓\n`);

  // Pre-check 2: idempotency
  const current = await reader.readContract({ address: REGISTRY, abi: ABI, functionName: "tokenURI", args: [AGENT_ID] });
  process.stdout.write(`    current URI : ${current}\n`);
  if (current === NEW_URI) {
    process.stdout.write(`    ✓ already set to NEW_URI — nothing to do.\n`);
    process.exit(0);
  }

  // Pre-check 3: balance
  const bal = await reader.getBalance({ address: account.address });
  process.stdout.write(`    balance     : ${Number(bal) / 1e18} ETH\n`);
  if (bal < 100_000_000_000_000n) die(`balance < 0.0001 ETH — fund the wallet first`);

  // Build + estimate
  const data = encodeFunctionData({ abi: ABI, functionName: "setAgentURI", args: [AGENT_ID, NEW_URI] });
  const gas = await reader.estimateGas({ account: account.address, to: REGISTRY, data, value: 0n });
  const gasPrice = await reader.getGasPrice();
  const txCost = gas * gasPrice;
  process.stdout.write(`    gas estimate: ${gas} units × ${Number(gasPrice) / 1e9} gwei = ${Number(txCost) / 1e18} ETH\n\n`);

  // Send
  const hash = await wallet.sendTransaction({ to: REGISTRY, data, value: 0n, gas });
  process.stdout.write(`    tx hash     : ${hash}\n`);
  process.stdout.write(`    basescan    : https://basescan.org/tx/${hash}\n\n`);

  // Wait for receipt
  process.stdout.write(`    waiting for confirmation…\n`);
  const receipt = await reader.waitForTransactionReceipt({ hash, timeout: 60_000 });
  process.stdout.write(`    block       : ${receipt.blockNumber}\n`);
  process.stdout.write(`    status      : ${receipt.status}\n`);
  process.stdout.write(`    gas used    : ${receipt.gasUsed}\n\n`);

  if (receipt.status !== "success") die("tx reverted");

  // Post-check
  const after = await reader.readContract({ address: REGISTRY, abi: ABI, functionName: "tokenURI", args: [AGENT_ID] });
  process.stdout.write(`    new tokenURI: ${after}\n`);
  if (after !== NEW_URI) die(`mismatch — expected ${NEW_URI}, got ${after}`);

  process.stdout.write(`\n✓ agentURI updated. 8004scan will refresh on next crawl.\n`);
  process.stdout.write(`  Verify: https://8004scan.io/agents/base/${AGENT_ID}\n`);
}

main().catch(err => die(`unexpected: ${err.message}`));
