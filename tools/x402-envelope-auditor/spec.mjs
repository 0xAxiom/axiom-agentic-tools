export const spec = {
  slug: "x402-envelope-auditor",
  name: "x402 Envelope Auditor",
  version: "1.0.0",
  category: "agent-builder-tooling",
  description:
    "Normalize and audit an x402 402-payment envelope before an agent spends. Accepts a raw response body, a JSON envelope, or x402 payment headers and returns requirement count, networks, schemes, payTo recipients, USDC price bounds, resource-host binding, expiry freshness, HTTP Message Signatures response-integrity proof completeness, deterministic quote fingerprints for receipt logging, the cheapest compatible non-expired Base-USDC requirement, a deterministic allow/review/deny decision, a next-step recommendation, facilitator hints, and fail-closed warnings for malformed, expired, wrong-host, or non-Base quotes. $0.01/call.",
  agentReadableSummary:
    "Audit an x402 payment-required envelope for normalized requirements, USDC prices, quote fingerprints, response-integrity proof fields, spend decision, and warnings before paying.",
  priceUsd: 0.01,
  x402: {
    network: "base",
    asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    payTo: "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5",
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
      expectedPayTo: {
        type: "string",
        description: "Optional expected recipient address. When set, compatible quotes must pay this recipient exactly.",
      },
      expectedResourceHost: {
        type: "string",
        description: "Optional expected hostname for requirement.resource. When set, compatible quotes must bind to this host exactly.",
      },
      expectedScheme: {
        type: "string",
        default: "exact",
        description: "Expected x402 payment scheme. Defaults to exact; non-matching schemes are review/deny until a caller explicitly handles them.",
      },
      maxUsdc: {
        type: "number",
        minimum: 0,
        description: "Optional caller budget in USDC. Emits a warning when the cheapest requirement exceeds it.",
      },
      requireSingleRecipient: {
        type: "boolean",
        default: true,
        description: "When true, mixed-recipient quote sets are denied until a caller/operator reviews recipient drift.",
      },
      requireResourceBinding: {
        type: "boolean",
        default: true,
        description: "When true, compatible requirements must include a parseable resource URL host so spend approval is bound to the endpoint being called.",
      },
    },
    required: ["envelope"],
  },
  outputSchema: {
    type: "object",
    required: ["ok", "decision", "requirementCount", "networks", "schemes", "payTo", "cheapestUsdc", "mostExpensiveUsdc", "cheapestCompatible", "baseCompatible", "withinBudget", "requirements", "warnings", "evidence"],
    properties: {
      ok: { type: "boolean" },
      decision: { type: "string", enum: ["allow", "review", "deny"] },
      recommendation: {
        type: "object",
        properties: {
          nextStep: { type: "string", enum: ["safe_to_prepare_payment_outside_this_tool", "human_or_policy_review_before_payment", "do_not_pay"] },
          reason: { type: "string" },
          reasons: { type: "array", items: { type: "string" } },
          spendCeilingDeltaUsdc: { type: ["number", "null"] },
          recipientCount: { type: "integer" },
          requireResourceBinding: { type: "boolean" },
        },
      },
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
      warnings: { type: "array", items: { type: "string" } },
      evidence: { type: "object" },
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
    wallet: "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5",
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
            payTo: "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5",
            resource: "https://agentic.clawbots.org/api/agentic/tools/x402-envelope-auditor",
            maxAmountRequired: "10000",
          }],
        },
        maxUsdc: 0.05,
        expectedResourceHost: "agentic.clawbots.org",
        expectedScheme: "exact",
      },
      output: {
        ok: true,
        decision: "allow",
        recommendation: {
          nextStep: "safe_to_prepare_payment_outside_this_tool",
          reason: "cheapest compatible Base USDC quote is within policy budget",
          reasons: [],
          spendCeilingDeltaUsdc: 0.04,
          recipientCount: 1,
        },
        requirementCount: 1,
        networks: ["eip155:8453"],
        schemes: ["exact"],
        payTo: ["0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5"],
        cheapestUsdc: 0.01,
        mostExpensiveUsdc: 0.01,
        cheapestCompatible: { network: "eip155:8453", scheme: "exact", maxAmountRequired: "10000", usdc: 0.01 },
        baseCompatible: true,
        withinBudget: true,
        requirements: [{ network: "eip155:8453", scheme: "exact", maxAmountRequired: "10000", usdc: 0.01 }],
        warnings: [],
        evidence: { sources: ["envelope.accepts"], headerNames: [], parsedJson: true, expectedPayTo: null },
      },
    },
  ],
};

export default spec;
