import assert from "node:assert/strict";
import { handler } from "../tools/x402-envelope-auditor/handler.mjs";

const requirement = {
  scheme: "exact",
  network: "eip155:8453",
  asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  payTo: "0xef2cc7d15d3421629f93ffa39727f14179f31c75",
  maxAmountRequired: "10000",
  resource: "https://agentic.clawbots.org/api/agentic/tools/x402-envelope-auditor",
};

const complete = await handler({
  input: {
    envelope: {
      x402Version: 2,
      accepts: [{
        ...requirement,
        responseIntegrity: {
          registrationUrl: "https://agentic.clawbots.org/.well-known/agent-card.json",
          signatureSchemes: ["http-message-signatures"],
          signatureInput: "sig1=(\"@status\")",
          signature: "sig1=:YWJj:",
          contentDigest: "sha-256=:YWJj:",
        },
      }],
    },
    maxUsdc: 0.02,
  },
});
assert.equal(complete.decision, "allow");
assert.equal(complete.evidence.responseIntegrity.present, true);
assert.equal(complete.evidence.responseIntegrityIncomplete, false);

const incomplete = await handler({
  input: {
    envelope: {
      x402Version: 2,
      responseIntegrity: {
        registrationUrl: "https://agentic.clawbots.org/.well-known/agent-card.json",
        signatureSchemes: ["http-message-signatures"],
        signatureInput: "sig1=(\"@status\")",
      },
      accepts: [requirement],
    },
    maxUsdc: 0.02,
  },
});
assert.equal(incomplete.decision, "review");
assert.equal(incomplete.evidence.responseIntegrityIncomplete, true);
assert.match(incomplete.warnings.join(" | "), /response-integrity metadata is incomplete/);

console.log("x402-envelope-auditor response-integrity completeness guard: pass");
