/**
 * GET /api/agentic/openapi.json
 *
 * Serves the prebuilt OpenAPI 3.1 schema for the agentic surface. Falls back
 * to in-memory generation if the prebuild output is missing. Reachable at
 * /.well-known/agentic/openapi.json via vercel.json rewrite.
 */

import { list } from "../_lib/registry.mjs";
import { buildOpenApi } from "../../scripts/_lib-openapi.mjs";

// Always rebuild from registry at cold start. See manifest.mjs for rationale.
let _cached = null;

async function loadOpenApi() {
  if (_cached) return _cached;
  const specs = await list();
  _cached = buildOpenApi(specs, { fallback: false });
  return _cached;
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (!["GET", "HEAD"].includes(req.method)) {
    res.setHeader("Allow", "GET, HEAD, OPTIONS");
    return res.status(405).json({ success: false, code: "method_not_allowed" });
  }
  try {
    const openapi = await loadOpenApi();
    res.setHeader("content-type", "application/json");
    res.setHeader("cache-control", "public, max-age=300, s-maxage=600");
    res.status(200).json(openapi);
  } catch (err) {
    res.status(500).json({ success: false, code: "tool_error", message: "openapi unavailable" });
  }
}
