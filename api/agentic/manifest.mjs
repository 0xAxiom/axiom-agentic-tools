/**
 * GET /api/agentic/manifest
 *
 * Returns the aggregated AgenticToolDescriptor v1 catalog. Reads the
 * prebuilt public/.well-known/agentic/manifest.json on disk. If the file
 * isn't there (local dev before prebuild), regenerates in-memory from the
 * registry so the surface is never broken.
 *
 * Also reachable at /.well-known/agentic/manifest via vercel.json rewrite.
 */

import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { list } from "../_lib/registry.mjs";
import { buildManifest } from "../../scripts/_lib-manifest.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "../..");
const MANIFEST_PATH = path.join(PROJECT_ROOT, "public/.well-known/agentic/manifest.json");

let _cached = null;

async function loadManifest() {
  if (_cached) return _cached;
  if (existsSync(MANIFEST_PATH)) {
    try {
      _cached = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
      return _cached;
    } catch { /* fall through to rebuild */ }
  }
  const specs = await list();
  _cached = buildManifest(specs, { fallback: true });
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
    const manifest = await loadManifest();
    res.setHeader("content-type", "application/json");
    res.setHeader("cache-control", "public, max-age=300, s-maxage=600, stale-while-revalidate=86400");
    res.status(200).json(manifest);
  } catch (err) {
    res.status(500).json({ success: false, code: "tool_error", message: "manifest unavailable" });
  }
}
