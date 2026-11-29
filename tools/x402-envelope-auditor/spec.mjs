export const spec = {
  slug: "x402-envelope-auditor",
  name: "x402 Envelope Auditor",
  version: "1.0.0",
  category: "agent-builder-tooling",
  description:
    "Normalize and audit an x402 402-payment envelope before an agent spends. Accepts a raw response body, a JSON envelope, or x402 payment headers and returns requirement count, networks, schemes, payTo recipients, USDC price bounds, the cheapest compatible Base-USDC requirement, a deterministic allow/review/deny decision, facilitator hints, and fail-closed warnings for malformed or non-Base quotes. $0.01/call.",
  agentReadableSummary:
    "Audit an x402 payment-required envelope and return normalized payment requirements, USDC prices, cheapest compatible Base-USDC quote, spend decision, and warnings before paying.",
  priceUsd: 0.01,
  x402: {
    network: "base",
    asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    payTo: "0xef2cc7d15d3421629f93ffa39727f14179f31c75",
    maxTimeoutSeconds: 60,
  },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      envelope: {
        type: ["object", "string"],
        description: "Raw x402 response body or JSON object containing accepts/paymentRequirements/requirements.",
      },
      headers: {
        type: "object",
        description: "Optional response headers. Header values may include payment-required JSON or base64 encoded JSON.",
      },
      expectedNetwork: {
        type: "string",
        default: "eip155:8453",
        description: "Expected payment network. Defaults to Base mainnet CAIP-2.",
      },
      expectedAsset: {
        type: "string",
        default: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
        description: "Expected USDC asset address on Base.",
      },
      expectedResource: {
        type: "string",
        format: "uri",
        description: "Optional exact HTTPS resource URL the payment requirement must bind to before an allow decision.",
      },
      expectedPayTo: {
        type: "string",
        description: "Optional exact recipient address the payment requirement must bind to before an allow decision.",
      },
      maxUsdc: {
        type: "number",
        minimum: 0,
        description: "Optional caller budget in USDC. Emits a warning when the cheapest requirement exceeds it.",
      },
    },
    description: "Provide either envelope or headers. Header-only audits are supported for clients that preserve x402 payment-required response headers without a response body.",
    required: [],
  },
  outputSchema: {
    type: "object",
    required: ["ok", "decision", "requirementCount", "networks", "schemes", "payTo", "cheapestUsdc", "mostExpensiveUsdc", "cheapestCompatible", "baseCompatible", "withinBudget", "requirements", "resourceBinding", "timing", "warnings", "evidence"],
    properties: {
      ok: { type: "boolean" },
      decision: { type: "string", enum: ["allow", "review", "deny"] },
      requirementCount: { type: "integer" },
      networks: { type: "array", items: { type: "string" } },
      schemes: { type: "array", items: { type: "string" } },
      payTo: { type: "array", items: { type: "string" } },
      cheapestUsdc: { type: ["number", "null"] },
      mostExpensiveUsdc: { type: ["number", "null"] },
      cheapestCompatible: { type: ["object", "null"] },
      baseCompatible: { type: "boolean" },
      withinBudget: { type: ["boolean", "null"] },
      requirements: { type: "array", items: { type: "object" } },
      resourceBinding: {
        type: "object",
        required: ["hosts", "paths", "consistent"],
        properties: {
          hosts: { type: "array", items: { type: "string" } },
          paths: { type: "array", items: { type: "string" } },
          consistent: { type: "boolean" },
        },
      },
      timing: {
        type: "object",
        required: ["expiredCount", "notYetValidCount", "invalidWindowCount", "unparseableExpiryCount", "unparseableValidAfterCount"],
        properties: {
          expiredCount: { type: "integer", minimum: 0 },
          notYetValidCount: { type: "integer", minimum: 0 },
          invalidWindowCount: { type: "integer", minimum: 0 },
          unparseableExpiryCount: { type: "integer", minimum: 0 },
          unparseableValidAfterCount: { type: "integer", minimum: 0 },
        },
      },
      challengeConsistency: {
        type: "object",
        required: ["headerNames", "rawJsonHeaderNames", "payloadVersions", "bodyMirrorPresent", "consistent", "mismatches"],
        properties: {
          headerNames: { type: "array", items: { type: "string" } },
          rawJsonHeaderNames: { type: "array", items: { type: "string" } },
          payloadVersions: { type: "array", items: { type: "string" } },
          bodyMirrorPresent: { type: "boolean" },
          consistent: { type: "boolean" },
          mismatches: { type: "array", items: { type: "string" } },
        },
      },
      warnings: { type: "array", items: { type: "string" } },
      evidence: {
        type: "object",
        required: ["signerCalled", "paymentSubmitted", "beforeSigningVerdict", "mayInvokeSigner", "noSignerCalledOnDenyOrReview"],
        properties: {
          signerCalled: { type: "boolean", const: false },
          paymentSubmitted: { type: "boolean", const: false },
          beforeSigningVerdict: { type: "string", enum: ["allow", "review", "deny"] },
          mayInvokeSigner: { type: "boolean" },
          noSignerCalledOnDenyOrReview: { type: "boolean", const: true },
        },
      },
    },
  },
  tags: ["x402", "payments", "base", "agent", "audit", "usdc", "bazaar"],
  latencySlaMs: 1000,
  freshness: { mode: "static" },
  trustSignals: {
    dataSources: ["caller-provided-envelope"],
    evidenceFieldRequired: true,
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
      input: {
        envelope: {
          x402Version: 2,
          accepts: [{
            scheme: "exact",
            network: "eip155:8453",
            asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
            payTo: "0xef2cc7d15d3421629f93ffa39727f14179f31c75",
            maxAmountRequired: "10000",
            resource: "https://agentic.clawbots.org/api/agentic/tools/x402-envelope-auditor",
          }],
        },
        maxUsdc: 0.05,
      },
      output: {
        ok: true,
        decision: "allow",
        requirementCount: 1,
        networks: ["eip155:8453"],
        schemes: ["exact"],
        payTo: ["0xef2cc7d15d3421629f93ffa39727f14179f31c75"],
        cheapestUsdc: 0.01,
        mostExpensiveUsdc: 0.01,
        cheapestCompatible: { network: "eip155:8453", scheme: "exact", maxAmountRequired: "10000", usdc: 0.01 },
        baseCompatible: true,
        withinBudget: true,
        requirements: [{ network: "eip155:8453", scheme: "exact", maxAmountRequired: "10000", usdc: 0.01 }],
        resourceBinding: {
          hosts: ["agentic.clawbots.org"],
          paths: ["/api/agentic/tools/x402-envelope-auditor"],
          consistent: true,
        },
        warnings: [],
        evidence: {
          sources: ["envelope.accepts"],
          headerNames: [],
          parsedJson: true,
          signerCalled: false,
          paymentSubmitted: false,
          beforeSigningVerdict: "allow",
          mayInvokeSigner: true,
          noSignerCalledOnDenyOrReview: true,
        },
      },
    },
  ],
};

export default spec;
