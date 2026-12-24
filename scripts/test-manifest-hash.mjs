import assert from "node:assert/strict";
import { buildErc8257ToolManifest, manifestHash, verifyErc8257Manifest } from "./_lib-manifest.mjs";

const manifest = {
  z: "é",
  nested: { second: true, first: [3, 2, 1] },
  a: 1,
};

assert.equal(
  manifestHash(manifest),
  "0x71ee92f977a25ea59c1cb0a66413c8300ea951f0b0b5603555664725b947828a",
);
assert.equal(
  manifestHash(manifest),
  manifestHash({
    a: 1,
    nested: { first: [3, 2, 1], second: true },
    z: "é",
  }),
);
assert.notEqual(manifestHash({ ...manifest, extension: "changes-the-commitment" }), manifestHash(manifest));

const generated = buildErc8257ToolManifest({
  slug: "example",
  name: "Example",
  version: "1.0.0",
  description: "A generated fixture",
  priceUsd: 0.02,
  x402: {
    network: "base",
    asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    payTo: "0xAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAa",
    maxTimeoutSeconds: 300,
  },
  inputSchema: { type: "object" },
  outputSchema: { type: "object" },
});
assert.equal(generated.type, "https://ercs.ethereum.org/ERCS/erc-8257#tool-manifest-v1");
assert.deepEqual(generated.pricing, [{
  amount: "20000",
  asset: "eip155:8453/erc20:0x833589fcD6eDb6E08f4c7C32D4f71b54bdA02913".toLowerCase(),
  recipient: "eip155:8453:0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  protocol: "x402",
}]);

const valid = {
  schemaVersion: "erc-8257-tool-manifest/v1",
  slug: "example",
  name: "Example",
  description: "A valid fixture",
  creatorAddress: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  metadataURI: "https://agentic.example/.well-known/ai-tool/example.json",
  endpoint: "https://agentic.example/api/example",
  inputSchema: { type: "object" },
};
const validHashable = { ...valid };
const validBytes = new TextEncoder().encode(JSON.stringify({ ...valid, manifestHash: manifestHash(validHashable) }));
assert.deepEqual(
  verifyErc8257Manifest(validBytes, {
    expectedMetadataURI: valid.metadataURI,
    expectedCreatorAddress: valid.creatorAddress,
  }),
  { ok: true, errors: [] },
);
assert.equal(
  verifyErc8257Manifest(new TextEncoder().encode(`${String.fromCharCode(0xfeff)}${new TextDecoder().decode(validBytes)}`), {
    expectedMetadataURI: valid.metadataURI,
    expectedCreatorAddress: valid.creatorAddress,
  }).errors[0],
  "utf8_bom",
);
const nonNfcBytes = new TextEncoder().encode(JSON.stringify({
  ...valid,
  description: "Café",
  manifestHash: manifestHash({ ...valid, description: "Café" }),
}));
assert.ok(verifyErc8257Manifest(nonNfcBytes, {
  expectedMetadataURI: valid.metadataURI,
  expectedCreatorAddress: valid.creatorAddress,
}).errors.includes("non_nfc_string"));
assert.ok(verifyErc8257Manifest(validBytes, {
  expectedMetadataURI: "https://agentic.example/.well-known/ai-tool/other.json",
  expectedCreatorAddress: valid.creatorAddress,
}).errors.includes("metadata_uri_mismatch"));
assert.ok(verifyErc8257Manifest(validBytes, {
  expectedMetadataURI: valid.metadataURI,
  expectedCreatorAddress: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
}).errors.includes("creator_binding_mismatch"));
assert.ok(verifyErc8257Manifest(validBytes, {
  expectedMetadataURI: "https://agentic.example/.well-known/ai-tool/example.json?cache=1",
  expectedCreatorAddress: valid.creatorAddress,
}).errors.includes("metadata_uri_shape"));
assert.ok(verifyErc8257Manifest(validBytes, {
  expectedMetadataURI: "https://agentic.example/.well-known/ai-tool/nested/example.json",
  expectedCreatorAddress: valid.creatorAddress,
}).errors.includes("metadata_uri_shape"));
assert.ok(verifyErc8257Manifest(new TextEncoder().encode(JSON.stringify({
  ...valid,
  slug: "Example_tool",
  manifestHash: manifestHash({ ...valid, slug: "Example_tool" }),
})), {
  expectedMetadataURI: valid.metadataURI,
  expectedCreatorAddress: valid.creatorAddress,
}).errors.includes("slug_format"));
assert.ok(verifyErc8257Manifest(new TextEncoder().encode(JSON.stringify({
  ...valid,
  slug: "-leading-hyphen",
  manifestHash: manifestHash({ ...valid, slug: "-leading-hyphen" }),
})), {
  expectedMetadataURI: valid.metadataURI,
  expectedCreatorAddress: valid.creatorAddress,
}).errors.includes("slug_format"));

const priced = {
  ...valid,
  pricing: [{
    amount: "20000",
    asset: "eip155:8453/erc20:0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    recipient: "eip155:8453:0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    protocol: "x402",
  }],
};
const pricedBytes = new TextEncoder().encode(JSON.stringify({
  ...priced,
  manifestHash: manifestHash(priced),
}));
assert.deepEqual(
  verifyErc8257Manifest(pricedBytes, {
    expectedMetadataURI: valid.metadataURI,
    expectedCreatorAddress: valid.creatorAddress,
  }),
  { ok: true, errors: [] },
);
assert.ok(verifyErc8257Manifest(new TextEncoder().encode(JSON.stringify({
  ...priced,
  pricing: [{ ...priced.pricing[0], recipient: "eip155:1:0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }],
  manifestHash: manifestHash({
    ...priced,
    pricing: [{ ...priced.pricing[0], recipient: "eip155:1:0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }],
  }),
})), {
  expectedMetadataURI: valid.metadataURI,
  expectedCreatorAddress: valid.creatorAddress,
}).errors.includes("pricing_chain_mismatch"));
assert.ok(verifyErc8257Manifest(new TextEncoder().encode(JSON.stringify({
  ...priced,
  pricing: [{ ...priced.pricing[0], asset: "eip155:8453/erc20:0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" }],
  manifestHash: manifestHash({
    ...priced,
    pricing: [{ ...priced.pricing[0], asset: "eip155:8453/erc20:0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" }],
  }),
})), {
  expectedMetadataURI: valid.metadataURI,
  expectedCreatorAddress: valid.creatorAddress,
}).errors.includes("pricing_asset_format"));

console.log("✓ ERC-8257 manifest verifier enforces URI, creator, byte, and hash bindings");
