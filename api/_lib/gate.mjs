/**
 * x402-only access gate.
 *
 * No SIWE. No NFT Tool Pass path. Two outcomes:
 *
 *   - No `x-payment` header  → return { allowed: false, envelope: <x402 v1 body> }
 *   - `x-payment` present    → verify → settle → return { allowed: true, payment, settleResponseHeader }
 *
 * Verify-fail and settle-fail log structured warnings and return
 * { allowed: false, envelope } so x402 SDKs can re-negotiate.
 *
 * payTo/asset/network are server-controlled; caller-supplied overrides are stripped.
 */

import {
  buildPaymentRequirements,
  buildPaymentRequired,
  verifyPayment,
  settlePayment,
  encodeSettleResponse,
} from "./x402.mjs";
import { warn } from "./log.mjs";

/**
 * @param {object} req
 * @param {object} opts
 * @param {string} [opts.priceUsd]
 * @param {string} [opts.resource]
 * @param {string} [opts.description]
 * @param {number} [opts.maxTimeoutSeconds]
 * @param {object} [opts.spec]   AgenticToolDescriptor (populates the bazaar extension)
 * @returns {Promise<{
 *   allowed: boolean,
 *   payment?: { type: 'x402', wallet?: string, transaction?: string, verified?: boolean },
 *   envelope?: object,
 *   settleResponseHeader?: string,
 *   errorCode?: 'payment_invalid' | 'payment_failed'
 * }>}
 */
export async function checkAccess(req, opts = {}) {
  const safeOpts = {
    priceUsd: opts.priceUsd,
    resource: opts.resource,
    description: opts.description,
    maxTimeoutSeconds: opts.maxTimeoutSeconds,
    spec: opts.spec,
  };

  const requirements = buildPaymentRequirements(req, safeOpts);
  const xPayment = req.headers["x-payment"] || req.headers["X-PAYMENT"];

  if (!xPayment) {
    return {
      allowed: false,
      envelope: buildPaymentRequired(req, safeOpts),
    };
  }

  let verify;
  try {
    verify = await verifyPayment(requirements, xPayment);
  } catch (err) {
    warn({ at: "gate.verify", err: err.message });
    return {
      allowed: false,
      envelope: buildPaymentRequired(req, { ...safeOpts, error: "payment_invalid" }),
      errorCode: "payment_invalid",
    };
  }

  if (!verify.isValid) {
    warn({ at: "gate.verify", reason: verify.reason, extensionResponses: verify.extensionResponses });
    return {
      allowed: false,
      envelope: buildPaymentRequired(req, { ...safeOpts, error: verify.reason || "payment_invalid" }),
      errorCode: "payment_invalid",
    };
  }

  let settle;
  try {
    settle = await settlePayment(requirements, xPayment);
  } catch (err) {
    warn({ at: "gate.settle", err: err.message });
    return {
      allowed: false,
      envelope: buildPaymentRequired(req, { ...safeOpts, error: "payment_failed" }),
      errorCode: "payment_failed",
    };
  }

  if (!settle.success) {
    warn({ at: "gate.settle", reason: settle.reason, extensionResponses: settle.extensionResponses });
    return {
      allowed: false,
      envelope: buildPaymentRequired(req, { ...safeOpts, error: settle.reason || "payment_failed" }),
      errorCode: "payment_failed",
    };
  }

  return {
    allowed: true,
    payment: {
      type: "x402",
      wallet: settle.payer || verify.payer || null,
      transaction: settle.transaction || null,
      verified: true,
    },
    settleResponseHeader: encodeSettleResponse(settle),
  };
}

export default { checkAccess };
