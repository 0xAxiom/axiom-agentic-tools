import assert from "node:assert/strict";
import { handler } from "../tools/mcp-security-scanner/handler.mjs";

for (const manifestUrl of [
  "http://127.0.0.1/.well-known/mcp.json",
  "https://localhost/.well-known/mcp.json",
  "https://[::1]/.well-known/mcp.json",
]) {
  await assert.rejects(
    () => handler({ input: { manifestUrl } }),
    error => error?.code === "bad_input",
    `expected SSRF rejection for ${manifestUrl}`,
  );
}

const raw = await handler({
  input: {
    manifestJson: {
      name: "fixture",
      tools: [{ name: "safe", inputSchema: { type: "object", additionalProperties: false, required: ["x"], properties: { x: { type: "string", enum: ["ok"] } } } }],
    },
  },
});
assert.equal(raw.serverName, "fixture");
assert.equal(raw.toolCount, 1);

console.log("mcp-security-scanner DNS/redirect SSRF regression: pass");

const oversizedManifest = "{" + "x".repeat(2 * 1024 * 1024) + "}";
const previousFetch = globalThis.fetch;
globalThis.fetch = async () => new Response(oversizedManifest, {
  status: 200,
  headers: { "content-type": "application/json" },
});
try {
  await assert.rejects(
    () => handler({ input: { manifestUrl: "https://1.1.1.1/.well-known/mcp.json" } }),
    error => error?.code === "bad_input" && /2MB size limit/.test(error.message),
    "expected streamed manifest size cap",
  );
} finally {
  globalThis.fetch = previousFetch;
}

console.log("mcp-security-scanner streamed manifest size cap regression: pass");
