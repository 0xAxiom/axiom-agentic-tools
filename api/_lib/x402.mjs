/**
 * x402 v1 helpers + bazaar v2 extension wiring.
 *
 * - dollarsToAtomicUSDC: "$0.10" → "100000" (6 decimals, string)
 * - buildPaymentRequirements: returns the v1 paymentRequirements object the
 *   client must have used to build its signed authorization. Includes the
 *   bazaar v2 extension so CDP indexes us into agentic.market / x402 Bazaar.
 * - verifyPayment + settlePayment: thin facilitator client. Defaults to the
 *   CDP facilitator at api.cdp.coinbase.com — the indexer source for Bazaar.
 *
 * Zero deps beyond globalThis.fetch.
 *
 * Spec: https://github.com/coinbase/x402/blob/main/specs/x402-specification-v1.md
 * Bazaar ext: https://github.com/coinbase/x402/blob/main/specs/extensions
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

function buildBazaarExtension(spec, publicBaseUrl) {
  const slug = spec?.slug;
  const tools = slug && publicBaseUrl
    ? `${publicBaseUrl}/.well-known/agentic/tools/${slug}.json`
    : null;
  return {
    bazaar: {
      discoverable: true,
      info: {
        description: spec?.description || spec?.agentReadableSummary || "Axiom agentic tool endpoint",
        input: tools
          ? { $ref: `${tools}#/inputSchema` }
          : (spec?.inputSchema || { type: "object" }),
        output: {
          example: spec?.examples?.[0]?.output || null,
        },
      },
      schema: BAZAAR_EXTENSION_SCHEMA_URL,
      routeTemplate: "/api/agentic/tools/:slug",
    },
  };
}

/**
 * Build the v1 paymentRequirements object.
 *
 * @param {object} req Vercel/Node request
 * @param {object} opts
 * @param {string} [opts.priceUsd]       dollar amount (e.g. "0.10")
 * @param {string} [opts.description]
 * @param {string} [opts.resource]       override full resource URL
 * @param {number} [opts.maxTimeoutSeconds] default 120
 * @param {object} [opts.spec]           full AgenticToolDescriptor — populates bazaar ext
 * @param {string} [opts.publicBaseUrl]  used for $ref in bazaar ext
 */
export function buildPaymentRequirements(req, opts = {}) {
  const resource = opts.resource ?? buildResourceUrl(req);
  const atomic = dollarsToAtomicUSDC(opts.priceUsd ?? "0.01");
  const maxTimeoutSeconds = opts.maxTimeoutSeconds ?? 120;
  const description = opts.description ?? opts.spec?.description ?? "Axiom agentic tool endpoint";
  const publicBaseUrl = opts.publicBaseUrl || process.env.PUBLIC_BASE_URL || null;

  const requirement = {
    scheme: "exact",
    network: NETWORK,
    maxAmountRequired: atomic,
    asset: USDC_BASE_ADDR,
    payTo: PAY_TO,
    resource,
    description,
    mimeType: "application/json",
    maxTimeoutSeconds,
    extra: { name: "USD Coin", version: "2" },
  };

  if (opts.spec) {
    if (publicBaseUrl) {
      requirement.outputSchema = {
        $ref: `${publicBaseUrl}/.well-known/agentic/tools/${opts.spec.slug}.json#/outputSchema`,
      };
    } else if (opts.spec.outputSchema) {
      requirement.outputSchema = opts.spec.outputSchema;
    }
    requirement.extensions = buildBazaarExtension(opts.spec, publicBaseUrl);
  }

  return requirement;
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
  verifyPayment,
  settlePayment,
  encodeSettleResponse,
};
