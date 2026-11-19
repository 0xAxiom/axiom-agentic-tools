import assert from "node:assert/strict";
import { manifestHash } from "./_lib-manifest.mjs";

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

console.log("✓ ERC-8257 manifest hash uses JCS + keccak256 over the full document");
