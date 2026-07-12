/**
 * Pure manifest builder. Same logic for prebuild AND runtime fallback.
 * Reads no FS, makes no network calls. Pass the specs in, get JSON out.
 */

import { AGENTIC_TOOL_DESCRIPTOR_VERSION } from "../api/_lib/descriptor.mjs";
import { USDC_BASE_ADDR, DEFAULT_NETWORK, dollarsToAtomicUSDC, normalizeNetwork } from "../api/_lib/x402.mjs";
import { MCP_PROTOCOL_VERSION, MCP_SERVER_NAME, MCP_SERVER_VERSION } from "../api/_lib/mcp.mjs";
import { buildCodeSamples, buildMcpClientConfig } from "../api/_lib/code-samples.mjs";
import { createHash } from "node:crypto";

function baseUrl() {
  return (process.env.PUBLIC_BASE_URL || "https://agentic.clawbots.org").replace(/\/$/, "");
}

function payTo() {
  return process.env.X402_PAY_TO || "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5";
}

function facilitator() {
  return process.env.X402_FACILITATOR_URL || "https://api.cdp.coinbase.com/platform/v2/x402";
}

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function manifestHash(value) {
  return `sha256-${createHash("sha256").update(stableStringify(value)).digest("hex")}`;
}

function toolEntry(spec, base) {
  const exampleInput = spec.examples?.[0]?.input || {};
  return {
    slug: spec.slug,
    name: spec.name,
    version: spec.version,
    category: spec.category,
    description: spec.description,
    agentReadableSummary: spec.agentReadableSummary,
    tags: spec.tags || [],
    priceUsd: spec.priceUsd,
    x402: {
      network: normalizeNetwork(spec.x402.network),
      asset: spec.x402.asset,
      payTo: spec.x402.payTo,
      maxAmountRequired: dollarsToAtomicUSDC(String(spec.priceUsd)),
      maxTimeoutSeconds: spec.x402.maxTimeoutSeconds,
    },
    endpoint: `${base}/api/agentic/tools/${spec.slug}`,
    mcpName: spec.slug,
    manifestUrl: `${base}/.well-known/ai-tool/${spec.slug}.json`,
    legacyManifestUrl: `${base}/.well-known/agentic/tools/${spec.slug}.json`,
    inputSchema: spec.inputSchema,
    outputSchema: spec.outputSchema,
    examples: spec.examples,
    codeSamples: buildCodeSamples({ slug: spec.slug, exampleInput }),
    latencySlaMs: spec.latencySlaMs,
    freshness: spec.freshness,
    trustSignals: spec.trustSignals,
    marketplace: {
      bazaar: { discoverable: !!spec.marketplace?.bazaar?.discoverable },
      agenticMarket: spec.marketplace?.agenticMarket || { eligible: true },
      mcpRegistry: spec.marketplace?.mcpRegistry || { name: `io.github.0xAxiom/${MCP_SERVER_NAME}` },
      smithery: spec.marketplace?.smithery || { qualifiedName: `axiombot/${MCP_SERVER_NAME}` },
      x402Index: spec.marketplace?.x402Index || { autoCrawl: true },
    },
    deprecation: spec.deprecation || null,
    recurringHint: spec.recurringHint || null,
    owner: spec.owner,
    supportUrl: spec.supportUrl,
  };
}

/**
 * @param {Array} specs validated AgenticToolDescriptor[]
 * @param {object} opts { generatedAt?, fallback? }
 */
export function buildManifest(specs, opts = {}) {
  const base = baseUrl();
  return {
    schemaVersion: AGENTIC_TOOL_DESCRIPTOR_VERSION,
    generatedAt: opts.generatedAt || new Date().toISOString(),
    fallback: !!opts.fallback,
    baseUrl: base,
    server: {
      name: MCP_SERVER_NAME,
      version: MCP_SERVER_VERSION,
      transport: "streamable-http",
      mcpProtocolVersion: MCP_PROTOCOL_VERSION,
      mcpEndpoint: `${base}/api/agentic/mcp`,
      manifestEndpoint: `${base}/api/agentic/manifest`,
      openapiEndpoint: `${base}/api/agentic/openapi.json`,
      healthEndpoint: `${base}/api/agentic/health`,
    },
    facilitator: {
      url: facilitator(),
      network: DEFAULT_NETWORK,
      asset: USDC_BASE_ADDR,
      payTo: payTo(),
    },
    discovery: {
      agenticMarket: { eligible: true, surface: "https://agentic.market" },
      x402Bazaar: { eligible: true, indexer: "CDP facilitator at api.cdp.coinbase.com" },
      x402Index: { eligible: true, verifyPath: "/.well-known/402index-verify.txt" },
      mcpRegistry: { eligible: true, namespace: `io.github.0xAxiom/${MCP_SERVER_NAME}` },
      smithery: { eligible: true, qualifiedName: `axiombot/${MCP_SERVER_NAME}`, listingUrl: `https://smithery.ai/servers/axiombot/${MCP_SERVER_NAME}` },
    },
    mcpClient: buildMcpClientConfig(),
    count: specs.length,
    tools: specs.map(s => toolEntry(s, base)),
  };
}

export function buildSingleToolManifest(spec) {
  const base = baseUrl();
  return toolEntry(spec, base);
}

export function buildErc8257ToolManifest(spec) {
  const base = baseUrl();
  const body = {
    schemaVersion: "erc-8257-tool-manifest/v1",
    slug: spec.slug,
    name: spec.name,
    version: spec.version,
    description: spec.description,
    creatorAddress: payTo(),
    metadataURI: `${base}/.well-known/ai-tool/${spec.slug}.json`,
    endpoint: `${base}/api/agentic/tools/${spec.slug}`,
    mcpName: spec.slug,
    payment: {
      protocol: "x402",
      version: 2,
      network: normalizeNetwork(spec.x402.network),
      asset: spec.x402.asset,
      payTo: spec.x402.payTo,
      maxAmountRequired: dollarsToAtomicUSDC(String(spec.priceUsd)),
      maxTimeoutSeconds: spec.x402.maxTimeoutSeconds,
    },
    inputSchema: spec.inputSchema,
    outputSchema: spec.outputSchema,
    verifiability: {
      tier: "self-attested",
      attester: payTo(),
      proof: `${base}/.well-known/ai-tool/${spec.slug}.json`,
    },
    owner: spec.owner,
    supportUrl: spec.supportUrl,
  };
  return { ...body, manifestHash: manifestHash(body) };
}

export default { buildManifest, buildSingleToolManifest, buildErc8257ToolManifest, manifestHash };
