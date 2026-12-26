/**
 * agent-revenue-optimizer — audit x402 endpoint envelope + discoverability.
 * Source of truth: live HTTP probe of caller-supplied endpoint_url.
 * Freshness: live (no cache; recomputed per request).
 */

export const spec = {
  slug: "agent-revenue-optimizer",
  name: "Agent Revenue Optimizer",
  version: "0.1.0",
  category: "agent-business-intelligence",
  description:
    "Audit an x402-gated endpoint by probing its 402 envelope, agent-card.json, well-known surfaces, and response headers. Returns a closed-vocabulary verdict plus 3-7 scored recommendations across pricing, bundling, discoverability, envelope correctness, rate limiting, tier expansion, facilitator choice, and schema clarity. Each recommendation cites the observed current-state value as evidence.",
  agentReadableSummary:
    "Probe x402 endpoint, score lever recommendations, return verdict and expected USD lift.",
  priceUsd: 0.1,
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
    required: ["endpoint_url"],
    properties: {
      endpoint_url: {
        type: "string",
        format: "uri",
        minLength: 8,
        maxLength: 2048,
        description: "Public HTTP(S) URL of the x402-gated endpoint to audit. Must respond with an HTTP 402 envelope on an unauthenticated GET (or POST). Example: https://x402.org or any /api/tools/<slug> on a deployed x402 service.",
      },
      assumed_monthly_paid_calls: {
        type: "integer",
        minimum: 0,
        maximum: 1000000,
        description: "Optional estimate of how many paid calls per month the endpoint currently receives. Used to scale recommendation impact_usd_per_month from a per-call delta to a monthly figure. Defaults to 1000 if omitted.",
      },
      probe_method: {
        type: "string",
        enum: ["GET", "POST"],
        description: "HTTP method used for the unauthenticated endpoint probe. Defaults to GET; POST is useful for JSON-body tools.",
      },
      probe_body: {
        type: "object",
        description: "Optional JSON body sent only when probe_method is POST. Do not include credentials or payment headers.",
      },
    },
  },
  outputSchema: {
    type: "object",
    additionalProperties: false,
    required: [
      "endpoint_url",
      "probed_at",
      "verdict",
      "current_state",
      "recommendations",
      "expected_lift_usd_per_month",
      "evidence",
    ],
    properties: {
      endpoint_url: { type: "string", format: "uri" },
      probed_at: { type: "string", format: "date-time" },
      verdict: {
        type: "string",
        enum: [
          "healthy",
          "leaking-revenue",
          "discoverability-blocked",
          "mispriced",
          "broken-envelope",
        ],
      },
      current_state: {
        type: "object",
        additionalProperties: false,
        required: [
          "http_status_unauth",
          "x402_version",
          "accepts_count",
          "price_usd",
          "network",
          "asset",
          "pay_to",
          "facilitator_url",
          "max_timeout_seconds",
          "bazaar_discoverable",
          "agent_card_present",
          "rate_limit_headers_present",
        ],
        properties: {
          http_status_unauth: { type: "integer" },
          x402_version: { type: "integer" },
          accepts_count: { type: "integer" },
          price_usd: { type: ["string", "null"] },
          network: { type: ["string", "null"] },
          asset: { type: ["string", "null"] },
          pay_to: { type: ["string", "null"] },
          facilitator_url: { type: ["string", "null"] },
          max_timeout_seconds: { type: ["integer", "null"] },
          bazaar_discoverable: { type: ["boolean", "null"] },
          agent_card_present: { type: "boolean" },
          rate_limit_headers_present: { type: "boolean" },
        },
      },
      recommendations: {
        type: "array",
        minItems: 1,
        maxItems: 7,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["lever", "confidence", "impact_usd_per_month", "evidence", "action"],
          properties: {
            lever: {
              type: "string",
              enum: [
                "pricing",
                "bundling",
                "discoverability",
                "envelope-fix",
                "rate-limit",
                "tier-add",
                "facilitator-switch",
                "schema-clarity",
              ],
            },
            confidence: { type: "string", enum: ["low", "medium", "high"] },
            impact_usd_per_month: { type: "number", minimum: 0 },
            evidence: { type: "string", minLength: 1, maxLength: 512 },
            action: { type: "string", minLength: 1, maxLength: 240 },
          },
        },
      },
      expected_lift_usd_per_month: { type: "number", minimum: 0 },
      evidence: {
        type: "object",
        additionalProperties: false,
        required: ["endpoint_probed", "agent_card_probed", "envelope_sha256"],
        properties: {
          endpoint_probed: { type: "string", format: "uri" },
          agent_card_probed: { type: "string", format: "uri" },
          envelope_sha256: { type: "string", minLength: 64, maxLength: 64 },
        },
      },
    },
  },
  examples: [
    {
      input: {
        endpoint_url: "https://agentic.clawbots.org/api/agentic/tools/agent-revenue-optimizer",
        assumed_monthly_paid_calls: 1200,
      },
      output: {
        endpoint_url: "https://agentic.clawbots.org/api/agentic/tools/agent-revenue-optimizer",
        probed_at: "2026-05-29T17:42:00Z",
        verdict: "leaking-revenue",
        current_state: {
          http_status_unauth: 402,
          x402_version: 1,
          accepts_count: 1,
          price_usd: "0.10",
          network: "base",
          asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
          pay_to: "0xef2cc7d15d3421629f93ffa39727f14179f31c75",
          facilitator_url: "https://x402.example/facilitator",
          max_timeout_seconds: 60,
          bazaar_discoverable: null,
          agent_card_present: false,
          rate_limit_headers_present: false,
        },
        recommendations: [
          {
            lever: "facilitator-switch",
            confidence: "high",
            impact_usd_per_month: 36,
            evidence: "current_state.facilitator_url=https://x402.example/facilitator (not api.cdp.coinbase.com)",
            action: "Route settlement through api.cdp.coinbase.com facilitator to reduce settlement failure rate.",
          },
          {
            lever: "discoverability",
            confidence: "high",
            impact_usd_per_month: 48,
            evidence: "current_state.agent_card_present=false at /.well-known/agent-card.json",
            action: "Publish /.well-known/agent-card.json so agent discovery crawlers can index the endpoint.",
          },
          {
            lever: "rate-limit",
            confidence: "medium",
            impact_usd_per_month: 12,
            evidence: "current_state.rate_limit_headers_present=false",
            action: "Emit RateLimit-Limit and RateLimit-Remaining headers so agent clients can pace calls.",
          },
        ],
        expected_lift_usd_per_month: 96,
        evidence: {
          endpoint_probed: "https://agentic.clawbots.org/api/agentic/tools/agent-revenue-optimizer",
          agent_card_probed: "https://agentic.clawbots.org/.well-known/agent-card.json",
          envelope_sha256: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
        },
      },
    },
  ],
  tags: [
    "x402",
    "audit",
    "revenue",
    "discoverability",
    "agentic",
    "pricing",
    "envelope",
    "facilitator",
  ],
  latencySlaMs: 8000,
  freshness: { mode: "live" },
  trustSignals: {
    evidenceFieldRequired: true,
    dataSources: [
      "https://www.x402.org/",
      "https://github.com/coinbase/x402",
      "https://docs.cdp.coinbase.com/x402/welcome",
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
  recurringHint: { intervalSeconds: 2592000, rationale: "Endpoint pricing, facilitator config, and discovery metadata typically change on monthly cadence. Re-audit after 30 days." },

};

export default spec;
