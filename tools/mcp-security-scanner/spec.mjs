/** @type {import('../../api/_lib/descriptor.mjs').ToolDescriptor} */
export const spec = {
  slug: "mcp-security-scanner",
  name: "MCP Security Scanner",
  version: "1.0.0",
  category: "agent-builder-tooling",
  description:
    "Scans an MCP server manifest or endpoint for security vulnerabilities — prompt injection in tool descriptions, exfiltration vectors, unbounded resource access, privilege escalation, schema mismatches, transport security issues, and over-permissive scopes. Returns a structured risk report with severity levels and remediation guidance.",
  agentReadableSummary:
    "Analyze an MCP server for security risks. Provide a manifest URL or raw manifest JSON. Returns categorized findings (critical/high/medium/low/info) with remediation steps.",
  priceUsd: 0.05,
  x402: {
    payTo: "0xef2cc7d15d3421629f93ffa39727f14179f31c75",
    asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    network: "base",
    facilitatorMode: "cdp",
    maxTimeoutSeconds: 60,
  },
  inputSchema: {
    type: "object",
    properties: {
      manifestUrl: {
        type: "string",
        description:
          "URL of the MCP server manifest (e.g. https://example.com/.well-known/agentic/manifest.json). Mutually exclusive with manifestJson.",
      },
      manifestJson: {
        type: "object",
        description:
          "Raw MCP manifest JSON object to scan. Mutually exclusive with manifestUrl.",
      },
      checks: {
        type: "array",
        items: {
          type: "string",
          enum: [
            "prompt-injection",
            "exfiltration",
            "resource-access",
            "privilege-escalation",
            "schema-validation",
            "transport-security",
            "scope-permissions",
          ],
        },
        description:
          "Specific check categories to run. Omit to run all checks.",
      },
    },
    oneOf: [{ required: ["manifestUrl"] }, { required: ["manifestJson"] }],
    additionalProperties: false,
  },
  outputSchema: {
    type: "object",
    properties: {
      serverName: { type: "string" },
      scanTimestamp: { type: "string", format: "date-time" },
      toolCount: { type: "integer" },
      findings: {
        type: "array",
        items: {
          type: "object",
          properties: {
            severity: {
              type: "string",
              enum: ["critical", "high", "medium", "low", "info"],
            },
            category: { type: "string" },
            tool: { type: "string" },
            title: { type: "string" },
            description: { type: "string" },
            remediation: { type: "string" },
          },
          required: ["severity", "category", "title", "description"],
        },
      },
      summary: {
        type: "object",
        properties: {
          critical: { type: "integer" },
          high: { type: "integer" },
          medium: { type: "integer" },
          low: { type: "integer" },
          info: { type: "integer" },
          overallRisk: {
            type: "string",
            enum: ["critical", "high", "medium", "low", "clean"],
          },
        },
      },
    },
    required: ["serverName", "scanTimestamp", "toolCount", "findings", "summary"],
  },
  examples: [
    {
      input: {
        manifestUrl:
          "https://agentic.clawbots.org/.well-known/agentic/manifest.json",
      },
      output: {
        serverName: "axiom-agentic-tools",
        scanTimestamp: "2026-05-31T12:00:00Z",
        toolCount: 5,
        findings: [
          {
            severity: "info",
            category: "transport-security",
            title: "HTTPS transport verified",
            description: "Server uses HTTPS with valid certificate.",
          },
        ],
        summary: {
          critical: 0,
          high: 0,
          medium: 0,
          low: 0,
          info: 1,
          overallRisk: "clean",
        },
      },
    },
  ],
  tags: ["security", "mcp", "audit", "agent-safety", "vulnerability-scanner"],
  latencySlaMs: 15000,
  freshness: { mode: "live" },
  trustSignals: {
    evidenceFieldRequired: true,
    dataSources: [
      "https://modelcontextprotocol.io/specification",
      "https://github.com/modelcontextprotocol",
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
};
