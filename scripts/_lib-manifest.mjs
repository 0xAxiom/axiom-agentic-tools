/**
 * Pure manifest builder. Same logic for prebuild AND runtime fallback.
 * Reads no FS, makes no network calls. Pass the specs in, get JSON out.
 */

import { AGENTIC_TOOL_DESCRIPTOR_VERSION } from "../api/_lib/descriptor.mjs";
import { USDC_BASE_ADDR, DEFAULT_NETWORK, dollarsToAtomicUSDC, normalizeNetwork } from "../api/_lib/x402.mjs";
import { MCP_PROTOCOL_VERSION, MCP_SERVER_NAME, MCP_SERVER_VERSION } from "../api/_lib/mcp.mjs";
import { buildCodeSamples, buildMcpClientConfig } from "../api/_lib/code-samples.mjs";
import canonicalize from "canonicalize";
import { keccak256, toBytes } from "viem";

const ERC8257_SLUG_PATTERN = "[a-z0-9](?:[a-z0-9-]*[a-z0-9])?";
const ERC8257_SLUG_RE = new RegExp(`^${ERC8257_SLUG_PATTERN}$`);

function baseUrl() {
  return (process.env.PUBLIC_BASE_URL || "https://agentic.clawbots.org").replace(/\/$/, "");
}

function payTo() {
  return process.env.X402_PAY_TO || "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5";
}

function facilitator() {
  return process.env.X402_FACILITATOR_URL || "https://api.cdp.coinbase.com/platform/v2/x402";
}

export function manifestHash(value) {
  const canonical = canonicalize(value);
  if (!canonical) throw new Error("Failed to canonicalize ERC-8257 manifest");
  return keccak256(toBytes(canonical));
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
  if (!ERC8257_SLUG_RE.test(spec.slug)) throw new Error("invalid ERC-8257 slug");
  const network = normalizeNetwork(spec.x402.network);
  const body = {
    type: "https://ercs.ethereum.org/ERCS/erc-8257#tool-manifest-v1",
    schemaVersion: "erc-8257-tool-manifest/v1",
    slug: spec.slug,
    name: spec.name,
    version: spec.version,
    description: spec.description,
    creatorAddress: payTo(),
    metadataURI: `${base}/.well-known/ai-tool/${spec.slug}.json`,
    endpoint: `${base}/api/agentic/tools/${spec.slug}`,
    mcpName: spec.slug,
    pricing: [{
      amount: dollarsToAtomicUSDC(String(spec.priceUsd)),
      asset: `${network}/erc20:${String(spec.x402.asset).toLowerCase()}`,
      recipient: `${network}:${String(spec.x402.payTo).toLowerCase()}`,
      protocol: "x402",
    }],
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

export function verifyErc8257Manifest(bytes, { expectedMetadataURI, expectedCreatorAddress } = {}) {
  const errors = [];
  let text;
  let doc;
  if (!(bytes instanceof Uint8Array)) errors.push("bytes_type");
  if (bytes?.[0] === 0xef && bytes?.[1] === 0xbb && bytes?.[2] === 0xbf) errors.push("utf8_bom");
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    errors.push("invalid_utf8");
  }
  try {
    doc = JSON.parse(text);
  } catch {
    errors.push("invalid_json");
  }

  const checkNfc = value => {
    if (typeof value === "string" && value !== value.normalize("NFC")) errors.push("non_nfc_string");
    else if (Array.isArray(value)) value.forEach(checkNfc);
    else if (value && typeof value === "object") Object.values(value).forEach(checkNfc);
  };
  if (doc) checkNfc(doc);

  if (doc && expectedMetadataURI !== undefined) {
    let expected;
    try {
      expected = new URL(expectedMetadataURI);
      if (
        expected.protocol !== "https:" ||
        expected.search ||
        expected.hash ||
        !new RegExp(`^\\/.well-known\\/ai-tool\\/${ERC8257_SLUG_PATTERN}\\.json$`).test(expected.pathname)
      ) errors.push("metadata_uri_shape");
    } catch {
      errors.push("metadata_uri_shape");
    }
    if (doc.metadataURI !== expectedMetadataURI) errors.push("metadata_uri_mismatch");
  }
  if (doc && !ERC8257_SLUG_RE.test(String(doc.slug || ""))) errors.push("slug_format");
  if (doc && expectedCreatorAddress !== undefined) {
    const creator = String(doc.creatorAddress || "");
    if (!/^0x[0-9a-f]{40}$/.test(creator)) errors.push("creator_address_format");
    if (creator.toLowerCase() !== String(expectedCreatorAddress).toLowerCase()) errors.push("creator_binding_mismatch");
  }
  if (doc) {
    const recorded = doc.manifestHash;
    if (!/^0x[0-9a-f]{64}$/.test(String(recorded || ""))) errors.push("manifest_hash_format");
    const { manifestHash: ignored, ...hashable } = doc;
    if (typeof recorded === "string" && recorded !== manifestHash(hashable)) errors.push("manifest_hash_mismatch");
  }
  if (doc && Array.isArray(doc.pricing)) {
    const pricingChains = new Set();
    for (const row of doc.pricing) {
      const asset = String(row?.asset || "");
      const recipient = String(row?.recipient || "");
      const assetMatch = /^eip155:([0-9]+)\/erc20:0x[0-9a-f]{40}$/.exec(asset);
      const recipientMatch = /^eip155:([0-9]+):0x[0-9a-f]{40}$/.exec(recipient);
      if (!assetMatch) errors.push("pricing_asset_format");
      if (!recipientMatch) errors.push("pricing_recipient_format");
      if (assetMatch && recipientMatch && assetMatch[1] !== recipientMatch[1]) {
        errors.push("pricing_chain_mismatch");
      }
      if (assetMatch) pricingChains.add(assetMatch[1]);
      if (recipientMatch) pricingChains.add(recipientMatch[1]);
    }
    if (pricingChains.size > 1) errors.push("pricing_chain_mismatch");
  }
  return { ok: errors.length === 0, errors: [...new Set(errors)] };
}

export default { buildManifest, buildSingleToolManifest, buildErc8257ToolManifest, manifestHash, verifyErc8257Manifest };
