import assert from "node:assert/strict";
import { handler } from "../tools/x402-envelope-auditor/handler.mjs";

const base = {
  scheme: "exact",
  network: "eip155:8453",
  asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  payTo: "0xef2cc7d15d3421629f93ffa39727f14179f31c75",
  maxAmountRequired: "10000",
  resource: "https://agentic.clawbots.org/api/agentic/tools/x402-envelope-auditor",
};

const expired = await handler({ input: { envelope: { accepts: [{ ...base, expiresAt: "2020-01-01T00:00:00Z" }] } } });
assert.equal(expired.decision, "deny");
assert.equal(expired.timing.expiredCount, 1);
assert.match(expired.warnings.join(" | "), /expired/);

const future = await handler({ input: { envelope: { accepts: [{ ...base, validAfter: "2999-01-01T00:00:00Z" }] } } });
assert.equal(future.decision, "deny");
assert.equal(future.timing.notYetValidCount, 1);
assert.match(future.warnings.join(" | "), /not valid yet/);

const mismatchedAliases = await handler({ input: { envelope: { accepts: [{ ...base, amount: "20000" }] } } });
assert.equal(mismatchedAliases.decision, "review");
assert.equal(mismatchedAliases.requirements[0].amountAliasMismatch, true);
assert.match(mismatchedAliases.warnings.join(" | "), /amount and maxAmountRequired/);

const headerOnly = await handler({ input: {
  headers: {
    "payment-required": Buffer.from(JSON.stringify({
      x402Version: 2,
      accepts: [base],
    }), "utf8").toString("base64"),
  },
  maxUsdc: 0.05,
} });
assert.equal(headerOnly.decision, "allow");
assert.equal(headerOnly.requirementCount, 1);
assert.deepEqual(headerOnly.evidence.sources, ["headers.payment-required", "headers.payment-required.accepts"]);
assert.equal(headerOnly.challengeConsistency.consistent, true);

const reorderedMirror = await handler({ input: {
  envelope: { accepts: [{ network: base.network, scheme: base.scheme, asset: base.asset, payTo: base.payTo, maxAmountRequired: base.maxAmountRequired, resource: base.resource }] },
  headers: {
    "payment-required": Buffer.from(JSON.stringify({ accepts: [{ ...base }] }), "utf8").toString("base64"),
  },
  maxUsdc: 0.05,
} });
assert.equal(reorderedMirror.decision, "allow");
assert.equal(reorderedMirror.challengeConsistency.consistent, true);

const rawHeader = await handler({ input: {
  headers: { "payment-required": JSON.stringify({ x402Version: 2, accepts: [base] }) },
  maxUsdc: 0.05,
} });
assert.equal(rawHeader.decision, "review");
assert.deepEqual(rawHeader.challengeConsistency.rawJsonHeaderNames, ["payment-required"]);
assert.match(rawHeader.warnings.join(" | "), /raw JSON/);

const mirrorDrift = await handler({ input: {
  headers: {
    "payment-required": Buffer.from(JSON.stringify({ x402Version: 2, accepts: [base] }), "utf8").toString("base64"),
    "x-payment-required": Buffer.from(JSON.stringify({ x402Version: 2, accepts: [{ ...base, maxAmountRequired: "20000" }] }), "utf8").toString("base64"),
  },
} });
assert.equal(mirrorDrift.decision, "review");
assert.equal(mirrorDrift.challengeConsistency.consistent, false);
assert.match(mirrorDrift.warnings.join(" | "), /mirrors disagree/);

const malformedHeader = await handler({ input: {
  headers: { "payment-required": "not-valid-base64-json" },
} });
assert.equal(malformedHeader.decision, "deny");
assert.deepEqual(malformedHeader.challengeConsistency.unparsedHeaderNames, ["payment-required"]);
assert.match(malformedHeader.warnings.join(" | "), /neither JSON nor valid base64 JSON/);

console.log("x402-envelope-auditor header-only regression: pass");
