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

await assert.rejects(
  () => handler({ input: { envelope: { accepts: Array.from({ length: 65 }, () => requirement) } } }),
  /requirements exceed the 64-requirement limit/,
);

await assert.rejects(
  () => handler({ input: { envelope: "x".repeat(512 * 1024 + 1) } }),
  /exceed the 524288-byte input limit/,
);

await assert.rejects(
  () => handler({ input: { headers: Object.fromEntries(Array.from({ length: 65 }, (_, i) => [`x-${i}`, "1"])) } }),
  /headers exceed the 64-header limit/,
);

await assert.rejects(
  () => handler({ input: { headers: { "payment-required": "x".repeat(64 * 1024 + 1) } } }),
  /header value exceeds the 65536-byte limit/,
);

console.log("x402-envelope-auditor bounded-input regression: pass");
