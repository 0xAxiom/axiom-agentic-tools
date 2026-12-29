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
