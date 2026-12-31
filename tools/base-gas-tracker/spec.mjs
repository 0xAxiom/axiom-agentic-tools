export const spec = {
  slug: "base-gas-tracker",
  name: "Base Gas Tracker",
  version: "1.0.0",
  category: "data",
  description:
    "Live Base network gas tracker. Returns current gas price in gwei, base fee, priority fee (tip), and a block history showing recent gas trends. Useful for timing transactions and estimating costs. $0.01/call.",
  agentReadableSummary:
    "Get live Base gas data: current gas price, base fee, priority fee, and per-block history for trend analysis.",
  priceUsd: 0.01,
  x402: {
    network: "base",
    facilitatorMode: "cdp",
    asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    payTo: "0xef2cc7d15d3421629f93ffa39727f14179f31c75",
    maxTimeoutSeconds: 60,
  },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      blocks: {
        type: "integer",
        minimum: 1,
        maximum: 20,
        default: 10,
        description: "Number of recent blocks to include in history (1-20, default 10)",
      },
    },
  },
  outputSchema: {
    type: "object",
    required: ["gas_price_gwei", "base_fee_gwei", "priority_fee_gwei", "block_history", "trend", "fetched_at"],
    properties: {
      gas_price_gwei: { type: "number" },
      base_fee_gwei: { type: "number" },
      priority_fee_gwei: { type: "number" },
      max_fee_suggestion_gwei: { type: "number" },
      block_history: {
        type: "array",
        items: {
          type: "object",
          properties: {
            block: { type: "integer" },
            base_fee_gwei: { type: "number" },
            gas_used_ratio: { type: "number" },
          },
        },
      },
      trend: {
        type: "string",
        enum: ["rising", "falling", "stable"],
      },
      fetched_at: { type: "string" },
    },
  },
  tags: ["base", "gas", "gwei", "evm", "transactions", "chain-data", "fees"],
  latencySlaMs: 5000,
  freshness: { mode: "live" },
  trustSignals: {
    dataSources: ["https://mainnet.base.org"],
  },
  marketplace: {
    bazaar: { discoverable: true },
    agenticMarket: { eligible: true },
    freeTier: { enabled: false },
  },
  owner: {
    name: "Axiom",
    wallet: "0xef2cc7d15d3421629f93ffa39727f14179f31c75",
  },
  supportUrl: "https://github.com/0xAxiom/axiom-agentic-tools/issues",
  examples: [
    {
      input: { blocks: 5 },
      output: {
        gas_price_gwei: 0.0012,
        base_fee_gwei: 0.001,
        priority_fee_gwei: 0.0005,
        max_fee_suggestion_gwei: 0.0025,
        block_history: [
          { block: 24000000, base_fee_gwei: 0.001, gas_used_ratio: 0.52 },
          { block: 23999999, base_fee_gwei: 0.0009, gas_used_ratio: 0.48 },
        ],
        trend: "stable",
        fetched_at: "2026-06-17T00:00:00Z",
      },
    },
  ],
};

export default spec;
