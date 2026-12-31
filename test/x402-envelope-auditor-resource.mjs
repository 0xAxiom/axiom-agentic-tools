import assert from "node:assert/strict";
import { handler } from "../tools/x402-envelope-auditor/handler.mjs";

const base = {
  x402Version: 2,
  accepts: [{
    scheme: "exact",
    network: "eip155:8453",
    asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    payTo: "0xef2cc7d15d3421629f93ffa39727f14179f31c75",
    maxAmountRequired: "10000",
    resource: "https://agentic.clawbots.org/api/agentic/tools/x402-envelope-auditor",
  }],
};

const safe = await handler({ input: { envelope: base, maxUsdc: 0.05 } });
assert.equal(safe.decision, "allow");

const exactResource = await handler({ input: {
  envelope: base,
  expectedResource: base.accepts[0].resource,
  maxUsdc: 0.05,
} });
assert.equal(exactResource.decision, "allow");

const exactRecipient = await handler({ input: {
  envelope: base,
  expectedPayTo: base.accepts[0].payTo,
  maxUsdc: 0.05,
} });
assert.equal(exactRecipient.decision, "allow");

const wrongRecipient = await handler({ input: {
  envelope: base,
  expectedPayTo: "0x0000000000000000000000000000000000000001",
  maxUsdc: 0.05,
} });
assert.notEqual(wrongRecipient.decision, "allow");
assert.match(wrongRecipient.warnings.join(" | "), /expectedPayTo/);

await assert.rejects(
  () => handler({ input: { envelope: base, expectedPayTo: "not-an-address" } }),
  error => error?.code === "bad_input",
);

const wrongResource = await handler({ input: {
  envelope: base,
  expectedResource: "https://agentic.clawbots.org/api/agentic/tools/other-tool",
  maxUsdc: 0.05,
} });
assert.notEqual(wrongResource.decision, "allow");
assert.match(wrongResource.warnings.join(" | "), /expectedResource/);

assert.deepEqual({
  hosts: safe.resourceBinding.hosts,
  paths: safe.resourceBinding.paths,
  consistent: safe.resourceBinding.consistent,
}, {
  hosts: ["agentic.clawbots.org"],
  paths: ["/api/agentic/tools/x402-envelope-auditor"],
  consistent: true,
});

const mixedHost = await handler({ input: {
  envelope: {
    ...base,
    accepts: [
      base.accepts[0],
      { ...base.accepts[0], resource: "https://evil.example/api/agentic/tools/x402-envelope-auditor" },
    ],
  },
  maxUsdc: 0.05,
} });
assert.notEqual(mixedHost.decision, "allow");
assert.equal(mixedHost.resourceBinding.consistent, false);
assert.match(mixedHost.warnings.join(" | "), /multiple resource hosts/);

const httpResource = await handler({ input: {
  envelope: { ...base, accepts: [{ ...base.accepts[0], resource: "http://agentic.clawbots.org/api/agentic/tools/x402-envelope-auditor" }] },
  maxUsdc: 0.05,
} });
assert.notEqual(httpResource.decision, "allow");
assert.match(httpResource.warnings.join(" | "), /not HTTPS/);

const credentialedResource = await handler({ input: {
  envelope: { ...base, accepts: [{ ...base.accepts[0], resource: "https://user:pass@agentic.clawbots.org/api/agentic/tools/x402-envelope-auditor" }] },
  maxUsdc: 0.05,
} });
assert.notEqual(credentialedResource.decision, "allow");
assert.equal(credentialedResource.resourceBinding.credentials, true);
assert.match(credentialedResource.warnings.join(" | "), /userinfo-bearing resources/);

const nonDefaultPort = await handler({ input: {
  envelope: { ...base, accepts: [{ ...base.accepts[0], resource: "https://agentic.clawbots.org:8443/api/agentic/tools/x402-envelope-auditor" }] },
  maxUsdc: 0.05,
} });
assert.notEqual(nonDefaultPort.decision, "allow");
assert.deepEqual(nonDefaultPort.resourceBinding.ports, ["8443"]);
assert.match(nonDefaultPort.warnings.join(" | "), /non-default HTTPS port/);

await assert.rejects(
  () => handler({ input: { envelope: base, headers: { "Payment-Required": "one", "payment-required": "two" } } }),
  error => error?.code === "bad_input" && /duplicate header names/.test(error.message),
);

console.log("x402-envelope-auditor resource binding guard: pass");