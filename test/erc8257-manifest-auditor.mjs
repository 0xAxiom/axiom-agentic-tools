import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import handler from "../tools/erc8257-manifest-auditor/handler.mjs";

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

const base = {
  schemaVersion: "erc-8257-tool-manifest/v1",
  slug: "example",
  name: "Example",
  creatorAddress: "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5",
  metadataURI: "https://example.com/.well-known/ai-tool/example.json",
  endpoint: "https://example.com/api/example",
};
base.manifestHash = `sha256-${createHash("sha256").update(stableStringify(base)).digest("hex")}`;

const valid = await handler({ input: { manifest: base, expected: { origin: "https://example.com/", creatorAddress: base.creatorAddress } } });
assert.equal(valid.ok, true);
assert.equal(valid.checks.find(check => check.check === "expectedOrigin")?.status, "pass");

const pathOrigin = await handler({ input: { manifest: base, expected: { origin: "https://example.com/not-an-origin" } } });
assert.equal(pathOrigin.ok, false);
assert.match(pathOrigin.checks.find(check => check.check === "expectedOrigin")?.message ?? "", /HTTPS origin/);

const insecure = await handler({ input: { manifest: { ...base, metadataURI: "http://example.com/manifest.json" } } });
assert.equal(insecure.ok, false);
assert.match(insecure.checks.find(check => check.check === "https")?.message ?? "", /HTTPS/);

console.log("erc8257 manifest auditor boundary regression: pass");
