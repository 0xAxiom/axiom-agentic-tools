import test from "node:test";
import assert from "node:assert/strict";
import { buildUsageEvidence, reportInvocation } from "../api/_lib/opensea-reporter.mjs";

test("buildUsageEvidence requires caller-supplied evidence for predicate calls", () => {
  assert.deepEqual(
    buildUsageEvidence({
      paid: false,
      callerAddress: "0xabc",
      authorization: "EIP-3009 verified authorization",
    }),
    {
      kind: "predicate",
      callerAddress: "0xabc",
      authorization: "EIP-3009 verified authorization",
    },
  );
  assert.equal(buildUsageEvidence({ paid: false, callerAddress: "0xabc" }), null);
});

test("buildUsageEvidence uses settlement evidence for paid calls", () => {
  assert.deepEqual(
    buildUsageEvidence({ paid: true, settlementTxHash: "0xtx" }),
    { kind: "settlement", settlementTxHash: "0xtx" },
  );
  assert.equal(buildUsageEvidence({ paid: true }), null);
});

test("reportInvocation only invokes an injected reporter with caller evidence", async () => {
  const calls = [];
  const result = await reportInvocation({
    slug: "example",
    caller: "0xabc",
    paid: true,
    settlementTxHash: "0xtx",
    latencyMs: 12,
    reporter: async (payload) => calls.push(payload),
  });

  assert.deepEqual(result, { reported: true });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].evidence, { kind: "settlement", settlementTxHash: "0xtx" });
});

test("reportInvocation does not create a server-side signer or report without evidence", async () => {
  let called = false;
  const result = await reportInvocation({
    slug: "example",
    caller: "0xabc",
    paid: true,
    reporter: async () => { called = true; },
  });

  assert.deepEqual(result, { reported: false, reason: "missing-caller-evidence" });
  assert.equal(called, false);
});
