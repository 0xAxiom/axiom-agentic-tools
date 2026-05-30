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
  const entry = registry.get(slug);
  if (!entry) {
    return respondError(res, req, "not_found", new Error(`unknown tool: ${slug}`), { slug });
  }
  return entry.route(req, res);
}
