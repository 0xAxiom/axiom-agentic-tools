import assert from "node:assert/strict";
import {
  DEFAULT_FACILITATOR_URL,
  USDC_BASE_ADDR,
  settlePayment,
  validateFacilitatorConfig,
  validatePaymentRequirements,
  verifyPayment,
} from "../api/_lib/x402.mjs";
import { checkAccess } from "../api/_lib/gate.mjs";

const payTo = "0xef2cc7d15d3421629f93ffa39727f14179f31c75";
const validRequirements = {
  scheme: "exact",
  network: "base",
  amount: "10000",
  asset: USDC_BASE_ADDR,
  payTo,
};

assert.equal(
  validateFacilitatorConfig({ facilitatorUrl: DEFAULT_FACILITATOR_URL, nodeEnv: "production" }).ok,
  true,
);
const publicFacilitator = validateFacilitatorConfig({
  facilitatorUrl: "https://x402.org/facilitator",
  nodeEnv: "production",
});
assert.equal(publicFacilitator.ok, false);
assert.equal(publicFacilitator.reason, "production_public_facilitator");

assert.equal(validatePaymentRequirements(validRequirements).ok, true);
assert.equal(
  validatePaymentRequirements({ ...validRequirements, scheme: "upto" }).reason,
  "unsupported_payment_pair",
);
assert.equal(
  validatePaymentRequirements({ ...validRequirements, payTo: "0xdeadbeef" }).reason,
  "invalid_payTo",
);
assert.equal(
  validatePaymentRequirements({ ...validRequirements, asset: "0x0000000000000000000000000000000000000001" }).reason,
  "unsupported_asset",
);

const policyRejected = await checkAccess(
  { headers: {}, url: "/api/agentic/tools/policy-test" },
  {
    priceUsd: "0.01",
    paymentPolicy: {
      facilitatorUrl: "https://x402.org/facilitator",
      network: "eip155:8453",
      nodeEnv: "production",
    },
  },
).then(() => null, error => error);
assert(policyRejected instanceof Error);
assert.match(policyRejected.message, /x402 payment policy invalid: production_public_facilitator/);

// A supported Base exact requirement reaches both operation guards; malformed
// payloads are rejected before any facilitator/network work is attempted.
const verifyRejected = await verifyPayment(validRequirements, "not-base64");
assert.equal(verifyRejected.isValid, false);
assert.equal(verifyRejected.reason, "could not decode paymentPayload (bad X-PAYMENT)");
const settleRejected = await settlePayment(validRequirements, "not-base64");
assert.equal(settleRejected.success, false);
assert.equal(settleRejected.reason, "could not decode paymentPayload");

console.log("x402 validation guards: pass");
import { handler as baseGasTracker } from "../tools/base-gas-tracker/handler.mjs";

async function checkBaseGasTrackerInputGuard() {
  await assert.rejects(
    () => baseGasTracker({ input: { blocks: "5" } }),
    error => error?.code === "bad_input" && /between 1 and 20/.test(error.message),
    "base-gas-tracker must reject string coercion instead of silently changing the request"
  );
  await assert.rejects(
    () => baseGasTracker({ input: { blocks: 21 } }),
    error => error?.code === "bad_input",
    "base-gas-tracker must reject blocks above its declared maximum"
  );
  process.stdout.write("✓ base-gas-tracker rejects non-integer/out-of-range blocks before RPC\n");
}

await checkBaseGasTrackerInputGuard();
