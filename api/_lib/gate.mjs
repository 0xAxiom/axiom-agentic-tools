/**
 * x402 v2 access gate.
 *
 * No SIWE. No NFT Tool Pass path. Two outcomes:
 *
 *   - No payment header                       → { allowed: false, envelope: <x402 v2 body> }
 *   - `payment-signature` or `x-payment` set  → verify → settle → { allowed: true, payment, settleResponseHeader }
 *
 * Accepts both header names during the v1→v2 transition:
 *   - `payment-signature` (v2 spec, modern @x402/fetch@2.x)
 *   - `x-payment`         (v1 spec, legacy x402-fetch@1.x — deprecated but
 *                          still in the wild; we accept until prod-side
 *                          telemetry shows zero v1 traffic for ≥7 days)
 *
 * Verify-fail and settle-fail log structured warnings and return
 * { allowed: false, envelope } so x402 SDKs can re-negotiate.
 *
 * payTo/asset/network are server-controlled; caller-supplied overrides are stripped.
 */

import {
  buildPaymentRequirements,
  buildPaymentRequired,
  validatePaymentPolicy,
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
 *   errorCode?: 'payment_invalid' | 'payment_failed' | 'payment_pending'
 * }>}
 */
export function shouldReleaseHandlerOutput(settle) {
  return settle?.success === true && settle?.pending !== true;
}

export async function checkAccess(req, opts = {}) {
  const safeOpts = {
    priceUsd: opts.priceUsd,
    resource: opts.resource,
    description: opts.description,
    maxTimeoutSeconds: opts.maxTimeoutSeconds,
    spec: opts.spec,
    paymentPolicy: opts.paymentPolicy,
  };

  const paymentPolicy = validatePaymentPolicy(safeOpts.paymentPolicy || {});
  if (!paymentPolicy.ok) {
    warn({ at: "gate.policy", reason: paymentPolicy.reason, scheme: paymentPolicy.scheme, network: paymentPolicy.network });
    throw new Error(`x402 payment policy invalid: ${paymentPolicy.reason}`);
  }

  const requirements = buildPaymentRequirements(req, safeOpts);
  // v2 header takes precedence; fall back to v1 for legacy clients.
  const paymentHeader =
    req.headers["payment-signature"] ||
    req.headers["PAYMENT-SIGNATURE"] ||
    req.headers["x-payment"] ||
    req.headers["X-PAYMENT"];

  if (!paymentHeader) {
    return {
      allowed: false,
      envelope: buildPaymentRequired(req, safeOpts),
    };
  }

  let verify;
  try {
    verify = await verifyPayment(requirements, paymentHeader);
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
    settle = await settlePayment(requirements, paymentHeader);
  } catch (err) {
    warn({ at: "gate.settle", err: err.message });
    return {
      allowed: false,
      envelope: buildPaymentRequired(req, { ...safeOpts, error: "payment_failed" }),
      errorCode: "payment_failed",
    };
  }

  if (!shouldReleaseHandlerOutput(settle)) {
    warn({ at: "gate.settle", reason: settle.reason, extensionResponses: settle.extensionResponses });
    return {
      allowed: false,
      envelope: buildPaymentRequired(req, { ...safeOpts, error: settle.reason || "payment_failed" }),
      errorCode: settle.pending ? "payment_pending" : "payment_failed",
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
