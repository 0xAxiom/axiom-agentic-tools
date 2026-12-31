import assert from "node:assert/strict";
import test from "node:test";
import { shouldReleaseHandlerOutput } from "../api/_lib/gate.mjs";

test("required settlement releases handler output only after terminal success", () => {
  assert.equal(shouldReleaseHandlerOutput({ success: true, pending: false }), true);
  assert.equal(shouldReleaseHandlerOutput({ success: false, pending: true }), false);
  assert.equal(shouldReleaseHandlerOutput({ success: false, pending: false }), false);
  assert.equal(shouldReleaseHandlerOutput(null), false);
});
