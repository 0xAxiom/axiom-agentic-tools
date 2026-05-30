/**
 * POST /api/agentic/mcp — MCP JSON-RPC server endpoint.
 *
 * Thin wrapper. Real dispatcher lives in api/_lib/mcp.mjs and uses
 * registry.invoke for in-process tool calls (one paywall enforcement site).
 *
 * Also reachable at /.well-known/agentic/mcp via vercel.json rewrite.
 */

import { handleMcp } from "../_lib/mcp.mjs";

export default async function handler(req, res) {
  return handleMcp(req, res);
}
