/**
 * repo-health-for-agents: audits a GitHub repo + optional deployed URL for
 * agent marketplace readiness (A2A v0.3, MCP, x402, ERC-8257, ERC-8004).
 * Source of truth: GitHub Contents API + deployed_url /.well-known probes. Live.
 */

export const spec = {
  slug: "repo-health-for-agents",
  name: "Repo Health for Agents",
  version: "0.1.0",
  category: "agent-builder-tooling",
  description:
    "Free agent-marketplace-readiness audit. Runs a 15-check scorecard (agent-card, MCP descriptor, OpenAPI, llms.txt, x402 envelope, CDP facilitator, Bazaar discoverability, ERC-8257 registration, ERC-8004 identity, CI demo, schema drift, README marketplace mentions, license) on any public GitHub repo plus an optional deployed URL. Returns overall_score (0-100), four 25-point category scores, and prioritized fixes ranked by score lift. Rate-limited 50 calls per IP per day; for higher volume call the paid tools the fix list points at (agent-revenue-optimizer, agent-token-strategy, multi-agent-workflow-designer, base-builder-grant-finder).",
  agentReadableSummary:
    "Free audit of any GitHub repo for agent-marketplace, MCP, and x402 readiness. 15-check scorecard with prioritized fixes.",
  priceUsd: 0,
  x402: {
    network: "base",
    asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    payTo: "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5",
    maxTimeoutSeconds: 60,
  },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["repo"],
    properties: {
      repo: {
        type: "string",
        pattern: "^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$",
        minLength: 3,
        maxLength: 140,
        description: "GitHub owner/name (e.g. 0xAxiom/axiom-agentic-tools)",
      },
      deployed_url: {
        type: "string",
        format: "uri",
        maxLength: 512,
        description: "Optional deployed base URL to probe (e.g. https://axiom-agentic-tools.vercel.app)",
      },
      branch: {
        type: "string",
        maxLength: 80,
        description: "Optional branch (defaults to default branch on GitHub)",
      },
    },
  },
  outputSchema: {
    type: "object",
    additionalProperties: false,
    required: [
      "repo",
      "deployed_url",
      "default_branch",
      "overall_score",
      "category_scores",
      "checks",
      "marketplace_listing_eligibility",
      "prioritized_fixes",
      "evidence",
      "evaluated_at",
    ],
    properties: {
      repo: { type: "string" },
      deployed_url: { type: ["string", "null"] },
      default_branch: { type: "string" },
      overall_score: { type: "integer", minimum: 0, maximum: 100 },
      category_scores: {
        type: "object",
        additionalProperties: false,
        required: ["discovery", "protocols", "payments", "registries"],
        properties: {
          discovery: { type: "integer", minimum: 0, maximum: 25 },
          protocols: { type: "integer", minimum: 0, maximum: 25 },
          payments: { type: "integer", minimum: 0, maximum: 25 },
          registries: { type: "integer", minimum: 0, maximum: 25 },
        },
      },
      checks: {
        type: "array",
        minItems: 15,
        maxItems: 15,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["id", "category", "passed", "evidence", "weight"],
          properties: {
            id: {
              type: "string",
              enum: [
                "has-agent-card",
                "agent-card-valid-a2a-v0.3",
                "has-mcp-json",
                "mcp-jsonrpc-reachable",
                "has-openapi",
                "has-llms-txt",
                "x402-envelope-valid",
                "facilitator-is-cdp",
                "bazaar-discoverable-flag",
                "erc8257-registered",
                "erc8004-agent-id",
                "ci-demo-reachability",
                "schema-drift-check",
                "readme-mentions-marketplaces",
                "has-license",
              ],
            },
            category: {
              type: "string",
              enum: ["discovery", "protocols", "payments", "registries"],
            },
            passed: { type: "boolean" },
            weight: { type: "integer", minimum: 1, maximum: 25 },
            evidence: { type: "string", minLength: 1, maxLength: 512 },
          },
        },
      },
      marketplace_listing_eligibility: {
        type: "object",
        additionalProperties: false,
        required: ["agentic_market", "mcp_registry", "erc_8257", "smithery"],
        properties: {
          agentic_market: { type: "boolean" },
          mcp_registry: { type: "boolean" },
          erc_8257: { type: "boolean" },
          smithery: { type: "boolean" },
        },
      },
      prioritized_fixes: {
        type: "array",
        maxItems: 15,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["check_id", "score_lift", "action"],
          properties: {
            check_id: { type: "string", minLength: 1, maxLength: 64 },
            score_lift: { type: "integer", minimum: 1, maximum: 25 },
            action: { type: "string", minLength: 1, maxLength: 240 },
          },
        },
      },
      evidence: {
        type: "object",
        additionalProperties: false,
        required: ["github_contents_url", "probes"],
        properties: {
          github_contents_url: { type: "string", minLength: 1, maxLength: 512 },
          probes: {
            type: "array",
            maxItems: 16,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["url", "status"],
              properties: {
                url: { type: "string", minLength: 1, maxLength: 512 },
                status: { type: "integer", minimum: 0, maximum: 599 },
              },
            },
          },
        },
      },
      evaluated_at: { type: "string", format: "date-time" },
    },
  },
  examples: [
    {
      input: {
        repo: "vercel/next.js",
        deployed_url: "https://nextjs.org",
      },
      output: {
        repo: "vercel/next.js",
        deployed_url: "https://nextjs.org",
        default_branch: "main",
        overall_score: 72,
        category_scores: { discovery: 20, protocols: 18, payments: 22, registries: 12 },
        checks: [
          {
            id: "has-agent-card",
            category: "discovery",
            passed: true,
            weight: 5,
            evidence: "https://axiom-agentic-tools.vercel.app/.well-known/agent-card returned 200",
          },
        ],
        marketplace_listing_eligibility: {
          agentic_market: true,
          mcp_registry: true,
          erc_8257: false,
          smithery: true,
        },
        prioritized_fixes: [
          {
            check_id: "erc8257-registered",
            score_lift: 8,
            action: "Register the tool router contract with ERC-8257 registry 0x265BB2DBFC0A8165C9A1941Eb1372F349baD2cf1 and surface the address in /.well-known/agent-registration.json",
          },
        ],
        evidence: {
          github_contents_url: "https://api.github.com/repos/0xAxiom/axiom-agentic-tools/contents/?ref=main",
          probes: [
            { url: "https://axiom-agentic-tools.vercel.app/.well-known/agent-card", status: 200 },
          ],
        },
        evaluated_at: "2026-05-29T17:40:00Z",
      },
    },
  ],
  tags: [
    "agent",
    "marketplace",
    "audit",
    "mcp",
    "x402",
    "a2a",
    "erc-8257",
    "erc-8004",
    "discovery",
    "readiness",
    "github",
    "scorecard",
  ],
  latencySlaMs: 20000,
  freshness: { mode: "live" },
  trustSignals: {
    evidenceFieldRequired: true,
    dataSources: [
      "https://api.github.com/repos",
      "https://google.github.io/A2A/specification/",
      "https://modelcontextprotocol.io/specification/",
      "https://www.x402.org/",
      "https://eips.ethereum.org/EIPS/eip-8257",
      "https://eips.ethereum.org/EIPS/eip-8004",
    ],
  },
  marketplace: {
    // Free tool: Bazaar only indexes paid resources, so flag false here.
    // Discovery for this tool happens via MCP Registry / Smithery / mcp.so /
    // Glama, plus the cross-link from clawbots.org.
    bazaar: { discoverable: false },
    agenticMarket: { eligible: false },
    freeTier: { enabled: true, limit: 50, windowSeconds: 86400 },
  },
  deprecation: null,
  owner: {
    name: "Axiom",
    wallet: "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5",
  },
  supportUrl: "https://github.com/0xAxiom/axiom-agentic-tools/issues",
  recurringHint: { intervalSeconds: 1209600, rationale: "Repos change rapidly and marketplace checks evolve. Re-audit after 14 days." },

};

export default spec;
