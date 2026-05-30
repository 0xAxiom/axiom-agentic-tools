/**
 * POST /api/agentic/tools/:slug
 *
 * Single dispatcher for every paid tool. Looks up the slug in the registry,
 * delegates to the prebuilt createAgenticRoute wrapper for that tool.
 *
 * Unknown slugs → 404 with canonical error envelope.
 */

import { registry } from "../../_lib/registry.mjs";
import { respondError } from "../../_lib/errors.mjs";

export default async function handler(req, res) {
  await registry.load();
  const slug = req.query?.slug;
  if (!slug || typeof slug !== "string") {
    return respondError(res, req, "bad_input", new Error("missing slug"), {});
  }
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
    return respondError(res, req, "not_found", null, {});
  }
  const entry = registry.get(slug);
  if (!entry) {
    return respondError(res, req, "not_found", new Error(`unknown tool: ${slug}`), { slug });
  }
  // Strip Vercel dynamic-route params + the route-layer-recognized `preview`
  // query flag from req.query so neither leaks into the validated input
  // payload (inputSchema additionalProperties:false would reject them).
  // The `preview` flag is consumed by the route layer; keep it on req as
  // a separate field.
  if (req.query && typeof req.query === "object") {
    const previewFlag = req.query.preview;
    const { slug: _slug, preview: _preview, ...rest } = req.query;
    req.query = rest;
    req._previewFlag = previewFlag;
  }
  return entry.route(req, res);
}
