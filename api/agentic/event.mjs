/**
 * POST /api/agentic/event — lightweight UI analytics ingest.
 *
 * Body: { event: string, props?: object, ts?: string, path?: string }
 *
 * Counters live in the same in-memory usage module the tool counters use, so
 * /api/agentic/stats shows ui_events_* alongside per-tool calls. Per-instance,
 * resets on cold start. No PII recorded.
 */

import { record as recordUsage } from "../_lib/usage.mjs";

const ALLOWED_EVENTS = new Set([
  "homepage_view",
  "cta_click",
  "tool_card_click",
  "install_tab",
  "install_copy",
  "audit_submit",
  "audit_success",
  "audit_error",
  "api_copy",
]);

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(405).json({ success: false, code: "method_not_allowed" });
  }
  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  if (!body || typeof body !== "object") {
    return res.status(400).json({ success: false, code: "bad_input" });
  }
  const ev = typeof body.event === "string" ? body.event : null;
  if (!ev || !ALLOWED_EVENTS.has(ev)) {
    return res.status(400).json({ success: false, code: "bad_input" });
  }
  // Use the usage counter as the bucket — slug is `ui:<event>` so it groups
  // separately from real tool calls in the per_tool breakdown.
  recordUsage({ slug: `ui:${ev}`, tier: "ui", status: 200, ms: 0 });
  res.setHeader("cache-control", "no-store");
  return res.status(204).end();
}
