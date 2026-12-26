/**
 * x402 v2 helpers + bazaar extension wiring.
 *
 * - dollarsToAtomicUSDC: "$0.10" → "100000" (6 decimals, string)
 * - buildPaymentRequirements: returns one v2 PaymentRequirements object — the
 *   element that goes into accepts[]. Field names match the v2 spec
 *   (`amount`, not `maxAmountRequired`).
 * - buildPaymentRequired: returns the full v2 PaymentRequired envelope. v2
 *   moved `resource` to a top-level object (url/description/mimeType),
 *   `extensions.bazaar` to top level (not per-accept), and bumped
 *   x402Version to 2. The base64-encoded form goes in the PAYMENT-REQUIRED
 *   response header per specs/transports-v2/http.md.
 * - verifyPayment + settlePayment: thin facilitator client. Defaults to the
 *   CDP v2 facilitator at api.cdp.coinbase.com/platform/v2/x402 — the
 *   indexer source for Bazaar.
 *
 * Zero deps beyond globalThis.fetch.
 *
 * Canonical upstream: https://github.com/x402-foundation/x402
 * Spec: https://github.com/x402-foundation/x402/tree/main/specs
 * Bazaar ext: https://github.com/x402-foundation/x402/blob/main/specs/extensions/bazaar.md
 */

export const USDC_BASE_ADDR = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
// v2: CAIP-2 network identifier (was "base" pre-2026-05-30 cutover; CDP
// /supported lists both `base + v1` and `eip155:8453 + v2` for Base mainnet,
// but Bazaar discovery + Agentic Market validator are v2-only).
export const DEFAULT_NETWORK = "eip155:8453";
export const DEFAULT_FACILITATOR_URL = "https://api.cdp.coinbase.com/platform/v2/x402";
export const DEFAULT_PAY_TO = "0xef2cc7d15d3421629f93ffa39727f14179f31c75";
export const SUPPORTED_PAYMENT_PAIRS = new Set(["exact|eip155:8453"]);
export const FACILITATOR_MODES = new Set(["cdp", "self-hosted"]);

export function isSupportedFacilitatorMode(mode) {
  return FACILITATOR_MODES.has(mode);
}

export function normalizeNetwork(network) {
  // Some Vercel envs still carry the old v1 alias. Keep operator env drift from
  // leaking a v1 `base` value into v2 PaymentRequired envelopes.
  return network === "base" ? DEFAULT_NETWORK : network;
}

export function isSupportedPaymentPair(scheme, network) {
  return SUPPORTED_PAYMENT_PAIRS.has(`${scheme}|${normalizeNetwork(network)}`);
}

/**
 * Per the x402 v2 transport spec (specs/transports-v2/http.md), the canonical
 * wire location for the PaymentRequired object is the base64-encoded
 * `PAYMENT-REQUIRED` response header. We keep the JSON body too for
 * backward-compatible v1 clients. Bazaar + CDP read the header.
 */
export function encodePaymentRequiredHeader(envelope) {
  try {
    return Buffer.from(JSON.stringify(envelope), "utf-8").toString("base64");
  } catch {
    return "";
  }
}

const FACILITATOR_URL = (process.env.X402_FACILITATOR_URL || DEFAULT_FACILITATOR_URL).replace(/\/$/, "");
const CDP_KEY_ID      = process.env.CDP_API_KEY_ID || null;
const CDP_KEY_SECRET  = process.env.CDP_API_KEY_SECRET || null;
const PAY_TO          = process.env.X402_PAY_TO || DEFAULT_PAY_TO;
const NETWORK         = normalizeNetwork(process.env.X402_NETWORK || DEFAULT_NETWORK);
const FACILITATOR_TIMEOUT_MS = 15_000;

// Self-hosted so the discovery surface does not depend on an external URL
// that can move. Public spec: github.com/coinbase/x402/tree/main/specs.
const BAZAAR_EXTENSION_SCHEMA_URL = (
  (process.env.PUBLIC_BASE_URL || "https://agentic.clawbots.org").replace(/\/$/, "")
  + "/.well-known/schemas/x402-extension-bazaar-v2.json"
);

// CDP_API_KEY_SECRET may arrive in one of three formats:
//   1. Raw PEM block (ECDSA P-256, multiline `-----BEGIN PRIVATE KEY-----…`)
//   2. Base64 of that PEM (ECDSA encoded for env-var dashboards that mangle newlines)
//   3. Single-line 88-char base64 (Ed25519 expanded private key, 64 bytes)
// The @coinbase/cdp-sdk auto-detects (1) vs (3) inside generateJwt. We only
// need to undo the (2) wrapping so the SDK sees raw PEM. (3) passes through
// untouched: not BEGIN, base64-decode yields 64 binary bytes that don't start
// with BEGIN, falls through to return-original.
function normalizeCdpSecret(secret) {
  if (!secret) return secret;
  if (secret.startsWith("-----BEGIN")) return secret;
  try {
    const decoded = Buffer.from(secret, "base64").toString("utf-8");
    if (decoded.startsWith("-----BEGIN")) return decoded;
  } catch { /* fall through */ }
  return secret;
}

// CDP-issued JWT must have:
//   requestHost = "api.cdp.coinbase.com"               (NO scheme, NO path)
//   requestPath = "/platform/v2/x402/<verb>"           (FULL path)
// Mis-shaping these is the #1 cause of 401 from CDP /platform/v2/x402.
const CDP_HOST = "api.cdp.coinbase.com";
const CDP_BASE_PATH = "/platform/v2/x402";

async function authHeaders(method, verbPath) {
  const h = { "content-type": "application/json", "accept": "application/json" };
  if (!CDP_KEY_ID || !CDP_KEY_SECRET) return h;
  if (!isCdpFacilitator()) return h;  // public facilitators don't need auth
  // CDP requires a JWT signed with the EC private key in CDP_API_KEY_SECRET.
  // @coinbase/x402 ships the canonical signer; it's safe in serverless.
  try {
    const { createAuthHeader, createCorrelationHeader } = await import("@coinbase/x402");
    const secret = normalizeCdpSecret(CDP_KEY_SECRET);
    h.Authorization = await createAuthHeader(
      CDP_KEY_ID,
      secret,
      method,
      CDP_HOST,
      `${CDP_BASE_PATH}${verbPath}`,
    );
    try { h["Correlation-Context"] = createCorrelationHeader(); } catch {}
  } catch (err) {
    // Fall through with no auth — facilitator will 401 with a clear cause.
  }
  return h;
}

export function isCdpFacilitator() {
  return /^https:\/\/api\.cdp\.coinbase\.com/.test(FACILITATOR_URL);
}

/**
 * Production must not silently select the public x402.org facilitator.
 * CDP's default and an explicitly configured self-hosted facilitator are valid.
 */
export function validateFacilitatorConfig({ facilitatorUrl = FACILITATOR_URL, nodeEnv = process.env.NODE_ENV } = {}) {
  const isPublic = /^https:\/\/(?:www\.)?x402\.org(?:\/|$)/i.test(facilitatorUrl);
  const ok = nodeEnv !== "production" || !isPublic;
  return { ok, isPublic, facilitatorUrl, reason: ok ? null : "production_public_facilitator" };
}

/**
 * Validate the route-level payment policy before advertising or handling a
 * paid tool. Pair support and facilitator safety are one gate: a route must
 * satisfy both, rather than checking either condition independently.
 */
export function validatePaymentPolicy({
  scheme = "exact",
  network = NETWORK,
  facilitatorUrl = FACILITATOR_URL,
  nodeEnv = process.env.NODE_ENV,
} = {}) {
  const normalizedNetwork = normalizeNetwork(network);
  if (!isSupportedPaymentPair(scheme, normalizedNetwork)) {
    return {
      ok: false,
      reason: "unsupported_payment_pair",
      scheme,
      network: normalizedNetwork,
      facilitator: validateFacilitatorConfig({ facilitatorUrl, nodeEnv }),
    };
  }
  const facilitator = validateFacilitatorConfig({ facilitatorUrl, nodeEnv });
  if (!facilitator.ok) {
    return {
      ok: false,
      reason: facilitator.reason,
      scheme,
      network: normalizedNetwork,
      facilitator,
    };
  }
  return { ok: true, reason: null, scheme, network: normalizedNetwork, facilitator };
}

/**
 * Validate the signing-bound payment configuration before an envelope is emitted.
 * A supported pair with a malformed payTo is still unsafe: clients could sign a
 * quote that cannot settle to the intended recipient.
 */
export function buildPaymentCapabilitySummary({ facilitatorUrl = FACILITATOR_URL, nodeEnv = process.env.NODE_ENV } = {}) {
  const facilitator = validateFacilitatorConfig({ facilitatorUrl, nodeEnv });
  const mode = isCdpFacilitatorUrl(facilitatorUrl)
    ? "cdp"
    : /^https:\/\/(?:www\.)?x402\.org(?:\/|$)/i.test(facilitatorUrl)
      ? "public"
      : "self-hosted";
  return {
    supportedPairs: [...SUPPORTED_PAYMENT_PAIRS].sort(),
    facilitator: {
      mode,
      url: facilitatorUrl,
      productionSafe: facilitator.ok,
    },
    productionSafe: facilitator.ok && SUPPORTED_PAYMENT_PAIRS.size > 0,
  };
}

function isCdpFacilitatorUrl(url) {
  return /^https:\/\/api\.cdp\.coinbase\.com(?:\/|$)/i.test(url);
}

export function validatePaymentConfig({ scheme = "exact", network = NETWORK, payTo = PAY_TO } = {}) {
  const normalizedNetwork = normalizeNetwork(network);
  if (!isSupportedPaymentPair(scheme, normalizedNetwork)) {
    return { ok: false, reason: "unsupported_payment_pair", scheme, network: normalizedNetwork };
  }
  const payToString = String(payTo);
  if (!/^0x[0-9a-fA-F]{40}$/.test(payToString)) {
    return { ok: false, reason: "invalid_payTo", scheme, network: normalizedNetwork };
  }
  if (/^0x0{40}$/i.test(payToString)) {
    return { ok: false, reason: "zero_payTo", scheme, network: normalizedNetwork };
  }
  return { ok: true, reason: null, scheme, network: normalizedNetwork, payTo: payToString };
}

export function validatePaymentRequirements(requirements = {}) {
  const scheme = requirements.scheme;
  const network = normalizeNetwork(requirements.network);
  if (!isSupportedPaymentPair(scheme, network)) {
    return { ok: false, reason: "unsupported_payment_pair", scheme, network };
  }
  if (typeof requirements.amount !== "string" || !/^[1-9][0-9]*$/.test(requirements.amount)) {
    return { ok: false, reason: "invalid_amount", scheme, network };
  }
  if (typeof requirements.asset !== "string" || requirements.asset.toLowerCase() !== USDC_BASE_ADDR.toLowerCase()) {
    return { ok: false, reason: "unsupported_asset", scheme, network };
  }
  const recipient = validatePaymentConfig({ scheme, network, payTo: requirements.payTo });
  if (!recipient.ok) return recipient;
  return {
    ok: true,
    reason: null,
    scheme,
    network,
    amount: requirements.amount,
    asset: requirements.asset,
    payTo: recipient.payTo,
  };
}

/**
 * Convert dollars (e.g. "0.10") to USDC atomic units (6 decimals).
 * Always returns a string to avoid JSON-number precision loss.
 */
export function dollarsToAtomicUSDC(dollarsStr) {
  const n = Number(dollarsStr);
  if (!Number.isFinite(n) || n < 0) return "0";
  return Math.round(n * 1_000_000).toString();
}

function buildResourceUrl(req) {
  const proto = req.headers["x-forwarded-proto"] || "https";
  const host  = req.headers["x-forwarded-host"]  || req.headers.host;
  // Strip query string. Vercel dynamic routes like /api/agentic/tools/[slug]
  // expose req.url as "/api/agentic/tools/foo?slug=foo" — the duplicate slug
  // in the query is a routing artifact, not part of the canonical resource
  // identifier. CDP Bazaar catalogs by URL; including the query string makes
  // each settle look like a different concrete URL and (combined with a
  // routeTemplate :param mismatch) can prevent indexing promotion.
  const path = (req.url || "/").split("?")[0];
  return `${proto}://${host}${path}`;
}

/**
 * Bazaar extension block. Per specs/extensions/bazaar.md it lives at the
 * TOP-LEVEL `extensions.bazaar` of the PaymentRequired envelope — NOT inside
 * accepts[N].extensions. info.input.type is the required discriminator
 * ("http" | "mcp"). info.output + routeTemplate + schema are optional but
 * Bazaar indexers (CDP, agentic.market) score servers higher when present.
 */
function buildBazaarExtensionV2(spec, publicBaseUrl) {
  if (!spec) return null;
  const slug = spec.slug;
  // spec.inputSchema is the SAME JSON Schema that route.mjs uses to validate
  // request bodies (the 400-before-402 invariant). Surface a copy of it inside
  // the bazaar extension so discovery systems (Agentic Market Seller Tools,
  // CDP Bazaar catalog) can show consumers what the input shape must be —
  // clears the "Input schema present: no" quality signal. Read-only here:
  // route.mjs continues to use the same spec.inputSchema for actual validation;
  // we do not mutate either copy.
  const inputSchema = spec.inputSchema || { type: "object" };
  const outputSchema = spec.outputSchema || { type: "object" };
  const exampleOutput = spec.examples?.[0]?.output ?? null;
  const exampleInput = spec.examples?.[0]?.input ?? null;
  const description = spec.description || spec.agentReadableSummary || "Axiom agentic tool";

  // Bazaar v2 spec (specs/extensions/bazaar.md):
  //   - info.input MUST contain { type, method, bodyType, body } for POST/PUT/PATCH.
  //   - `body` is the example body (object|string), not a schema.
  //   - `bodyType` is one of "json" | "form-data" | "text".
  //   - `schema` is a JSON Schema that validates the **info** object — NOT the
  //     bazaar extension block itself. Getting this wrong is what caused
  //     Agentic Market's "SDK Parse Error: v2 discovery extension validation
  //     failed: [(root): info is required]" — the validator ran our schema
  //     against our info object, and our schema (incorrectly) described the
  //     surrounding bazaar block whose root requires info, so info-validated-
  //     against-that-schema failed because info has no `info` field at its root.
  return {
    discoverable: true,
    info: {
      description,
      input: {
        type: "http",
        method: "POST",
        bodyType: "json",
        body: exampleInput ?? {},
        // Axiom additive field: the JSON Schema validating `body`. Surfacing
        // it here lets Bazaar / Seller Tools / agent clients construct valid
        // requests without trial-and-error. Read-only copy of spec.inputSchema;
        // route.mjs continues to be the only writer of validation behavior.
        inputSchema,
      },
      output: {
        type: "json",
        example: exampleOutput,
      },
    },
    // Schema describes info, per specs/extensions/bazaar.md POST example.
    // No $id — the self-hosted schema at BAZAAR_EXTENSION_SCHEMA_URL describes
    // the surrounding bazaar block, not the info object this schema validates.
    schema: {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      required: ["input"],
      properties: {
        description: { type: "string" },
        input: {
          type: "object",
          required: ["type", "method", "bodyType", "body"],
          properties: {
            type:        { type: "string", const: "http" },
            method:      { type: "string", enum: ["POST", "PUT", "PATCH"] },
            bodyType:    { type: "string", enum: ["json", "form-data", "text"] },
            body:        { type: "object" },
            queryParams: { type: "object" },
            headers:     { type: "object", additionalProperties: { type: "string" } },
            inputSchema: { type: "object" },
          },
          additionalProperties: false,
        },
        output: {
          type: "object",
          required: ["type"],
          properties: {
            type:    { type: "string" },
            example: {},
          },
        },
      },
    },
    // NOTE: routeTemplate intentionally OMITTED. The v2 bazaar spec defines
    // routeTemplate as the catalog key for parameterized routes (e.g.
    // /users/:userId where :userId is a *data value*, not a *different tool*).
    // Each of our 4 paid tool slugs is a DIFFERENT TOOL with different
    // input/output schemas — using routeTemplate would collapse them all into
    // ONE catalog entry. Per spec: "absent routeTemplate → use the concrete
    // URL path". That's what we want — 1 entry per slug.
    // Removed 2026-05-31 as part of PRODUCTION_INDEXING_GAP.md fix; killswitch
    // (no routeTemplate) indexed cleanly while production (with routeTemplate)
    // stayed in "processing" for 3+ hours.
    //
    // routePath + manifest are also dropped — Axiom-specific extras with no
    // v2 spec grounding. The resource URL itself is already canonical.
  };
}

/**
 * Build a v2 PaymentRequirements object — element of accepts[].
 *
 * Pure v2 shape (spec §5.1.2). All v1 alias fields (`maxAmountRequired`,
 * accept-level `resource`/`description`/`mimeType`) were dropped in the
 * 2026-05-30 cutover. Legacy `x402-fetch@1.x` callers can no longer pay this
 * envelope, but that package is officially deprecated; modern `@x402/fetch@2.x`
 * reads this shape natively.
 *
 * @param {object} req Vercel/Node request (unused; kept for API stability)
 * @param {object} opts
 * @param {string} [opts.priceUsd]          dollar amount (e.g. "0.10")
 * @param {number} [opts.maxTimeoutSeconds] default 60
 */
export function buildPaymentRequirements(req, opts = {}) {
  const config = validatePaymentConfig();
  if (!config.ok) throw new Error(`invalid x402 payment configuration: ${config.reason}`);
  const atomic = dollarsToAtomicUSDC(opts.priceUsd ?? "0.01");
  const maxTimeoutSeconds = opts.maxTimeoutSeconds ?? 60;
  const extra = { name: "USD Coin", version: "2" };
  // x402 reserves these fields for non-default authorization flows. Never
  // advertise a flow unless the caller supplied the explicit protocol value.
  if (opts.assetTransferMethod !== undefined) extra.assetTransferMethod = opts.assetTransferMethod;
  if (opts.paymentFlow !== undefined) extra.paymentFlow = opts.paymentFlow;

  return {
    scheme: "exact",
    network: NETWORK,
    amount: atomic,
    asset: USDC_BASE_ADDR,
    payTo: PAY_TO,
    maxTimeoutSeconds,
    extra,
  };
}

/**
 * Build the full v2 PaymentRequired envelope. This is what ships to the
 * client as the 402 response body AND as the base64-encoded value of the
 * PAYMENT-REQUIRED response header.
 *
 * @param {object} req
 * @param {object} opts (same as buildPaymentRequirements + spec/publicBaseUrl)
 * @param {string} [opts.error] optional top-level error message (e.g. "payment_invalid")
 */
export function buildPaymentRequired(req, opts = {}) {
  const requirement = buildPaymentRequirements(req, opts);
  const resourceUrl = opts.resource ?? buildResourceUrl(req);
  const description = opts.description ?? opts.spec?.description ?? "Axiom agentic tool endpoint";
  const publicBaseUrl = opts.publicBaseUrl || process.env.PUBLIC_BASE_URL || "https://agentic.clawbots.org";

  // Per-tool service metadata that Bazaar surfaces in catalog/search UI.
  // Sanitization rules (bazaar.md §"Service Metadata on resource"):
  //   serviceName: ≤32 ASCII chars; tags: ≤5 entries, each ≤32 ASCII chars.
  const sanitizeTag = (t) => String(t).slice(0, 32).replace(/[^\x20-\x7E]/g, "");
  const serviceName = (opts.spec?.title || opts.spec?.slug || "Axiom Agentic Tool").slice(0, 32);
  const tags = Array.from(new Set([
    "x402-v2",
    "base",
    "agentic",
    "axiom",
    opts.spec?.category || "agent-tools",
  ].map(sanitizeTag).filter(Boolean))).slice(0, 5);

  const envelope = {
    // v2 cutover (2026-05-30): kill-switch test confirmed CDP settles
    // `network: "eip155:8453" + x402Version: 2 + scheme: "exact"` end-to-end
    // (Basescan tx 0x591ded91…, V2_KILL_SWITCH_TEST.md). Modern @x402/fetch@2.x
    // reads this shape natively. Agentic Market Seller Tools requires v2.
    x402Version: 2,
    error: opts.error ?? "PAYMENT-SIGNATURE header is required",
    resource: {
      url: resourceUrl,
      description,
      mimeType: "application/json",
      // serviceName + tags + iconUrl surface in CDP Bazaar catalog/search UI
      // per bazaar.md "Service Metadata on resource". Without iconUrl, our
      // entry on agentic.market shows no pfp (other merchants display the
      // icon at https://res.cloudinary.com/bdb-prod/image/upload/.../bazaar-icons/<hash>.jpg
      // — CDP proxies our URL through that CDN). Avatar lives on the
      // canonical clawbots.org host alongside the agent-card image.
      serviceName,
      tags,
      iconUrl: "https://www.clawbots.org/avatar.jpg",
    },
    accepts: [requirement],
    extensions: {},
  };

  if (opts.spec) {
    const bazaar = buildBazaarExtensionV2(opts.spec, publicBaseUrl.replace(/\/$/, ""));
    if (bazaar) envelope.extensions.bazaar = bazaar;
    // Top-level outputSchema dropped in v2: callers discover the output
    // schema via extensions.bazaar.info.output and the per-tool descriptor
    // surfaces (/api/agentic/manifest, /api/agentic/openapi.json).
  }

  return envelope;
}

async function callFacilitator(path, body) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), FACILITATOR_TIMEOUT_MS);
  try {
    const headers = await authHeaders("POST", path);
    const r = await fetch(`${FACILITATOR_URL}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* leave null */ }
    return {
      ok: r.ok,
      status: r.status,
      json,
      raw: text,
      extensionResponses: r.headers.get("extension-responses") || null,
    };
  } catch (e) {
    return { ok: false, status: 0, json: null, raw: null, error: e.message };
  } finally {
    clearTimeout(t);
  }
}

// CDP /platform/v2/x402 expects paymentPayload as a decoded object, not the
// base64 string that arrives in the X-PAYMENT header. (Other facilitators
// like x402.org/facilitator accept the base64 directly.) Decode defensively.
function decodePaymentPayload(payload) {
  if (!payload) return null;
  if (typeof payload === "object") return payload;
  try {
    return JSON.parse(Buffer.from(payload, "base64").toString("utf-8"));
  } catch {
    return null;
  }
}

// v2 facilitator client. @x402/core's HTTPFacilitatorClient wraps the
// canonical v2 request shape (`{x402Version, paymentPayload, paymentRequirements}`),
// auth header injection, EXTENSION-RESPONSES logging, and schema validation.
// @coinbase/x402 supplies the CDP JWT auth helper (createFacilitatorConfig).
let _facilitatorClient = null;
async function getFacilitator() {
  if (_facilitatorClient) return _facilitatorClient;
  const [{ createFacilitatorConfig }, { HTTPFacilitatorClient }] = await Promise.all([
    import("@coinbase/x402"),
    import("@x402/core/http"),
  ]);
  // normalizeCdpSecret pre-decodes the env-stored base64 PEM (for ECDSA keys);
  // Ed25519 single-line base64 passes through unchanged (see normalizeCdpSecret).
  const secret = normalizeCdpSecret(CDP_KEY_SECRET);
  if (process.env.CDP_API_KEY_SECRET) process.env.CDP_API_KEY_SECRET = secret;
  const config = isCdpFacilitator() && CDP_KEY_ID && secret
    ? createFacilitatorConfig(CDP_KEY_ID, secret)
    : { url: FACILITATOR_URL };
  _facilitatorClient = new HTTPFacilitatorClient(config);
  return _facilitatorClient;
}

/**
 * Verify a payment authorization with the facilitator. Does NOT move funds.
 * @returns {Promise<{ isValid: boolean, payer?: string, reason?: string, extensionResponses?: string|null }>}
 */
export async function verifyPayment(paymentRequirements, paymentPayloadB64) {
  const requirements = validatePaymentRequirements(paymentRequirements);
  if (!requirements.ok) return { isValid: false, reason: requirements.reason };
  const paymentPayload = decodePaymentPayload(paymentPayloadB64);
  if (!paymentPayload) {
    return { isValid: false, reason: "could not decode paymentPayload (bad X-PAYMENT)" };
  }
  try {
    const facilitator = await getFacilitator();
    const { maxAmountRequired, ...cleanReqs } = paymentRequirements;
    const r = await facilitator.verify(paymentPayload, cleanReqs);
    return {
      isValid: r.isValid === true,
      payer: r.payer || null,
      reason: r.invalidReason || null,
      extensionResponses: null,
    };
  } catch (err) {
    return { isValid: false, reason: err.message || "verify error" };
  }
}

/**
 * Settle a verified payment onchain.
 * @returns {Promise<{ success: boolean, transaction?: string, payer?: string, network?: string, reason?: string, extensionResponses?: string|null }>}
 */
export async function settlePayment(paymentRequirements, paymentPayloadB64) {
  const requirements = validatePaymentRequirements(paymentRequirements);
  if (!requirements.ok) return { success: false, reason: requirements.reason };
  const paymentPayload = decodePaymentPayload(paymentPayloadB64);
  if (!paymentPayload) {
    return { success: false, reason: "could not decode paymentPayload" };
  }
  try {
    const facilitator = await getFacilitator();
    const { maxAmountRequired: _m, ...cleanReqs } = paymentRequirements;
    const r = await facilitator.settle(paymentPayload, cleanReqs);
    return normalizeSettlementResult(r);
  } catch (err) {
    return { success: false, reason: err.message || "settle error" };
  }
}

/**
 * Preserve non-terminal settlement state for callers that need reconciliation.
 * Facilitators may return the pending sentinel either as errorReason or status.
 */
export function normalizeSettlementResult(result = {}) {
  const reason = result.errorReason || result.reason || null;
  const transaction = result.transaction || result.txHash || null;
  const network = result.network || NETWORK;
  const pendingSignal = result.pending === true
    || result.status === "settlement_pending"
    || reason === "settlement_pending";
  const hasCaip2Network = typeof network === "string"
    && /^[a-z0-9-]{3,8}:[a-zA-Z0-9-]{1,32}$/.test(network);
  const pending = pendingSignal
    && typeof transaction === "string"
    && transaction.length > 0
    && hasCaip2Network;
  const paymentFlow = pending
    ? "settlement_pending"
    : result.success === true
      ? "settled"
      : reason || result.status || "failed";
  return {
    success: result.success === true,
    pending,
    paymentFlow,
    transaction,
    payer: result.payer || null,
    network,
    reason,
    extensionResponses: result.extensionResponses || null,
  };
}


/**
 * Base64-encoded JSON shipped in PAYMENT-RESPONSE header (v2 transport spec
 * section "Settlement Response Delivery") and the legacy X-PAYMENT-RESPONSE
 * (v1 header — kept as an alias by route.mjs for legacy x402-fetch@1.x clients
 * during the deprecation window).
 */
export function encodeSettleResponse(settle) {
  const obj = {
    success: !!settle.success,
    transaction: settle.transaction || null,
    network: settle.network || NETWORK,
    payer: settle.payer || null,
  };
  return Buffer.from(JSON.stringify(obj), "utf-8").toString("base64");
}

// v2 spec naming alias — same payload, clearer at call sites.
export const encodePaymentResponseHeader = encodeSettleResponse;

export default {
  USDC_BASE_ADDR,
  DEFAULT_NETWORK,
  DEFAULT_FACILITATOR_URL,
  DEFAULT_PAY_TO,
  SUPPORTED_PAYMENT_PAIRS,
  FACILITATOR_MODES,
  isSupportedFacilitatorMode,
  isSupportedPaymentPair,
  validatePaymentRequirements,
  isCdpFacilitator,
  validateFacilitatorConfig,
  validatePaymentPolicy,
  buildPaymentCapabilitySummary,
  dollarsToAtomicUSDC,
  buildPaymentRequirements,
  buildPaymentRequired,
  encodePaymentRequiredHeader,
  verifyPayment,
  settlePayment,
  encodeSettleResponse,
  encodePaymentResponseHeader,
};
