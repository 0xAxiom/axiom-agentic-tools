import assert from "node:assert/strict";
import { handler } from "../tools/x402-envelope-auditor/handler.mjs";

const envelope = { accepts: [{
  scheme: "exact",
  network: "eip155:8453",
  asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  payTo: "0xef2cc7d15d3421629f93ffa39727f14179f31c75",
  maxAmountRequired: "10000",
  resource: "https://agentic.clawbots.org/api/agentic/tools/x402-envelope-auditor",
  method: "POST",
}] };

const encode = (value) => Buffer.from(JSON.stringify(value), "utf8").toString("base64");

const settled = await handler({ input: { envelope, maxUsdc: 0.05, headers: {
  "payment-response": encode({ status: "settled", transaction: "0xsettled", network: "eip155:8453" }),
} } });
assert.equal(settled.evidence.settlement.paymentFlow, "settled");
assert.equal(settled.evidence.settlement.transaction, "0xsettled");

const pending = await handler({ input: { envelope, maxUsdc: 0.05, headers: {
  "payment-response": encode({ status: "settlement_pending", transaction: "0xpending", network: "eip155:8453" }),
} } });
assert.equal(pending.evidence.settlement.paymentFlow, "settlement_pending");

const pendingBaseAlias = await handler({ input: { envelope, maxUsdc: 0.05, headers: {
  "payment-response": encode({ status: "settlement_pending", transaction: "0xpending-base", network: "base" }),
} } });
assert.equal(pendingBaseAlias.evidence.settlement.paymentFlow, "settlement_pending");
assert.equal(pendingBaseAlias.evidence.settlement.network, "eip155:8453");

const invalidPending = await handler({ input: { envelope, maxUsdc: 0.05, headers: {
  "payment-response": encode({ status: "settlement_pending", transaction: "0xpending-invalid", network: "ethereum" }),
} } });
assert.equal(invalidPending.evidence.settlement.paymentFlow, "failed");

const malformed = await handler({ input: { envelope, maxUsdc: 0.05, headers: { "payment-response": "not-json" } } });
assert.equal(malformed.evidence.settlement.paymentFlow, "unknown");
assert.equal(malformed.evidence.settlement.parseable, false);

console.log("x402 envelope auditor payment-flow settlement evidence: pass");
