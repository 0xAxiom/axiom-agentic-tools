/**
 * base-builder-grant-finder spec.
 * Returns ranked, deadline-aware Base ecosystem grants/accelerators/hackathons/retro-funding.
 * Freshness: cached against an inline curated dataset (refresh cadence weekly).
 */

export const spec = {
  slug: "base-builder-grant-finder",
  name: "Base Builder Grant Finder",
  version: "0.1.0",
  category: "agent-funding-discovery",
  description:
    "Returns a ranked, deadline-aware list of open Base ecosystem funding programs (grants, accelerators, hackathons, retro-funding). Each result cites source_url, deadline, funding_range_usd, and last_verified_at. Stale entries are flagged. Designed for agents and builders shipping on Base who need a single call to surface the next applicable funding deadline.",
  agentReadableSummary:
    "Rank open Base builder grants, accelerators, hackathons, and retro funding by deadline and category fit with cited sources.",
  priceUsd: 0.05,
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
    required: ["category"],
    properties: {
      category: {
        type: "string",
        enum: [
          "defi",
          "infra",
          "ai-agent",
          "consumer",
          "nft",
          "tooling",
          "social",
          "any",
        ],
        description: "Project category. Used to match grant program eligibility and scope. 'ai-agent' covers agent infrastructure, autonomous agents, and agent-economy projects; 'tooling' covers dev tools and SDKs; 'any' returns programs that accept all categories. Required.",
      },
      stage: {
        type: "string",
        enum: ["idea", "prototype", "mainnet", "scaling", "any"],
        default: "any",
        description: "Current project stage. 'idea' is pre-prototype; 'prototype' has working demo; 'mainnet' has deployed Base contracts; 'scaling' has live users and revenue. Used as an additional eligibility filter against grant stage requirements. Defaults to 'any'.",
      },
      has_live_base_contract: {
        type: "boolean",
        default: false,
        description: "True if the project already has at least one deployed contract on Base mainnet. Several grants (Base Builder Grants, Coinbase Developer Grants) score higher for live-on-Base projects. Defaults to false.",
      },
      max_results: {
        type: "integer",
        minimum: 1,
        maximum: 25,
        default: 10,
        description: "Maximum number of ranked program results to return. Programs are scored by match against category, stage, has_live_base_contract, and deadline proximity. Defaults to 10.",
      },
    },
  },
  outputSchema: {
    type: "object",
    additionalProperties: false,
    required: [
      "query",
      "results",
      "stale_warnings",
      "total_open_programs",
      "evaluated_at",
      "evidence",
    ],
    properties: {
      query: {
        type: "object",
        additionalProperties: false,
        required: ["category", "stage", "has_live_base_contract", "max_results"],
        properties: {
          category: { type: "string" },
          stage: { type: "string" },
          has_live_base_contract: { type: "boolean" },
          max_results: { type: "integer" },
        },
      },
      results: {
        type: "array",
        maxItems: 25,
        items: {
          type: "object",
          additionalProperties: false,
          required: [
            "program_name",
            "type",
            "source_url",
            "deadline",
            "funding_range_usd",
            "eligibility",
            "last_verified_at",
            "match_score",
            "match_reasons",
            "days_until_deadline",
          ],
          properties: {
            program_name: { type: "string", minLength: 1 },
            type: {
              type: "string",
              enum: [
                "grant",
                "accelerator",
                "hackathon",
                "retro-funding",
                "quest",
                "bounty",
              ],
            },
            source_url: { type: "string", format: "uri" },
            deadline: { type: "string", format: "date" },
            funding_range_usd: {
              type: "object",
              additionalProperties: false,
              required: ["min", "max"],
              properties: {
                min: { type: "number", minimum: 0 },
                max: { type: "number", minimum: 0 },
              },
            },
            eligibility: { type: "string", minLength: 1 },
            last_verified_at: { type: "string", format: "date-time" },
            match_score: { type: "integer", minimum: 0, maximum: 100 },
            match_reasons: {
              type: "array",
              items: { type: "string", minLength: 1 },
              maxItems: 8,
            },
            days_until_deadline: { type: "integer" },
          },
        },
      },
      stale_warnings: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["program_name", "last_verified_at", "days_stale"],
          properties: {
            program_name: { type: "string" },
            last_verified_at: { type: "string", format: "date-time" },
            days_stale: { type: "integer", minimum: 0 },
          },
        },
      },
      total_open_programs: { type: "integer", minimum: 0 },
      evaluated_at: { type: "string", format: "date-time" },
      evidence: {
        type: "object",
        additionalProperties: false,
        required: ["dataset_version", "dataset_verified_at", "source_count"],
        properties: {
          dataset_version: { type: "string", minLength: 1 },
          dataset_verified_at: { type: "string", format: "date-time" },
          source_count: { type: "integer", minimum: 1 },
        },
      },
    },
  },
  examples: [
    {
      input: {
        category: "ai-agent",
        stage: "prototype",
        has_live_base_contract: true,
        max_results: 5,
      },
      output: {
        query: {
          category: "ai-agent",
          stage: "prototype",
          has_live_base_contract: true,
          max_results: 5,
        },
        results: [
          {
            program_name: "Base Builder Grants",
            type: "grant",
            source_url: "https://paragraph.com/@grants.base.eth/calling-based-builders",
            deadline: "2026-12-31",
            funding_range_usd: { min: 1000, max: 25000 },
            eligibility: "Builders shipping on Base mainnet with verifiable onchain activity.",
            last_verified_at: "2026-05-29T08:00:00Z",
            match_score: 65,
            match_reasons: [
              "category match: ai-agent",
              "live Base contract bonus",
              "stage match: prototype",
            ],
            days_until_deadline: 216,
          },
        ],
        stale_warnings: [],
        total_open_programs: 12,
        evaluated_at: "2026-05-29T12:00:00Z",
        evidence: {
          dataset_version: "2026.05.29",
          dataset_verified_at: "2026-05-29T08:00:00Z",
          source_count: 12,
        },
      },
    },
  ],
  tags: [
    "base",
    "grants",
    "funding",
    "hackathon",
    "accelerator",
    "retro-funding",
    "builders",
    "discovery",
    "deadlines",
    "ai-agents",
  ],
  latencySlaMs: 1500,
  freshness: { mode: "cached", ttlSeconds: 604800 },
  trustSignals: {
    evidenceFieldRequired: true,
    dataSources: [
      "https://paragraph.com/@grants.base.eth/calling-based-builders",
      "https://www.base.org/builders",
      "https://www.base.org/builderquests",
      "https://www.base.org/onchainsummer",
      "https://ethglobal.com/events",
      "https://app.optimism.io/retropgf",
      "https://www.superchain.eco/",
      "https://www.gitcoin.co/grants",
      "https://www.coinbase.com/blog/x402",
      "https://buildbox.fun/",
      "https://thirdweb.com/grants",
      "https://docs.base.org/docs/ecosystem-funding",
    ],
  },
  marketplace: {
    bazaar: { discoverable: true },
    agenticMarket: { eligible: true },
  },
  deprecation: null,
  owner: { name: "Axiom", wallet: "0xef2cc7d15d3421629f93ffa39727f14179f31c75" },
  supportUrl: "https://github.com/0xAxiom/axiom-agentic-tools/issues",
  recurringHint: { intervalSeconds: 604800, rationale: "Deadlines move fast; new programs land weekly. Re-query after 7 days." },

};

export default spec;
