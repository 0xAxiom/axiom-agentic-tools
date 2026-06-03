/**
 * createAgenticRoute(spec, handler) — single wrapper around every tool endpoint.
 *
 * Pipeline:
 *   1. CORS + OPTIONS short-circuit
 *   2. Method allowlist (default: POST only)
 *   3. Request ID
 *   4. INPUT VALIDATION against spec.inputSchema   (400 BEFORE 402 — invariant)
 *   5. Deprecation check                            (410 if removalAt past)
 *   6. checkAccess (x402)                           (402 on failure)
 *   7. handler({input, tier, requestId, slug, payment})
 *   8. OUTPUT VALIDATION against spec.outputSchema  (500 if handler drifted)
 *   9. JSON response + x-request-id + x-payment-response
 *
 * Tools never call res.json, never read auth headers, never set CORS.
 */

import crypto from "node:crypto";
import { respondError } from "./errors.mjs";
import { checkAccess } from "./gate.mjs";
import { validateInput, validateOutput } from "./descriptor.mjs";
import { log } from "./log.mjs";
import { take as takeRateLimit, setHeaders as setRateLimitHeaders } from "./rate-limit.mjs";
import { record as recordUsage } from "./usage.mjs";
import { reportInvocation } from "./opensea-reporter.mjs";
import { buildPaymentRequired, encodePaymentRequiredHeader } from "./x402.mjs";

const DEFAULT_METHODS = ["POST"];
const MAX_INPUT_BYTES = 32 * 1024;

function getRequestId(req) {
  return (
    req?.headers?.["x-vercel-id"] ||
    req?.headers?.["x-request-id"] ||
    crypto.randomUUID()
  );
}

function mergeInput(req) {
  const query = req.query || {};
  const body = (req.method === "POST" && req.body && typeof req.body === "object") ? req.body : {};
  return { ...query, ...body };
}

function isRemoved(spec, now) {
  if (!spec.deprecation?.removalAt) return false;
  const t = Date.parse(spec.deprecation.removalAt);
  return Number.isFinite(t) && t <= now;
}

export function createAgenticRoute(spec, handler, opts = {}) {
  const allowedMethods = spec.allowedMethods || DEFAULT_METHODS;
  const corsMethods = [...new Set([...allowedMethods, "OPTIONS"])].join(", ");
  const isFree = spec.priceUsd === 0;
  const previewHandler = opts.previewHandler;
  const freeTier = spec.marketplace?.freeTier || { enabled: isFree, limit: 50, windowSeconds: 86400 };

  return async function route(req, res) {
    const requestId = getRequestId(req);
    const start = Date.now();
    let tier = "unknown";
    let status = 200;
    let errorCode = null;

    // CORS
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", corsMethods);
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-PAYMENT, PAYMENT-SIGNATURE");
    res.setHeader("Access-Control-Expose-Headers", "X-PAYMENT-RESPONSE, X-Request-Id, PAYMENT-REQUIRED, PAYMENT-RESPONSE");

    if (req.method === "OPTIONS") {
      return res.status(204).end();
    }

    // For paid tools, GET advertises payment requirements as a v2-compliant
    // discovery probe: HTTP 402 + PAYMENT-REQUIRED header carrying base64
    // PaymentRequired envelope. No input validation (GET has no body).
    // Validators (Seller Tools, Bazaar crawlers) hit GET to inspect the
    // resource's payment shape without needing to authenticate.
    if (req.method === "GET" && !isFree && !allowedMethods.includes("GET")) {
      const envelope = buildPaymentRequired(req, {
        priceUsd: String(spec.priceUsd),
        description: spec.description,
        maxTimeoutSeconds: spec.x402.maxTimeoutSeconds,
        spec,
      });
      res.setHeader("PAYMENT-REQUIRED", encodePaymentRequiredHeader(envelope));
      res.setHeader("x-request-id", requestId);
      res.setHeader("cache-control", "no-store");
      log({ requestId, slug: spec.slug, version: spec.version, status: 402, code: "payment_required", ms: Date.now() - start, method: "GET", origin: "discovery-probe" });
      res.status(402);
      return res.json(envelope);
    }

    if (!allowedMethods.includes(req.method)) {
      res.setHeader("Allow", corsMethods);
      log({ requestId, slug: spec.slug, version: spec.version, status: 405, code: "method_not_allowed", ms: Date.now() - start });
      return respondError(res, req, "method_not_allowed", new Error(`method ${req.method}`), { slug: spec.slug });
    }

    // Preview tier? Tighter rate limit, no payment, no output-schema validation.
    // Flag is consumed in the [slug] dispatcher and re-attached to req._previewFlag
    // so it doesn't leak into the validated input body.
    const pf = req._previewFlag ?? req.query?.preview;
    const isPreview = pf === "1" || pf === "true";

    // Rate limit (per-IP). Three distinct buckets:
    //   - tool   : paid endpoints, 60/hour
    //   - free   : free tools (priceUsd:0), 50/day
    //   - preview: ?preview=1 path, 10/hour
    let rlConfig;
    if (isPreview) {
      rlConfig = { tier: "preview", limit: 10, windowMs: 3600_000 };
    } else if (isFree) {
      rlConfig = { tier: "free", limit: freeTier.limit, windowMs: (freeTier.windowSeconds || 86400) * 1000 };
    } else {
      rlConfig = { tier: "tool", limit: 60, windowMs: 3600_000 };
    }
    const rl = takeRateLimit(req, rlConfig);
    setRateLimitHeaders(res, rl);
    if (!rl.allowed) {
      res.setHeader("Retry-After", String(rl.resetSec));
      log({ requestId, slug: spec.slug, version: spec.version, status: 429, code: "rate_limited", ms: Date.now() - start, tier: rlConfig.tier });
      return respondError(res, req, "rate_limited", new Error(`rate-limit exceeded`), { slug: spec.slug });
    }

    // Deprecation
    if (isRemoved(spec, Date.now())) {
      log({ requestId, slug: spec.slug, version: spec.version, status: 410, code: "tool_disabled", ms: Date.now() - start });
      return respondError(res, req, "tool_disabled", null, { slug: spec.slug });
    }

    // INPUT VALIDATION — must happen BEFORE checkAccess so we never 402 on a malformed request.
    let input;
    try {
      input = mergeInput(req);
    } catch (err) {
      log({ requestId, slug: spec.slug, version: spec.version, status: 400, code: "bad_input", ms: Date.now() - start });
      return respondError(res, req, "bad_input", err, { slug: spec.slug });
    }

    let inputBytes = 0;
    try {
      inputBytes = JSON.stringify(input).length;
    } catch {
      inputBytes = MAX_INPUT_BYTES + 1;
    }
    if (inputBytes > MAX_INPUT_BYTES) {
      log({ requestId, slug: spec.slug, version: spec.version, status: 400, code: "bad_input", ms: Date.now() - start, inputBytes });
      return respondError(res, req, "bad_input", new Error(`input exceeded ${MAX_INPUT_BYTES} bytes`), { slug: spec.slug, inputBytes });
    }

    const inputCheck = validateInput(spec.inputSchema, input);
    if (!inputCheck.valid) {
      log({ requestId, slug: spec.slug, version: spec.version, status: 400, code: "bad_input", ms: Date.now() - start, errors: inputCheck.errors.slice(0, 5) });
      return respondError(res, req, "bad_input", new Error(inputCheck.errors.map(e => `${e.path}: ${e.msg}`).join("; ")), { slug: spec.slug, fieldErrors: inputCheck.errors });
    }

    // PREVIEW path: skip gate, call previewHandler, return 200.
    if (isPreview) {
      if (!previewHandler) {
        log({ requestId, slug: spec.slug, version: spec.version, status: 400, code: "bad_input", ms: Date.now() - start, reason: "preview not supported" });
        return respondError(res, req, "bad_input", new Error("preview not supported for this tool"), { slug: spec.slug, fieldErrors: [{ path: "?preview", msg: "preview not supported for this tool" }] });
      }
      let result;
      try {
        result = await previewHandler({ input, requestId, slug: spec.slug });
      } catch (err) {
        status = err?.httpStatus || 500;
        errorCode = err?.code || "tool_error";
        log({ requestId, slug: spec.slug, version: spec.version, status, code: errorCode, ms: Date.now() - start, tier: "preview" });
        return respondError(res, req, errorCode, err, { slug: spec.slug, tier: "preview" });
      }
      res.setHeader("x-request-id", requestId);
      res.setHeader("cache-control", "no-store");
      log({ requestId, slug: spec.slug, version: spec.version, tier: "preview", status: 200, ms: Date.now() - start });
      return res.status(200).json({
        preview: true,
        full_endpoint: `${(process.env.PUBLIC_BASE_URL || "https://agentic.clawbots.org").replace(/\/$/, "")}/api/agentic/tools/${spec.slug}`,
        upgrade_cost_usd: spec.priceUsd,
        result,
      });
    }

    // FREE path: skip gate, no payment header, no settle.
    let gate = null;
    let settleResponseHeader = null;
    if (isFree) {
      tier = "free";
    } else {
      // PAID GATE
      try {
        gate = await checkAccess(req, {
          priceUsd: String(spec.priceUsd),
          resource: opts.resource,
          description: spec.description,
          maxTimeoutSeconds: spec.x402.maxTimeoutSeconds,
          spec,
        });
      } catch (err) {
        log({ requestId, slug: spec.slug, version: spec.version, status: 502, code: "upstream_unavailable", ms: Date.now() - start });
        return respondError(res, req, "upstream_unavailable", err, { slug: spec.slug });
      }

      if (!gate.allowed) {
        status = 402;
        errorCode = gate.errorCode || "payment_required";
        log({ requestId, slug: spec.slug, version: spec.version, status, code: errorCode, ms: Date.now() - start });
        res.setHeader("PAYMENT-REQUIRED", encodePaymentRequiredHeader(gate.envelope));
        res.setHeader("x-request-id", requestId);
        res.setHeader("cache-control", "no-store");
        res.status(402);
        return res.json(gate.envelope);
      }

      tier = "payment";
      settleResponseHeader = gate.settleResponseHeader || null;
    }

    // HANDLER
    let result;
    try {
      result = await handler({ input, tier, requestId, slug: spec.slug, payment: gate?.payment || null });
    } catch (err) {
      status = err?.httpStatus || 500;
      errorCode = err?.code || "tool_error";
      log({ requestId, slug: spec.slug, version: spec.version, status, code: errorCode, ms: Date.now() - start });
      return respondError(res, req, errorCode, err, { slug: spec.slug, tier });
    }

    if (result === undefined || result === null) {
      status = 500;
      errorCode = "output_schema_violation";
      log({ requestId, slug: spec.slug, version: spec.version, status, code: errorCode, ms: Date.now() - start, reason: "handler returned no value" });
      return respondError(res, req, "output_schema_violation", new Error("handler returned no value"), { slug: spec.slug, tier });
    }

    // Recurring-usage hint: every tool answers "when should this be called
    // again?" via next_check_at. Read from spec.recurringHint.intervalSeconds.
    if (spec.recurringHint?.intervalSeconds > 0 && typeof result === "object") {
      result.next_check_at = new Date(Date.now() + spec.recurringHint.intervalSeconds * 1000).toISOString();
    }

    // OUTPUT VALIDATION
    const outCheck = validateOutput(spec.outputSchema, result);
    if (!outCheck.valid) {
      status = 500;
      errorCode = "output_schema_violation";
      log({ requestId, slug: spec.slug, version: spec.version, status, code: errorCode, ms: Date.now() - start, errors: outCheck.errors.slice(0, 5) });
      return respondError(res, req, "output_schema_violation", new Error(outCheck.errors.map(e => `${e.path}: ${e.msg}`).join("; ")), { slug: spec.slug, tier });
    }

    res.setHeader("x-request-id", requestId);
    if (settleResponseHeader) {
      // v2 header (PAYMENT-RESPONSE) + v1 alias (X-PAYMENT-RESPONSE) so both
      // modern @x402/fetch@2.x and legacy x402-fetch@1.x clients see it.
      res.setHeader("PAYMENT-RESPONSE", settleResponseHeader);
      res.setHeader("x-payment-response", settleResponseHeader);
    }
    res.setHeader("cache-control", "no-store");
    const elapsed = Date.now() - start;
    log({
      requestId,
      slug: spec.slug,
      version: spec.version,
      tier,
      status,
      code: errorCode,
      ms: elapsed,
      payer: gate?.payment?.wallet || null,
      tx: gate?.payment?.transaction || null,
    });
    const caller = gate?.payment?.wallet || null;
    recordUsage({ slug: spec.slug, tier, status, ms: elapsed, caller });
    reportInvocation({
      slug: spec.slug,
      caller,
      paid: tier === "payment",
      settlementTxHash: gate?.payment?.transaction || null,
      latencyMs: elapsed,
    }).catch(() => {});
    return res.status(200).json(result);
  };
}

export default createAgenticRoute;
