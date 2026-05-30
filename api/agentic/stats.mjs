/**
 * GET /api/agentic/stats — public usage snapshot.
 *
 * Counters live in memory on the function instance and reset on cold start.
 * That's intentional for the MVP: external monitors can poll this often
 * enough to integrate the picture, and Vercel logs already have the durable
 * record. Move to KV/Upstash if a single instance routinely loses meaningful
 * data between cold starts.
 */

import { snapshot } from "../_lib/usage.mjs";

export default function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("cache-control", "public, max-age=15, s-maxage=15");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (!["GET", "HEAD"].includes(req.method)) {
    res.setHeader("Allow", "GET, HEAD, OPTIONS");
    return res.status(405).json({ success: false, code: "method_not_allowed" });
  }
  res.setHeader("content-type", "application/json");
  return res.status(200).json(snapshot());
}
