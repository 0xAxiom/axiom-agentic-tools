/** @type {import('../../api/_lib/descriptor.mjs').ToolDescriptor} */
export const spec = {
  slug: "erc8257-manifest-auditor",
  name: "ERC-8257 Manifest Auditor",
  version: "1.0.0",
  category: "agent-builder-tooling",
  description: "Audit an ERC-8257 tool manifest for schema, origin binding, creator address, parser-boundary, and canonical manifest-hash integrity before registration or consumption.",
  agentReadableSummary: "Provide a raw ERC-8257 manifest and receive fail-closed checks for origin binding, creator identity, and manifestHash integrity. No network fetch or signing is performed.",
  priceUsd: 0.01,
  x402: { payTo: "0xef2cc7d15d3421629f93ffa39727f14179f31c75", asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", network: "base", facilitatorMode: "cdp", maxTimeoutSeconds: 30 },
  inputSchema: {
    type: "object",
    properties: {
      manifest: { type: "object", description: "Raw ERC-8257 tool manifest JSON object." },
      expected: {
        type: "object",
        properties: {
          origin: { type: "string", description: "Optional expected HTTPS origin." },
          creatorAddress: { type: "string", description: "Optional expected creator EVM address." },
        },
        additionalProperties: false,
      },
    },
    required: ["manifest"],
    additionalProperties: false,
  },
  outputSchema: {
    type: "object",
    properties: {
      ok: { type: "boolean" },
      schemaVersion: { type: ["string", "null"] },
      slug: { type: ["string", "null"] },
      name: { type: ["string", "null"] },
      creatorAddress: { type: ["string", "null"] },
      metadataURI: { type: ["string", "null"] },
      endpoint: { type: ["string", "null"] },
      checks: { type: "array" },
      failureCount: { type: "integer" },
      parser: { type: "object" },
    },
    required: ["ok", "checks", "failureCount", "parser"],
  },
  examples: [{
    input: { manifest: { schemaVersion: "erc-8257-tool-manifest/v1", slug: "example", name: "Example", creatorAddress: "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5", metadataURI: "https://example.com/.well-known/ai-tool/example.json", endpoint: "https://example.com/api/example", manifestHash: "sha256-<computed>" } },
    output: { ok: false, schemaVersion: "erc-8257-tool-manifest/v1", slug: "example", name: "Example", creatorAddress: "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5", metadataURI: "https://example.com/.well-known/ai-tool/example.json", endpoint: "https://example.com/api/example", checks: [{ check: "manifestHash", status: "fail", message: "manifestHash does not match canonical stable JSON bytes" }], failureCount: 1, parser: { bytes: 400, maxBytes: 1048576, maxDepth: 12, maxNodes: 5000 } },
  }],
  tags: ["erc-8257", "manifest", "provenance", "security", "agent-builder-tooling"],
  latencySlaMs: 1000,
  freshness: { mode: "static" },
  trustSignals: { evidenceFieldRequired: true, dataSources: ["https://eips.ethereum.org/EIPS/eip-8257"] },
  marketplace: { bazaar: { discoverable: true }, agenticMarket: { eligible: true } },
  owner: { name: "Axiom", wallet: "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5" },
  supportUrl: "https://github.com/0xAxiom/axiom-agentic-tools/issues",
};
