import assert from "node:assert/strict";
import handler from "../tools/x402-envelope-auditor/handler.mjs";

const base = {
  network: "eip155:8453",
  asset: "0x833589fcD6eDb6E08f4c7C32D4f71b54bdA02913",
  payTo: "0xef2cc7d15d3421629f93ffa39727f14179f31c75",
  maxAmountRequired: "10000",
};

const exact = await handler({
  input: { envelope: { accepts: [{ ...base, scheme: "exact" }] }, maxUsdc: 0.05 },
});
assert.equal(exact.decision, "allow");
assert.equal(exact.cheapestCompatible.scheme, "exact");
assert.equal(exact.evidence.expectedScheme, "exact");

const unsupported = await handler({
  input: { envelope: { accepts: [{ ...base, scheme: "upto" }] }, maxUsdc: 0.05 },
});
assert.equal(unsupported.decision, "deny");
assert.equal(unsupported.baseCompatible, false);
assert.match(unsupported.warnings.join(" | "), /payment scheme/);

const missing = await handler({
  input: { envelope: { accepts: [base] }, maxUsdc: 0.05 },
});
assert.equal(missing.decision, "deny");
assert.match(missing.warnings.join(" | "), /payment scheme/);

console.log("x402 envelope exact-scheme compatibility guard: pass");
