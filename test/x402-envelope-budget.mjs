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

console.log("x402-envelope-auditor spend-ceiling guard: pass");
