export const spec = {
  slug: "polymarket-odds",
  name: "Polymarket Odds",
  version: "1.0.0",
  category: "trading",
  description:
    "Fetch live prediction market odds from Polymarket. Returns current probabilities, volume, liquidity, and resolution status for any active or resolved market. Accepts a market slug or keyword search term. $0.01/call.",
  agentReadableSummary:
    "Get live Polymarket odds: outcomes with probabilities, volume, liquidity, end date, and resolution status for any market slug or keyword.",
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
    required: ["question"],
    properties: {
      question: {
        type: "string",
        minLength: 1,
        maxLength: 200,
        description: "Polymarket market slug (e.g. 'will-trump-win-2024') or keyword search term",
      },
    },
  },
  outputSchema: {
    type: "object",
    required: ["question", "outcomes", "volume_usd", "liquidity_usd", "end_date", "resolved", "fetched_at"],
    properties: {
      question: { type: "string" },
      slug: { type: "string" },
      outcomes: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            probability: { type: "number" },
            price: { type: "number" },
          },
        },
      },
      volume_usd: { type: "number" },
      liquidity_usd: { type: "number" },
      end_date: { type: ["string", "null"] },
      resolved: { type: "boolean" },
      resolution_value: { type: ["string", "null"] },
      market_url: { type: "string" },
      fetched_at: { type: "string" },
    },
  },
  tags: ["polymarket", "prediction-markets", "odds", "betting", "crypto", "elections", "sports"],
  latencySlaMs: 8000,
  freshness: { mode: "live" },
  trustSignals: {
    dataSources: ["https://gamma-api.polymarket.com"],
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
      input: { question: "will-us-enter-recession-in-2025" },
      output: {
        question: "Will the US enter a recession in 2025?",
        slug: "will-us-enter-recession-in-2025",
        outcomes: [
          { name: "Yes", probability: 0.34, price: 0.34 },
          { name: "No", probability: 0.66, price: 0.66 },
        ],
        volume_usd: 1200000,
        liquidity_usd: 85000,
        end_date: "2025-12-31T00:00:00Z",
        resolved: false,
        resolution_value: null,
        market_url: "https://polymarket.com/event/will-us-enter-recession-in-2025",
        fetched_at: "2026-06-17T00:00:00Z",
      },
    },
  ],
};

export default spec;
