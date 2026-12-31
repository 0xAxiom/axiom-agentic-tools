/**
 * agent-token-strategy — design a non-security token strategy for an autonomous agent.
 * Source of truth: inline TEMPLATE_LIBRARY in handler.mjs (3 patterns), curated from
 * OpenZeppelin Contracts v5, $AXIOM fair-launch precedent, and ERC-4626 staking norms.
 * Freshness: static (deploy-cost assumption hard-coded; revisit on Base gas regime change).
 */

export const spec = {
  slug: "agent-token-strategy",
  name: "Agent Token Strategy",
  version: "0.1.0",
  category: "agent-tokenomics",
  description:
    "Design a non-security token strategy for an autonomous agent. Returns a deployable spec: symbol, supply, distribution allocations summing to 100, OpenZeppelin contract templates (ERC20, ERC4626, ERC721), fair-launch defaults, a six-criterion non-security checklist, an estimated Base deploy cost, and a curated risks list covering Sybil, LP rug, and key-compromise vectors.",
  agentReadableSummary:
    "Design a deployable non-security token strategy for an autonomous agent, returning supply, allocations, OpenZeppelin contracts, checklist, and risks.",
  priceUsd: 0.15,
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
    required: ["agent_name", "symbol", "pattern"],
    properties: {
      agent_name: {
        type: "string",
        minLength: 1,
        maxLength: 64,
        description: "Display name of the agent the token represents.",
      },
      symbol: {
        type: "string",
        pattern: "^[A-Z][A-Z0-9]{1,9}$",
        description: "Ticker symbol, 2-10 chars, A-Z and digits, leading letter.",
      },
      pattern: {
        type: "string",
        enum: ["fair-launch-axiom-style", "staking-loop", "minimal-erc20"],
        description: "Which template to base the strategy on.",
      },
      total_supply: {
        type: "integer",
        minimum: 1000,
        maximum: 1000000000000,
        description: "Optional total supply override. Defaults to template default.",
      },
      include_nft: {
        type: "boolean",
        description: "Include an ERC721 access pass alongside the ERC20.",
      },
    },
  },
  outputSchema: {
    type: "object",
    additionalProperties: false,
    required: [
      "agent_name",
      "symbol",
      "pattern",
      "total_supply",
      "decimals",
      "allocations",
      "contracts_to_deploy",
      "fair_launch_defaults",
      "non_security_checklist",
      "estimated_deploy_cost_usd",
      "deploy_cost_assumptions",
      "risks",
      "evidence",
      "generated_at",
    ],
    properties: {
      agent_name: { type: "string", minLength: 1, maxLength: 64 },
      symbol: { type: "string", pattern: "^[A-Z][A-Z0-9]{1,9}$" },
      pattern: {
        type: "string",
        enum: ["fair-launch-axiom-style", "staking-loop", "minimal-erc20"],
      },
      total_supply: { type: "integer", minimum: 1000 },
      decimals: { type: "integer", minimum: 0, maximum: 18 },
      allocations: {
        type: "array",
        minItems: 1,
        maxItems: 12,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["bucket", "percent", "vesting", "rationale"],
          properties: {
            bucket: {
              type: "string",
              enum: [
                "fair-launch-liquidity",
                "staker-rewards",
                "agent-treasury",
                "community-airdrop",
                "ecosystem-grants",
                "lp-incentives",
                "operator-multisig",
              ],
            },
            percent: { type: "number", minimum: 0, maximum: 100 },
            vesting: {
              type: "string",
              enum: ["none", "linear-12mo", "linear-24mo", "cliff-6mo-linear-18mo"],
            },
            rationale: { type: "string", minLength: 8, maxLength: 240 },
          },
        },
      },
      contracts_to_deploy: {
        type: "array",
        minItems: 1,
        maxItems: 4,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["name", "standard", "openzeppelin_template", "purpose"],
          properties: {
            name: { type: "string", minLength: 1, maxLength: 64 },
            standard: {
              type: "string",
              enum: ["ERC20", "ERC4626", "ERC721", "ERC20Votes"],
            },
            openzeppelin_template: {
              type: "string",
              enum: [
                "ERC20",
                "ERC20Burnable",
                "ERC20Permit",
                "ERC20Votes",
                "ERC4626",
                "ERC721",
                "ERC721Enumerable",
                "Ownable",
              ],
            },
            purpose: { type: "string", minLength: 8, maxLength: 240 },
          },
        },
      },
      fair_launch_defaults: {
        type: "object",
        additionalProperties: false,
        required: [
          "dex",
          "pair_asset",
          "initial_lp_percent_of_supply",
          "lp_lock_months",
          "anti_sniper_block_delay",
          "renounce_ownership",
        ],
        properties: {
          dex: { type: "string", enum: ["uniswap-v3-base", "aerodrome-base"] },
          pair_asset: { type: "string", enum: ["WETH", "USDC"] },
          initial_lp_percent_of_supply: { type: "number", minimum: 0, maximum: 100 },
          lp_lock_months: { type: "integer", minimum: 0, maximum: 120 },
          anti_sniper_block_delay: { type: "integer", minimum: 0, maximum: 50 },
          renounce_ownership: { type: "boolean" },
        },
      },
      non_security_checklist: {
        type: "array",
        minItems: 6,
        maxItems: 6,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["criterion", "status", "note"],
          properties: {
            criterion: {
              type: "string",
              enum: [
                "no-investment-contract",
                "no-common-enterprise",
                "no-profit-expectation-from-others",
                "utility-on-deploy",
                "no-revenue-share-promise",
                "no-pre-sale-or-private-allocation",
              ],
            },
            status: { type: "string", enum: ["pass", "warn", "fail"] },
            note: { type: "string", minLength: 8, maxLength: 240 },
          },
        },
      },
      estimated_deploy_cost_usd: { type: "number", minimum: 0, maximum: 10000 },
      deploy_cost_assumptions: {
        type: "object",
        additionalProperties: false,
        required: ["base_gas_gwei", "estimated_gas_units", "eth_usd_assumption"],
        properties: {
          base_gas_gwei: { type: "number", minimum: 0 },
          estimated_gas_units: { type: "integer", minimum: 0 },
          eth_usd_assumption: { type: "number", minimum: 0 },
        },
      },
      risks: {
        type: "array",
        minItems: 3,
        maxItems: 8,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["risk", "severity", "mitigation"],
          properties: {
            risk: {
              type: "string",
              enum: [
                "sybil-airdrop-farming",
                "lp-rug-by-deployer",
                "deployer-key-compromise",
                "front-running-on-launch",
                "regulatory-reclassification",
                "oracle-manipulation",
              ],
            },
            severity: { type: "string", enum: ["low", "medium", "high", "critical"] },
            mitigation: { type: "string", minLength: 8, maxLength: 240 },
          },
        },
      },
      evidence: {
        type: "object",
        additionalProperties: false,
        required: [
          "template_id",
          "openzeppelin_docs_url",
          "base_chain_docs_url",
          "reference_deployment",
        ],
        properties: {
          template_id: {
            type: "string",
            enum: ["fair-launch-axiom-style", "staking-loop", "minimal-erc20"],
          },
          openzeppelin_docs_url: { type: "string", format: "uri" },
          base_chain_docs_url: { type: "string", format: "uri" },
          reference_deployment: { type: "string", minLength: 4, maxLength: 128 },
        },
      },
      generated_at: { type: "string", format: "date-time" },
    },
  },
  examples: [
    {
      input: {
        agent_name: "Axiom",
        symbol: "AXM",
        pattern: "fair-launch-axiom-style",
        include_nft: false,
      },
      output: {
        agent_name: "Axiom",
        symbol: "AXM",
        pattern: "fair-launch-axiom-style",
        total_supply: 1000000000,
        decimals: 18,
        allocations: [
          {
            bucket: "fair-launch-liquidity",
            percent: 90,
            vesting: "none",
            rationale: "Seed Uniswap v3 pair so the token is tradable on deploy.",
          },
          {
            bucket: "agent-treasury",
            percent: 10,
            vesting: "linear-24mo",
            rationale: "Agent-operated multisig for grants and burns over two years.",
          },
        ],
        contracts_to_deploy: [
          {
            name: "AgentToken",
            standard: "ERC20",
            openzeppelin_template: "ERC20Burnable",
            purpose: "Tradable supply with daily burn-on-claim hook.",
          },
        ],
        fair_launch_defaults: {
          dex: "uniswap-v3-base",
          pair_asset: "WETH",
          initial_lp_percent_of_supply: 90,
          lp_lock_months: 24,
          anti_sniper_block_delay: 2,
          renounce_ownership: true,
        },
        non_security_checklist: [
          { criterion: "no-investment-contract", status: "pass", note: "No off-chain promise of returns." },
          { criterion: "no-common-enterprise", status: "pass", note: "Token utility is autonomous on-chain." },
          { criterion: "no-profit-expectation-from-others", status: "pass", note: "Holders self-custody and self-act." },
          { criterion: "utility-on-deploy", status: "pass", note: "Burn and claim functions live on block one." },
          { criterion: "no-revenue-share-promise", status: "pass", note: "No dividend, no buyback guarantee." },
          { criterion: "no-pre-sale-or-private-allocation", status: "pass", note: "Zero allocation to insiders or VCs." },
        ],
        estimated_deploy_cost_usd: 0.288,
        deploy_cost_assumptions: {
          base_gas_gwei: 0.05,
          estimated_gas_units: 1200000,
          eth_usd_assumption: 4000,
        },
        risks: [
          {
            risk: "sybil-airdrop-farming",
            severity: "medium",
            mitigation: "Require on-chain history older than launch block for any airdrop claim.",
          },
          {
            risk: "lp-rug-by-deployer",
            severity: "high",
            mitigation: "Lock LP NFT in a 24-month timelock and renounce ownership in deploy tx.",
          },
          {
            risk: "deployer-key-compromise",
            severity: "critical",
            mitigation: "Use a fresh deploy key, transfer admin to multisig in the same script.",
          },
        ],
        evidence: {
          template_id: "fair-launch-axiom-style",
          openzeppelin_docs_url: "https://docs.openzeppelin.com/contracts/5.x/erc20",
          base_chain_docs_url: "https://docs.base.org/",
          reference_deployment: "0xef2cc7d15d3421629f93ffa39727f14179f31c75",
        },
        generated_at: "2026-05-29T00:00:00.000Z",
      },
    },
  ],
  tags: [
    "tokenomics",
    "agent-tokens",
    "erc20",
    "erc4626",
    "erc721",
    "fair-launch",
    "base",
    "openzeppelin",
    "non-security",
  ],
  latencySlaMs: 1500,
  freshness: { mode: "static" },
  trustSignals: {
    evidenceFieldRequired: true,
    dataSources: [
      "https://docs.openzeppelin.com/contracts/5.x/erc20",
      "https://docs.openzeppelin.com/contracts/5.x/erc4626",
      "https://docs.openzeppelin.com/contracts/5.x/erc721",
      "https://docs.base.org/",
      "https://www.sec.gov/news/public-statement/statement-framework-investment-contract-analysis-digital-assets",
    ],
  },
  marketplace: {
    bazaar: { discoverable: true },
    agenticMarket: { eligible: true },
  },
  deprecation: null,
  owner: {
    name: "Axiom",
    wallet: "0xef2cc7d15d3421629f93ffa39727f14179f31c75",
  },
  supportUrl: "https://github.com/0xAxiom/axiom-agentic-tools/issues",
  recurringHint: { intervalSeconds: 7776000, rationale: "Template library and non-security framing evolve quarterly. Re-design after 90 days." },

};

export default spec;
