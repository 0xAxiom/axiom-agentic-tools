#!/usr/bin/env node
import assert from "node:assert/strict";
import { manifestHash } from "../scripts/_lib-manifest.mjs";

const value = { b: 1, a: "é" };
const reordered = { a: "é", b: 1 };
const expected = "keccak256-0x948a37478245e1b8b94ee235c65cd36d87716e5865f797570c629d060ea59ff1";

assert.equal(manifestHash(value), expected, "ERC-8257 hash must use JCS + keccak256");
assert.equal(manifestHash(reordered), expected, "JCS hash must be independent of object key order");
assert.match(manifestHash({ nested: [1, true, null] }), /^keccak256-0x[0-9a-f]{64}$/);

process.stdout.write("✓ manifestHash uses deterministic JCS + keccak256\n");
