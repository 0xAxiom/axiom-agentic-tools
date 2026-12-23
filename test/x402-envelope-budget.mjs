import assert from "node:assert/strict";
import { handler } from "../tools/x402-envelope-auditor/handler.mjs";

const envelope = {
  accepts: [{
    scheme: "exact",
    network: "eip155:8453",
    asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    payTo: "0xef2cc7d15d3421629f93ffa39727f14179f31c75",
    maxAmountRequired: "10000",
    resource: "https://agentic.clawbots.org/api/agentic/tools/x402-envelope-auditor",
  }],
};

const missingCeiling = await handler({ input: { envelope } });
assert.equal(missingCeiling.decision, "review");
assert.equal(missingCeiling.withinBudget, null);
assert.equal(missingCeiling.evidence.mayInvokeSigner, false);
assert.match(missingCeiling.warnings.join(" | "), /explicit finite maxUsdc/);

const bounded = await handler({ input: { envelope, maxUsdc: 0.02 } });
assert.equal(bounded.decision, "allow");
assert.equal(bounded.withinBudget, true);
assert.equal(bounded.evidence.mayInvokeSigner, true);

const boundToPost = await handler({
  input: {
    envelope: { accepts: [{ ...envelope.accepts[0], method: "POST" }] },
    expectedResourceMethod: "POST",
    maxUsdc: 0.02,
  },
});
assert.equal(boundToPost.decision, "allow");
assert.deepEqual(boundToPost.resourceBinding.methods, ["POST"]);
assert.equal(boundToPost.resourceBinding.methodConsistent, true);

const methodAlias = await handler({
  input: {
    envelope: { accepts: [{ ...envelope.accepts[0], httpMethod: "POST" }] },
    expectedResourceMethod: "POST",
    maxUsdc: 0.02,
  },
});
assert.equal(methodAlias.decision, "allow");
assert.deepEqual(methodAlias.resourceBinding.methods, ["POST"]);

const objectResource = await handler({
  input: {
    envelope: {
      accepts: [{
        ...envelope.accepts[0],
        resource: {
          type: "http",
          url: envelope.accepts[0].resource,
          method: "POST",
        },
      }],
    },
    expectedResourceMethod: "POST",
    maxUsdc: 0.02,
  },
});
assert.equal(objectResource.decision, "allow");
assert.deepEqual(objectResource.resourceBinding.methods, ["POST"]);

const methodDrift = await handler({
  input: {
    envelope: { accepts: [{ ...envelope.accepts[0], method: "GET" }] },
    expectedResourceMethod: "POST",
    maxUsdc: 0.02,
  },
});
assert.notEqual(methodDrift.decision, "allow");
assert.match(methodDrift.warnings.join(" | "), /expectedResourceMethod/);

assert.rejects(
  () => handler({ input: { envelope, expectedResourceMethod: "TRACE", maxUsdc: 0.02 } }),
  /expectedResourceMethod must be a standard HTTP method/,
);

assert.rejects(
  () => handler({ input: { envelope, expectedAsset: "USDC", maxUsdc: 0.02 } }),
  /expectedAsset must be a 0x-prefixed 20-byte EVM address/,
);

const wrongScheme = await handler({
  input: { envelope: { accepts: [{ ...envelope.accepts[0], scheme: "upto" }] }, maxUsdc: 0.02 },
});
assert.notEqual(wrongScheme.decision, "allow");
assert.match(wrongScheme.warnings.join(" | "), /expectedScheme=exact/);

const explicitScheme = await handler({
  input: { envelope: { accepts: [{ ...envelope.accepts[0], scheme: "upto" }] }, expectedScheme: "upto", maxUsdc: 0.02 },
});
assert.equal(explicitScheme.decision, "allow");

console.log("x402-envelope-auditor spend-ceiling, method-binding, and scheme-binding guards: pass");
