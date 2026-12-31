import assert from "node:assert/strict";
import { handler } from "../tools/erc8257-manifest-auditor/handler.mjs";

function hashableManifest({ metadataURI, endpoint }) {
  return {
    schemaVersion: "erc-8257-tool-manifest/v1",
    slug: "credential-check",
    name: "Credential Check",
    creatorAddress: "0xef2cc7d15d3421629f93ffa39727f14179f31c75",
    metadataURI,
    endpoint,
    manifestHash: "sha256-" + "0".repeat(64),
  };
}

const credentialed = await handler({
  input: {
    manifest: hashableManifest({
      metadataURI: "https://user:pass@example.com/.well-known/ai-tool/credential-check.json",
      endpoint: "https://example.com/api/credential-check",
    }),
  },
});
assert.equal(credentialed.ok, false);
assert.equal(credentialed.checks.find(check => check.check === "credentials")?.status, "fail");

const clean = await handler({
  input: {
    manifest: hashableManifest({
      metadataURI: "https://example.com/.well-known/ai-tool/credential-check.json",
      endpoint: "https://example.com/api/credential-check",
    }),
  },
});
assert.equal(clean.checks.find(check => check.check === "credentials"), undefined);
assert.equal(clean.checks.find(check => check.check === "sameOrigin")?.status, "pass");

console.log("erc8257-manifest-auditor URL-credential regression: pass");
