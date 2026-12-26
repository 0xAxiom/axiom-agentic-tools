/**
 * GET /api/agentic/health
 *
 * Lightweight, always-200 health probe. Used by 402index.io hourly checks
 * and external monitors. Reveals enough discovery surface for crawlers to
 * confirm the server is configured for marketplace indexing.
 */

import { size } from "../_lib/registry.mjs";
import { isCdpFacilitator, USDC_BASE_ADDR, DEFAULT_NETWORK, normalizeNetwork, buildPaymentCapabilitySummary } from "../_lib/x402.mjs";
import { MCP_PROTOCOL_VERSION } from "../_lib/mcp.mjs";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("cache-control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (!["GET", "HEAD"].includes(req.method)) {
    res.setHeader("Allow", "GET, HEAD, OPTIONS");
    return res.status(405).json({ ok: false, error: "method_not_allowed" });
  }

  let toolCount = 0;
  let registryError = null;
  try {
    toolCount = await size();
  } catch (err) {
    registryError = err.message;
  }

  res.status(200).json({
    ok: registryError === null,
    ts: new Date().toISOString(),
    commit: process.env.VERCEL_GIT_COMMIT_SHA || null,
    toolCount,
    facilitatorUrl: process.env.X402_FACILITATOR_URL || "https://api.cdp.coinbase.com/platform/v2/x402",
    facilitatorIsCdp: isCdpFacilitator(),
    paymentCapabilities: buildPaymentCapabilitySummary({
      facilitatorUrl: process.env.X402_FACILITATOR_URL || "https://api.cdp.coinbase.com/platform/v2/x402",
      nodeEnv: process.env.NODE_ENV,
    }),
    mcpProtocolVersion: MCP_PROTOCOL_VERSION,
    payTo: process.env.X402_PAY_TO || "0xef2cc7d15d3421629f93ffa39727f14179f31c75",
    network: normalizeNetwork(process.env.X402_NETWORK || DEFAULT_NETWORK),
    asset: USDC_BASE_ADDR,
    registryError,
  });
}
