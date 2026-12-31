/**
 * wallet-portfolio handler
 *
 * Fetches token balances for a Base/Ethereum address using:
 * - Public Base RPC (eth_call for ERC-20 balanceOf + eth_getBalance for ETH)
 * - DeFiLlama coins API for USD prices
 *
 * Tokens tracked: ETH, USDC, WETH, AXIOM, BNKR
 */

import { AgenticToolError } from "../../api/_lib/errors.mjs";

const BASE_RPC = "https://mainnet.base.org";
const LLAMA_PRICES = "https://coins.llama.fi/prices/current";
const UA = "axiom-agentic-tools/wallet-portfolio (+https://github.com/0xAxiom/axiom-agentic-tools)";

// Token definitions on Base mainnet
const TOKENS = [
  {
    symbol: "USDC",
    name: "USD Coin",
    contract: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    decimals: 6,
    llamaId: "base:0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  },
  {
    symbol: "WETH",
    name: "Wrapped Ether",
    contract: "0x4200000000000000000000000000000000000006",
    decimals: 18,
    llamaId: "base:0x4200000000000000000000000000000000000006",
  },
  {
    symbol: "AXIOM",
    name: "Axiom",
    contract: "0xf3Ce5d3440d7E29D7Ed3c83F20b27Cf44ef51B07",
    decimals: 18,
    llamaId: "base:0xf3Ce5d3440d7E29D7Ed3c83F20b27Cf44ef51B07",
  },
  {
    symbol: "BNKR",
    name: "Bankr",
    contract: "0x22aF33FE49fD1Fa80c7149773dDe5890D3c76F3b",
    decimals: 18,
    llamaId: "base:0x22aF33FE49fD1Fa80c7149773dDe5890D3c76F3b",
  },
];

// ERC-20 balanceOf selector: keccak256("balanceOf(address)") = 0x70a08231
const BALANCE_OF_SELECTOR = "0x70a08231";

let _rpcId = 1;

async function rpcBatch(calls, timeout = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await globalThis.fetch(BASE_RPC, {
      method: "POST",
      signal: ctrl.signal,
      headers: { "Content-Type": "application/json", "User-Agent": UA },
      body: JSON.stringify(
        calls.map((c, i) => ({
          jsonrpc: "2.0",
          id: _rpcId + i,
          method: c.method,
          params: c.params,
        })),
      ),
    });
    _rpcId += calls.length;
    if (!res.ok) throw new AgenticToolError("upstream_unavailable", `Base RPC HTTP ${res.status}`);
    const payload = await res.json();
    const results = Array.isArray(payload) ? payload : [payload];
    const failed = results.find(result => result?.error);
    if (failed) {
      throw new AgenticToolError("upstream_unavailable", `Base RPC method failed: ${failed.error.message || "unknown RPC error"}`);
    }
    if (results.length !== calls.length) {
      throw new AgenticToolError("upstream_unavailable", "Base RPC returned an incomplete batch response");
    }
    return results;
  } catch (e) {
    if (e instanceof AgenticToolError) throw e;
    if (e.name === "AbortError") throw new AgenticToolError("upstream_timeout", "Base RPC timed out");
    throw new AgenticToolError("upstream_unavailable", "Base RPC batch request failed");
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPrices(llamaIds, timeout = 6000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const coins = llamaIds.join(",");
    const res = await globalThis.fetch(`${LLAMA_PRICES}/${encodeURIComponent(coins)}`, {
      signal: ctrl.signal,
      headers: { "User-Agent": UA, Accept: "application/json" },
    });
    if (!res.ok) return {};
    const json = await res.json();
    return json.coins || {};
  } catch {
    return {};
  } finally {
    clearTimeout(timer);
  }
}

function padAddress(address) {
  // Pad to 32 bytes (64 hex chars)
  return address.toLowerCase().replace("0x", "").padStart(64, "0");
}

function rawToDecimal(hex, decimals) {
  if (!hex || hex === "0x") return 0;
  try {
    const raw = BigInt(hex);
    const divisor = BigInt(10 ** Math.min(decimals, 18));
    const whole = raw / divisor;
    const remainder = raw % divisor;
    const decimal = Number(remainder) / Number(divisor);
    return Number(whole) + decimal;
  } catch {
    return 0;
  }
}

export async function handler({ input }) {
  const address = String(input.address).trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
    throw new AgenticToolError("bad_input", "address must be a valid 0x Ethereum address");
  }

  // Build batch RPC calls: ETH balance + one balanceOf per token
  const calls = [
    { method: "eth_getBalance", params: [address, "latest"] },
    ...TOKENS.map(token => ({
      method: "eth_call",
      params: [
        {
          to: token.contract,
          data: `${BALANCE_OF_SELECTOR}${padAddress(address)}`,
        },
        "latest",
      ],
    })),
  ];

  // Fan out: RPC batch + DeFiLlama prices in parallel
  const llamaIds = ["coingecko:ethereum", ...TOKENS.map(t => t.llamaId)];
  const [rpcResults, prices] = await Promise.all([
    rpcBatch(calls),
    fetchPrices(llamaIds),
  ]);

  const ethPriceData = prices["coingecko:ethereum"];
  const ethPrice = ethPriceData?.price ?? null;

  // Parse ETH balance
  const ethHex = rpcResults[0]?.result || "0x0";
  const ethBalance = rawToDecimal(ethHex, 18);
  const ethValue = ethPrice !== null ? Math.round(ethBalance * ethPrice * 100) / 100 : null;

  const tokens = [
    {
      symbol: "ETH",
      name: "Ether",
      contract: null,
      balance: Math.round(ethBalance * 1e8) / 1e8,
      balance_raw: BigInt(ethHex || "0x0").toString(),
      price_usd: ethPrice,
      value_usd: ethValue,
      decimals: 18,
    },
  ];

  // Parse ERC-20 balances
  for (let i = 0; i < TOKENS.length; i++) {
    const token = TOKENS[i];
    const resultHex = rpcResults[i + 1]?.result || "0x0";
    const balance = rawToDecimal(resultHex, token.decimals);

    const priceData = prices[token.llamaId];
    const priceUsd = priceData?.price ?? null;
    const valueUsd = priceUsd !== null ? Math.round(balance * priceUsd * 100) / 100 : null;

    let rawStr = "0";
    try {
      rawStr = BigInt(resultHex || "0x0").toString();
    } catch {
      rawStr = "0";
    }

    tokens.push({
      symbol: token.symbol,
      name: token.name,
      contract: token.contract,
      balance: Math.round(balance * 1e8) / 1e8,
      balance_raw: rawStr,
      price_usd: priceUsd,
      value_usd: valueUsd,
      decimals: token.decimals,
    });
  }

  // Total USD = sum of known values
  const totalUsd = tokens.reduce((sum, t) => {
    return sum + (typeof t.value_usd === "number" ? t.value_usd : 0);
  }, 0);

  return {
    address,
    total_usd: Math.round(totalUsd * 100) / 100,
    tokens,
    fetched_at: new Date().toISOString(),
  };
}

export default handler;
