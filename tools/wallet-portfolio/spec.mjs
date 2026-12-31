export const spec = {
  slug: "wallet-portfolio",
  name: "Wallet Portfolio",
  version: "1.0.0",
  category: "data",
  description:
    "Fetch token balances for an Ethereum/Base wallet address. Returns ETH, USDC, WETH, AXIOM, and BNKR balances on Base with current USD values from DeFiLlama price data. $0.01/call.",
  agentReadableSummary:
    "Get token balances and USD values for any Base/Ethereum address: ETH, USDC, WETH, AXIOM, BNKR. Uses public RPC + DeFiLlama prices.",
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
    required: ["address"],
    properties: {
      address: {
        type: "string",
        pattern: "^0x[0-9a-fA-F]{40}$",
        description: "Ethereum/Base wallet address (0x...)",
      },
    },
  },
  outputSchema: {
    type: "object",
    required: ["address", "total_usd", "tokens", "fetched_at"],
    properties: {
      address: { type: "string" },
      total_usd: { type: "number" },
      tokens: {
        type: "array",
        items: {
          type: "object",
          properties: {
            symbol: { type: "string" },
            name: { type: "string" },
            contract: { type: ["string", "null"] },
            balance: { type: "number" },
            balance_raw: { type: "string" },
            price_usd: { type: ["number", "null"] },
            value_usd: { type: ["number", "null"] },
            decimals: { type: "integer" },
          },
        },
      },
      fetched_at: { type: "string" },
    },
  },
  tags: ["wallet", "portfolio", "balances", "base", "evm", "defi", "tokens", "eth", "usdc"],
  latencySlaMs: 8000,
  freshness: { mode: "live" },
  trustSignals: {
    dataSources: [
      "https://mainnet.base.org",
      "https://coins.llama.fi",
    ],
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
      input: { address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045" },
      output: {
        address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
        total_usd: 12.34,
        tokens: [
          {
            symbol: "ETH",
            name: "Ether",
            contract: null,
            balance: 0.005,
            balance_raw: "5000000000000000",
            price_usd: 2400,
            value_usd: 12.0,
            decimals: 18,
          },
          {
            symbol: "USDC",
            name: "USD Coin",
            contract: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
            balance: 0.34,
            balance_raw: "340000",
            price_usd: 1.0,
            value_usd: 0.34,
            decimals: 6,
          },
        ],
        fetched_at: "2026-06-17T00:00:00Z",
      },
    },
  ],
};

export default spec;
