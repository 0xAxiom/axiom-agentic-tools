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
 * Spec: https://github.com/coinbase/x402/blob/main/specs/x402-specification-v2.md
 * Bazaar ext: https://github.com/coinbase/x402/blob/main/specs/extensions/bazaar.md
 */

export const USDC_BASE_ADDR = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const DEFAULT_NETWORK = "base";
export const DEFAULT_FACILITATOR_URL = "https://api.cdp.coinbase.com/platform/v2/x402";
export const DEFAULT_PAY_TO = "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5";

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
const NETWORK         = process.env.X402_NETWORK || DEFAULT_NETWORK;
const FACILITATOR_TIMEOUT_MS = 15_000;

// Self-hosted so the discovery surface does not depend on an external URL
// that can move. Public spec: github.com/coinbase/x402/tree/main/specs.
const BAZAAR_EXTENSION_SCHEMA_URL = (
  (process.env.PUBLIC_BASE_URL || "https://agentic.clawbots.org").replace(/\/$/, "")
  + "/.well-known/schemas/x402-extension-bazaar-v2.json"
);

function authHeaders() {
  const h = { "content-type": "application/json", "accept": "application/json" };
  if (CDP_KEY_ID && CDP_KEY_SECRET) {
    h["x-cdp-key-id"]     = CDP_KEY_ID;
    h["x-cdp-key-secret"] = CDP_KEY_SECRET;
  }
  return h;
}

export function isCdpFacilitator() {
  return /^https:\/\/api\.cdp\.coinbase\.com/.test(FACILITATOR_URL);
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
  return `${proto}://${host}${req.url}`;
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
  const inputSchema = spec.inputSchema || { type: "object" };
  const outputSchema = spec.outputSchema || { type: "object" };
  const exampleOutput = spec.examples?.[0]?.output ?? null;
  const exampleInput = spec.examples?.[0]?.input ?? null;
  const description = spec.description || spec.agentReadableSummary || "Axiom agentic tool";

  return {
    discoverable: true,
    info: {
      description,
      input: {
        type: "http",
        method: "POST",
        contentType: "application/json",
        bodySchema: inputSchema,
        example: exampleInput,
      },
      output: {
        type: "json",
        schema: outputSchema,
        example: exampleOutput,
      },
    },
    schema: {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      $id: BAZAAR_EXTENSION_SCHEMA_URL,
      type: "object",
      required: ["info"],
      properties: {
        discoverable: { type: "boolean" },
        info: {
          type: "object",
          required: ["input"],
          properties: {
            description: { type: "string" },
            input: { type: "object", required: ["type"] },
            output: { type: "object" },
          },
        },
        routeTemplate: { type: "string" },
      },
    },
    routeTemplate: "/api/agentic/tools/:slug",
    routePath: slug && publicBaseUrl
      ? `${publicBaseUrl}/api/agentic/tools/${slug}`
      : null,
    manifest: publicBaseUrl
      ? `${publicBaseUrl}/api/agentic/manifest`
      : null,
  };
}

/**
 * Build one v2 PaymentRequirements object — element of accepts[]. v2 field
 * names: `amount` replaces v1 `maxAmountRequired`; `resource` / `description`
 * / `mimeType` / `outputSchema` / `extensions` move to the top-level envelope.
 *
 * @param {object} req Vercel/Node request
 * @param {object} opts
 * @param {string} [opts.priceUsd]       dollar amount (e.g. "0.10")
 * @param {number} [opts.maxTimeoutSeconds] default 60
 */
export function buildPaymentRequirements(req, opts = {}) {
  const atomic = dollarsToAtomicUSDC(opts.priceUsd ?? "0.01");
  const maxTimeoutSeconds = opts.maxTimeoutSeconds ?? 60;

  return {
    scheme: "exact",
    network: NETWORK,
    amount: atomic,
    asset: USDC_BASE_ADDR,
    payTo: PAY_TO,
    maxTimeoutSeconds,
    extra: { name: "USD Coin", version: "2" },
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

  const envelope = {
    x402Version: 2,
    error: opts.error ?? "PAYMENT-SIGNATURE header is required",
    resource: {
      url: resourceUrl,
      description,
      mimeType: "application/json",
    },
    accepts: [requirement],
    extensions: {},
  };

  if (opts.spec) {
    const bazaar = buildBazaarExtensionV2(opts.spec, publicBaseUrl.replace(/\/$/, ""));
    if (bazaar) envelope.extensions.bazaar = bazaar;
    if (opts.spec.outputSchema) {
      envelope.outputSchema = opts.spec.outputSchema;
    }
  }

  return envelope;
}

async function callFacilitator(path, body) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), FACILITATOR_TIMEOUT_MS);
  try {
    const r = await fetch(`${FACILITATOR_URL}${path}`, {
      method: "POST",
      headers: authHeaders(),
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

/**
 * Verify a payment authorization with the facilitator. Does NOT move funds.
 * @returns {Promise<{ isValid: boolean, payer?: string, reason?: string, extensionResponses?: string|null }>}
 */
export async function verifyPayment(paymentRequirements, paymentPayloadB64) {
  const r = await callFacilitator("/verify", {
    paymentRequirements,
    paymentPayload: paymentPayloadB64,
  });
  if (!r.ok) {
    return {
      isValid: false,
      reason: r.error || `facilitator /verify ${r.status}`,
      extensionResponses: r.extensionResponses,
    };
  }
  const j = r.json || {};
  return {
    isValid: j.isValid === true,
    payer: j.payer || j.payerAddress || null,
    reason: j.invalidReason || j.error || null,
    extensionResponses: r.extensionResponses,
  };
}

/**
 * Settle a verified payment onchain.
 * @returns {Promise<{ success: boolean, transaction?: string, payer?: string, network?: string, reason?: string, extensionResponses?: string|null }>}
 */
export async function settlePayment(paymentRequirements, paymentPayloadB64) {
  const r = await callFacilitator("/settle", {
    paymentRequirements,
    paymentPayload: paymentPayloadB64,
  });
  if (!r.ok) {
    return {
      success: false,
      reason: r.error || `facilitator /settle ${r.status}`,
      extensionResponses: r.extensionResponses,
    };
  }
  const j = r.json || {};
  return {
    success: j.success === true,
    transaction: j.transaction || j.txHash || null,
    payer: j.payer || j.payerAddress || null,
    network: j.network || NETWORK,
    reason: j.errorReason || j.error || null,
    extensionResponses: r.extensionResponses,
  };
}

/**
 * Base64-encoded JSON shipped in X-PAYMENT-RESPONSE header.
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

export default {
  USDC_BASE_ADDR,
  DEFAULT_NETWORK,
  DEFAULT_FACILITATOR_URL,
  DEFAULT_PAY_TO,
  isCdpFacilitator,
  dollarsToAtomicUSDC,
  buildPaymentRequirements,
  buildPaymentRequired,
  encodePaymentRequiredHeader,
  verifyPayment,
  settlePayment,
  encodeSettleResponse,
};
