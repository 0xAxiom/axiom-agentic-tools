/**
 * base-gas-tracker handler
 *
 * Fetches live gas data from Base mainnet via public JSON-RPC.
 * Uses eth_gasPrice + eth_feeHistory for base fee and priority fee.
 *
 * Data source: https://mainnet.base.org
 */

import { AgenticToolError } from "../../api/_lib/errors.mjs";

const BASE_RPC = "https://mainnet.base.org";
const UA = "axiom-agentic-tools/base-gas-tracker (+https://github.com/0xAxiom/axiom-agentic-tools)";

let _rpcId = 1;

async function rpc(method, params = [], timeout = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await globalThis.fetch(BASE_RPC, {
      method: "POST",
      signal: ctrl.signal,
      headers: { "Content-Type": "application/json", "User-Agent": UA },
      body: JSON.stringify({ jsonrpc: "2.0", id: _rpcId++, method, params }),
    });
    if (!res.ok) {
      throw new AgenticToolError("upstream_unavailable", `Base RPC HTTP ${res.status}`);
    }
    const json = await res.json();
    if (json.error) {
      throw new AgenticToolError("upstream_rejected", `RPC error: ${json.error.message}`);
    }
    return json.result;
  } catch (e) {
    if (e instanceof AgenticToolError) throw e;
    if (e.name === "AbortError") throw new AgenticToolError("upstream_timeout", "Base RPC timed out");
    throw new AgenticToolError("upstream_unavailable", "Base RPC request failed");
  } finally {
    clearTimeout(timer);
  }
}

function hexToGwei(hex) {
  if (!hex) return 0;
  const wei = BigInt(hex);
  // Convert wei to gwei (1 gwei = 1e9 wei), keep 6 decimal places
  const gwei = Number(wei) / 1e9;
  return Math.round(gwei * 1e6) / 1e6;
}

function detectTrend(history) {
  if (history.length < 3) return "stable";
  const fees = history.map(h => h.base_fee_gwei);
  const first = fees.slice(0, Math.floor(fees.length / 2));
  const last = fees.slice(Math.floor(fees.length / 2));
  const avgFirst = first.reduce((s, v) => s + v, 0) / first.length;
  const avgLast = last.reduce((s, v) => s + v, 0) / last.length;
  const pctChange = avgFirst > 0 ? (avgLast - avgFirst) / avgFirst : 0;
  if (pctChange > 0.05) return "rising";
  if (pctChange < -0.05) return "falling";
  return "stable";
}

export async function handler({ input }) {
  const rawBlocks = input?.blocks ?? 10;
  if (!Number.isInteger(rawBlocks) || rawBlocks < 1 || rawBlocks > 20) {
    throw new AgenticToolError("bad_input", "blocks must be an integer between 1 and 20");
  }
  const blocks = rawBlocks;

  // Parallel: gasPrice + feeHistory
  const [gasPriceHex, feeHistory] = await Promise.all([
    rpc("eth_gasPrice"),
    rpc("eth_feeHistory", [blocks, "latest", [50]]),
  ]);

  if (!gasPriceHex) {
    throw new AgenticToolError("upstream_unavailable", "Could not fetch gas price from Base RPC");
  }

  const gasPriceGwei = hexToGwei(gasPriceHex);

  // Parse fee history
  const baseFees = Array.isArray(feeHistory?.baseFeePerGas) ? feeHistory.baseFeePerGas : [];
  const gasUsedRatios = Array.isArray(feeHistory?.gasUsedRatio) ? feeHistory.gasUsedRatio : [];
  const rewards = Array.isArray(feeHistory?.reward) ? feeHistory.reward : [];

  // Current base fee is the last entry in baseFeePerGas (next block estimate)
  const currentBaseFeeHex = baseFees[baseFees.length - 1] || baseFees[0] || "0x0";
  const currentBaseFeeGwei = hexToGwei(currentBaseFeeHex);

  // Median priority fee from rewards (50th percentile)
  const rewardValues = rewards.map(r => hexToGwei(r[0] || "0x0")).filter(v => v > 0);
  const priorityFeeGwei = rewardValues.length > 0
    ? Math.round((rewardValues.reduce((s, v) => s + v, 0) / rewardValues.length) * 1e6) / 1e6
    : 0.001;

  // Max fee suggestion: base fee * 2 + priority fee (standard EIP-1559 heuristic)
  const maxFeeSuggestionGwei = Math.round((currentBaseFeeGwei * 2 + priorityFeeGwei) * 1e6) / 1e6;

  // Build block history (oldest first, skip the last entry which is the "next block" prediction)
  const blockHistory = [];
  const historyCount = Math.min(baseFees.length - 1, gasUsedRatios.length, blocks);

  // eth_feeHistory returns oldest block number as oldestBlock
  const oldestBlockHex = feeHistory?.oldestBlock || "0x0";
  const oldestBlock = parseInt(oldestBlockHex, 16) || 0;

  for (let i = 0; i < historyCount; i++) {
    blockHistory.push({
      block: oldestBlock + i,
      base_fee_gwei: hexToGwei(baseFees[i]),
      gas_used_ratio: Math.round((gasUsedRatios[i] || 0) * 10000) / 10000,
    });
  }

  const trend = detectTrend(blockHistory);

  return {
    gas_price_gwei: gasPriceGwei,
    base_fee_gwei: currentBaseFeeGwei,
    priority_fee_gwei: priorityFeeGwei,
    max_fee_suggestion_gwei: maxFeeSuggestionGwei,
    block_history: blockHistory,
    trend,
    fetched_at: new Date().toISOString(),
  };
}

export default handler;
