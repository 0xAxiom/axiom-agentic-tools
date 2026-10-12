export const spec = {
  slug: "x402-envelope-auditor",
  name: "x402 Envelope Auditor",
  version: "1.0.1",
  category: "agent-builder-tooling",
  description:
    "Normalize and audit an x402 402-payment envelope before an agent spends. Accepts a raw response body, a JSON envelope, or x402 payment headers and returns requirement count, networks, schemes, payTo recipients, receiverAuthorizer values, USDC price bounds, the cheapest compatible Base-USDC requirement, a deterministic allow/review/deny decision, no-signer evidence, and fail-closed warnings for malformed, unsupported-scheme, missing-asset, unbound-resource, non-HTTPS-resource, host/path binding mismatch, receiverAuthorizer mismatch, HTTP method drift in x402 v2 resource objects, expired, future-valid, inverted timing-window, header/body challenge drift, or non-Base quotes. Allow decisions require explicit expectedPayTo, expectedResourceHost, expectedResourcePath, and expectedReceiverAuthorizer when an authorizer is advertised. $0.01/call.",
  agentReadableSummary:
    "Audit an x402 payment-required envelope and return normalized payment requirements, USDC prices, cheapest compatible Base-USDC quote, no-signer spend decision, and explicit signer-binding warnings before paying.",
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
        description: "Optional response headers. x402 v2 header values should be base64 encoded JSON; raw JSON headers are accepted only to warn about stale/non-compliant transport. May be supplied without envelope when the caller only captured headers.",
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
      maxUsdc: {
        type: "number",
        minimum: 0,
        description: "Optional caller budget in USDC. Emits a warning when the cheapest requirement exceeds it.",
      },
      expectedResourceHost: {
        type: "string",
        description: "Optional host the x402 resource binding must match before any allow decision, for example agentic.clawbots.org.",
      },
      expectedResourcePath: {
        type: "string",
        description: "Optional path plus query the x402 resource binding must match before any allow decision, for example /api/x402-envelope-auditor.",
      },
      expectedPayTo: {
        type: "string",
        pattern: "^0x[a-fA-F0-9]{40}$",
        description: "Optional expected payTo EVM address. If provided, no requirement can be allowed until its payTo matches this address exactly.",
      },
      expectedReceiverAuthorizer: {
        type: "string",
        pattern: "^0x[a-fA-F0-9]{40}$",
        description: "Optional expected receiverAuthorizer EVM address. Required for an allow decision when any x402 requirement advertises a receiverAuthorizer.",
      },
    },
    anyOf: [{ required: ["envelope"] }, { required: ["headers"] }],
  },
  outputSchema: {
    type: "object",
    required: ["ok", "decision", "requirementCount", "networks", "schemes", "payTo", "cheapestUsdc", "mostExpensiveUsdc", "cheapestCompatible", "baseCompatible", "withinBudget", "requirements", "warnings", "signerSafety", "evidence"],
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
      warnings: { type: "array", items: { type: "string" } },
      signerSafety: { type: "object" },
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
            maxAmountRequired: "10000",
            resource: "https://agentic.clawbots.org/api/x402-envelope-auditor",
          }],
        },
        maxUsdc: 0.05,
        expectedResourceHost: "agentic.clawbots.org",
        expectedResourcePath: "/api/x402-envelope-auditor",
        expectedPayTo: "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5",
        expectedReceiverAuthorizer: "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5",
      },
      output: {
        ok: true,
        decision: "allow",
        requirementCount: 1,
        networks: ["eip155:8453"],
        schemes: ["exact"],
        payTo: ["0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5"],
        cheapestUsdc: 0.01,
        mostExpensiveUsdc: 0.01,
        cheapestCompatible: { network: "eip155:8453", scheme: "exact", maxAmountRequired: "10000", usdc: 0.01, resource: "https://agentic.clawbots.org/api/x402-envelope-auditor" },
        baseCompatible: true,
        withinBudget: true,
        requirements: [{ network: "eip155:8453", scheme: "exact", maxAmountRequired: "10000", usdc: 0.01 }],
        warnings: [],
        signerSafety: { signerCalled: false, paymentSubmitted: false, beforeSigningVerdict: "allow", mayInvokeSigner: true },
        evidence: { sources: ["envelope.accepts"], headerNames: [], parsedJson: true, expectedPayTo: "0x523eff3db03938eaa31a5a6fbd41e3b9d23edde5", expectedResourceHost: "agentic.clawbots.org", expectedResourcePath: "/api/x402-envelope-auditor", resourceHosts: ["agentic.clawbots.org"] },
      },
    },
  ],
};

export default spec;
