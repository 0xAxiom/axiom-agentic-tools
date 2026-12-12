import assert from "node:assert/strict";
import {
  buildPaymentRequirements,
  normalizeSettlementResult,
} from "../api/_lib/x402.mjs";

const defaultRequirements = buildPaymentRequirements({}, { priceUsd: "0.10" });
assert.deepEqual(defaultRequirements.extra, { name: "USD Coin", version: "2" });

const escrowRequirements = buildPaymentRequirements({}, {
  priceUsd: "0.10",
  assetTransferMethod: "permit2",
  paymentFlow: "escrow",
});
assert.equal(escrowRequirements.extra.assetTransferMethod, "permit2");
assert.equal(escrowRequirements.extra.paymentFlow, "escrow");

const pending = normalizeSettlementResult({
  success: false,
  errorReason: "settlement_pending",
  txHash: "0xpending",
  network: "eip155:8453",
});
assert.equal(pending.pending, true);
assert.equal(pending.paymentFlow, "settlement_pending");
assert.equal(pending.transaction, "0xpending");
assert.equal(pending.network, "eip155:8453");

const pendingWithoutTransaction = normalizeSettlementResult({
  success: false,
  errorReason: "settlement_pending",
  network: "eip155:8453",
});
assert.equal(pendingWithoutTransaction.pending, false);
assert.equal(pendingWithoutTransaction.paymentFlow, "settlement_pending");

const settled = normalizeSettlementResult({
  success: true,
  status: "settled",
  transaction: "0xsettled",
  network: "eip155:8453",
});
assert.equal(settled.paymentFlow, "settled");

const pendingWithoutCaip2Network = normalizeSettlementResult({
  success: false,
  errorReason: "settlement_pending",
  txHash: "0xpending",
  network: "base",
});
assert.equal(pendingWithoutCaip2Network.pending, false);

const rejected = normalizeSettlementResult({ success: false, errorReason: "invalid_payment" });
assert.equal(rejected.pending, false);
assert.equal(rejected.paymentFlow, "invalid_payment");
assert.equal(rejected.transaction, null);

console.log("x402 payment-flow + settlement-pending regression: pass");