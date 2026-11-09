import assert from "node:assert/strict";
import handler from "../tools/x402-envelope-auditor/handler.mjs";

const requirement = {
  scheme: "exact",
  network: "eip155:8453",
  asset: "0x833589fcD6eDb6E08f4c7C32D4f71b54bdA02913",
  payTo: "0xef2cc7d15d3421629f93ffa39727f14179f31c75",
  maxAmountRequired: "10000",
};

const result = await handler({
  input: {
    envelope: { accepts: Array.from({ length: 33 }, () => requirement) },
    maxUsdc: 0.05,
  },
});

assert.equal(result.decision, "deny");
assert.equal(result.requirementCount, 32);
assert.equal(result.evidence.truncatedRequirements, true);
assert.equal(result.evidence.maxRequirements, 32);
assert.match(result.warnings.join(" | "), /maximum of 32/);
console.log("x402 envelope requirement cap: pass");