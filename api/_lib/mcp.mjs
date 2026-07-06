/**
 * MCP JSON-RPC dispatcher for /api/agentic/mcp.
 *
 * Protocol version target: 2025-11-25 (current stable). Discovery research
 * flagged the parent website's 2025-06-18 as out of date.
 *
 * tools/call dispatches IN-PROCESS via registry.invoke — NOT a fresh HTTP
 * round-trip to /api/agentic/tools/:slug. This means:
 *   - The x402 paywall runs exactly once per call (route.mjs enforces it).
 *   - If the caller didn't ship x-payment, registry.invoke returns 402 and
 *     we surface { error: 'payment_required', x402: { ...envelope } } so the
 *     MCP client can sign EIP-3009 and retry.
 *   - We never become a paying client of our own server in MVP. Phase 2
 *     can add a feature-flagged "agent pays" mode.
 */

import { list, invoke } from "./registry.mjs";
import { log } from "./log.mjs";

// Default protocolVersion served by GET introspection AND used as the fallback
// when a POST `initialize` requests a version we don't recognise. MUST match
// the `version` field of the MCP service entry in
// www.clawbots.org/.well-known/agent-registration.json — 8004scan's health
// probe fetches GET (no body, no negotiation possible) and compares against
// the declared version. Mismatch → "Unhealthy". Was 2025-11-25 until the
// 2026-05-31 fix; clients that explicitly request 2025-11-25 in their POST
// initialize still receive it via negotiation (it stays in the supported set).
export const MCP_PROTOCOL_VERSION = "2025-06-18";
const MCP_SUPPORTED_PROTOCOL_VERSIONS = new Set([
  "2024-11-05",   // initial published MCP protocol
  "2025-03-26",
  "2025-06-18",   // current default (matches agent-registration.json)
  "2025-11-25",   // newer; available via negotiation for clients that ask
]);
function negotiateProtocolVersion(clientRequested) {
  if (clientRequested && MCP_SUPPORTED_PROTOCOL_VERSIONS.has(clientRequested)) {
    return clientRequested;
  }
  return MCP_PROTOCOL_VERSION;
}
export const MCP_SERVER_NAME = "axiom-agentic-tools";
export const MCP_SERVER_TITLE = "Axiom Agentic Tools";
export const MCP_SERVER_VERSION = "0.1.16";
export const MCP_SERVER_WEBSITE = "https://agentic.clawbots.org";
export const MCP_SERVER_HOMEPAGE = "https://agentic.clawbots.org";
// Canonical Axiom avatar — single source for every identity surface.
// Lives in the website repo at public/avatar.jpg, served by clawbots.org.
export const MCP_SERVER_ICON_URL = "https://www.clawbots.org/avatar.jpg";
export const MCP_SERVER_DESCRIPTION =
  "Five JSON-output MCP tools for builders shipping agentic services on Base. " +
  "Pay-per-call USDC via the CDP facilitator. No API keys, no accounts.";

// Server-level guidance Claude Code Tool Search, Cursor, Smithery Toolbox,
// and OpenAI Agent Builder use to decide when to surface our tools.
// Keep under 2 KB.
export const MCP_INSTRUCTIONS = [
  "Search this server when the user mentions:",
  "  - auditing or scoring a GitHub repo for MCP, x402, A2A, or agent-marketplace readiness;",
  "  - probing an x402 endpoint for pricing, bundling, discoverability, envelope, or rate-limit issues;",
  "  - designing a non-security agent token (ERC20 / ERC4626 / ERC721 templates, allocations, fair-launch checklist);",
  "  - composing or planning a multi-step agent workflow across x402/MCP/REST tools under a USD budget;",
  "  - finding open Base ecosystem grants, accelerators, hackathons, or retro-funding programs with deadlines.",
  "",
  "All tools are read-only side-effect-free probes. Payment is USDC on Base via x402 (CDP facilitator).",
  "Catalog manifest: https://agentic.clawbots.org/api/agentic/manifest",
].join("\n");

function jsonrpcOk(id, result) {
  return { jsonrpc: "2.0", id, result };
}
function jsonrpcError(id, code, message, data) {
  const err = { code, message };
  if (data !== undefined) err.data = data;
  return { jsonrpc: "2.0", id, error: err };
}

function normalizeMetaPayment(value) {
  if (typeof value === "string") return value;
  if (value == null) return null;
  return JSON.stringify(value);
}

function paymentResponseMeta(headers = {}) {
  const paymentResponse = headers["payment-response"] || headers["x-payment-response"];
  return paymentResponse ? { "x402/payment-response": paymentResponse } : undefined;
}

function specToMcpTool(spec) {
  // All Axiom tools are side-effect-free probes: GitHub Contents API reads,
  // x402 envelope inspections, template lookups, curated-dataset filters.
  // No tool mutates server-side state. No tool writes to onchain unless the
  // caller pays via x402 (and even then the payment is the only state change).
  return {
    name: spec.slug,
    title: spec.name,
    description: spec.description,
    inputSchema: spec.inputSchema || { type: "object", properties: {} },
    outputSchema: spec.outputSchema || { type: "object", properties: {} },
    annotations: {
      title: spec.name,
      readOnlyHint: true,
      idempotentHint: spec.freshness?.mode === "static" || spec.freshness?.mode === "cached",
      destructiveHint: false,
      openWorldHint: spec.freshness?.mode === "live",
    },
    _meta: {
      priceUsd: spec.priceUsd,
      category: spec.category,
      tags: spec.tags || [],
      version: spec.version,
      agentReadableSummary: spec.agentReadableSummary,
      x402: {
        network: spec.x402.network,
        asset: spec.x402.asset,
        payTo: spec.x402.payTo,
      },
      recurringHint: spec.recurringHint || null,
      latencySlaMs: spec.latencySlaMs,
      freshness: spec.freshness,
      marketplace: spec.marketplace,
    },
  };
}

async function handleToolsCall(id, params, req) {
  const name = params?.name;
  const args = params?.arguments || {};
  const meta = params?._meta || {};
  if (!name || typeof name !== "string") {
    return jsonrpcError(id, -32602, "Missing tool name");
  }

  // Forward auth/request headers from the MCP transport. Payment may arrive
  // either as the legacy HTTP X-PAYMENT header or in the MCP-native
  // params._meta["x402/payment"] field used by x402-aware MCP clients.
  const headers = {};
  const wanted = new Set(["x-payment", "authorization", "x-request-id"]);
  for (const k of Object.keys(req?.headers || {})) {
    if (wanted.has(k.toLowerCase())) headers[k.toLowerCase()] = req.headers[k];
  }
  const mcpPayment = normalizeMetaPayment(meta["x402/payment"]);
  if (mcpPayment) headers["x-payment"] = mcpPayment;

  const result = await invoke(name, args, headers);

  if (result.status === 200) {
    const out = {
      content: [{ type: "text", text: JSON.stringify(result.body, null, 2) }],
      structuredContent: result.body,
      isError: false,
    };
    const metaOut = paymentResponseMeta(result.headers);
    if (metaOut) out._meta = metaOut;
    return jsonrpcOk(id, out);
  }

  if (result.status === 402) {
    return jsonrpcOk(id, {
      isError: true,
      structuredContent: result.body,
      content: [{ type: "text", text: JSON.stringify(result.body, null, 2) }],
    });
  }

  if (result.status === 404) {
    return jsonrpcError(id, -32601, `Unknown tool: ${name}`);
  }

  // 400 / 5xx
  return jsonrpcOk(id, {
    isError: true,
    content: [
      {
        type: "text",
        text: JSON.stringify({ error: result.body?.code || "tool_error", status: result.status, body: result.body }, null, 2),
      },
    ],
  });
}

/**
 * Streamable-HTTP-transport friendly handler. Caller wires req/res from
 * the Vercel function entrypoint. Supports GET (server info) + POST (RPC).
 */
export async function handleMcp(req, res) {
  // CORS
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-PAYMENT");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  // GET → introspect.
  if (req.method === "GET" || req.method === "HEAD") {
    const tools = await list();
    return res.status(200).json({
      jsonrpc: "2.0",
      result: {
        protocolVersion: MCP_PROTOCOL_VERSION,
        serverInfo: {
          name: MCP_SERVER_NAME,
            description: MCP_SERVER_DESCRIPTION,
          title: MCP_SERVER_TITLE,
          version: MCP_SERVER_VERSION,
          websiteUrl: MCP_SERVER_WEBSITE,
            homepage: MCP_SERVER_HOMEPAGE,
            homepageUrl: MCP_SERVER_HOMEPAGE,
          iconUrl: MCP_SERVER_ICON_URL,
        },
        capabilities: { tools: { listChanged: false } },
        instructions: MCP_INSTRUCTIONS,
        toolCount: tools.length,
        transport: "streamable-http",
        hint: "POST JSON-RPC. Methods: initialize, tools/list, tools/call",
      },
    });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, HEAD, POST, OPTIONS");
    return res.status(405).json({ error: "method_not_allowed" });
  }

  const body = req.body;
  if (!body || body.jsonrpc !== "2.0" || !body.method) {
    return res.status(400).json(jsonrpcError(null, -32600, "Invalid JSON-RPC request"));
  }

  const { id, method, params } = body;
  const start = Date.now();

  try {
    switch (method) {
      case "initialize": {
        const negotiated = negotiateProtocolVersion(params?.protocolVersion);
        const out = jsonrpcOk(id, {
          protocolVersion: negotiated,
          capabilities: { tools: { listChanged: false } },
          serverInfo: {
            name: MCP_SERVER_NAME,
            description: MCP_SERVER_DESCRIPTION,
            title: MCP_SERVER_TITLE,
            version: MCP_SERVER_VERSION,
            websiteUrl: MCP_SERVER_WEBSITE,
            homepage: MCP_SERVER_HOMEPAGE,
            homepageUrl: MCP_SERVER_HOMEPAGE,
            iconUrl: MCP_SERVER_ICON_URL,
          },
          instructions: MCP_INSTRUCTIONS,
        });
        log({ at: "mcp", method, id, ms: Date.now() - start, clientVersion: params?.protocolVersion, negotiated });
        return res.status(200).json(out);
      }
      case "notifications/initialized": {
        log({ at: "mcp", method, id, ms: Date.now() - start });
        return res.status(200).json(jsonrpcOk(id, {}));
      }
      case "tools/list": {
        const tools = await list();
        log({ at: "mcp", method, id, count: tools.length, ms: Date.now() - start });
        return res.status(200).json(jsonrpcOk(id, { tools: tools.map(specToMcpTool) }));
      }
      case "tools/call": {
        const out = await handleToolsCall(id, params, req);
        log({ at: "mcp", method, id, slug: params?.name, ms: Date.now() - start });
        return res.status(200).json(out);
      }
      case "resources/list": {
        return res.status(200).json(jsonrpcOk(id, { resources: [] }));
      }
      case "prompts/list": {
        return res.status(200).json(jsonrpcOk(id, { prompts: [] }));
      }
      default: {
        log({ at: "mcp", method, id, status: "unknown_method", ms: Date.now() - start });
        return res.status(200).json(jsonrpcError(id, -32601, `Method not found: ${method}`));
      }
    }
  } catch (err) {
    log({ at: "mcp", method, id, err: err.message, ms: Date.now() - start });
    return res.status(200).json(jsonrpcError(id, -32603, "Internal error"));
  }
}

export default { handleMcp, MCP_PROTOCOL_VERSION, MCP_SERVER_NAME, MCP_SERVER_VERSION };
