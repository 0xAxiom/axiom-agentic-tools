import assert from "node:assert/strict";
import handler from "../tools/x402-envelope-auditor/handler.mjs";

const base = {
  scheme: "exact",
  network: "eip155:8453",
  asset: "0x833589fcD6eDb6E08f4c7C32D4f71b54bdA02913",
  payTo: "0xef2cc7d15d3421629f93ffa39727f14179f31c75",
  maxAmountRequired: "10000",
};

const credentialed = await handler({
  input: {
    envelope: JSON.stringify({ accepts: [{ ...base, resource: "https://user:pass@agentic.clawbots.org/api/data" }] }),
    maxUsdc: 0.05,
    expectedPayTo: base.payTo,
    expectedResourceHost: "agentic.clawbots.org",
    expectedResourcePath: "/api/data",
  },
});

assert.equal(credentialed.decision, "deny");
assert.equal(credentialed.signerSafety.mayInvokeSigner, false);
assert.equal(credentialed.evidence.resourceCredentialBindings, 1);
assert.match(credentialed.warnings.join(" | "), /URL credentials/);

const plain = await handler({
  input: {
    envelope: JSON.stringify({ accepts: [{ ...base, resource: "https://agentic.clawbots.org/api/data" }] }),
    maxUsdc: 0.05,
    expectedPayTo: base.payTo,
    expectedResourceHost: "agentic.clawbots.org",
    expectedResourcePath: "/api/data",
  },
});

assert.equal(plain.evidence.resourceCredentialBindings, 0);
assert.equal(plain.signerSafety.signerCalled, false);

const pathMismatch = await handler({
  input: {
    envelope: JSON.stringify({ accepts: [{ ...base, resource: "https://agentic.clawbots.org/api/data" }] }),
    maxUsdc: 0.05,
    expectedPayTo: base.payTo,
    expectedResourceHost: "agentic.clawbots.org",
    expectedResourcePath: "/api/other",
  },
});

assert.equal(pathMismatch.decision, "deny");
assert.equal(pathMismatch.signerSafety.mayInvokeSigner, false);
assert.equal(pathMismatch.evidence.resourcePathDrift, false);
assert.match(pathMismatch.warnings.join(" | "), /resource paths differ from expectedResourcePath/);
console.log("resource credential and path-binding guards: pass");
