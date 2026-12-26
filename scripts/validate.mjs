#!/usr/bin/env node
/**
 * Cross-surface consistency check.
 *
 * Verifies:
 *   1. Every tools/<slug>/spec.mjs validates against AgenticToolDescriptor v1.
 *   2. manifest.json + openapi.json + per-tool .well-known files agree on
 *      the slug set, count, and prices.
 *   3. registry.list() agrees with manifest.json.
 *   4. MCP tools/list (via in-process call) agrees with manifest slug set.
 *   5. Every handler module exports a function.
 *   6. The bazaar v2 extension schema URL is reachable (HEAD probe).
 *
 * Exits non-zero on any drift.
 */

import { readdirSync, readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { assertValidDescriptor, validateInput } from "../api/_lib/descriptor.mjs";
import { list as registryList, registry } from "../api/_lib/registry.mjs";
import { handleMcp } from "../api/_lib/mcp.mjs";
import { buildPaymentRequired } from "../api/_lib/x402.mjs";
import { manifestHash } from "./_lib-manifest.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");
const TOOLS_DIR = path.join(PROJECT_ROOT, "tools");
const WELL_KNOWN = path.join(PROJECT_ROOT, "public/.well-known/agentic");

const failures = [];
function fail(label, msg) { failures.push({ label, msg }); }

async function check1_descriptors() {
  if (!existsSync(TOOLS_DIR)) return;
  const slugs = readdirSync(TOOLS_DIR)
    .filter(n => statSync(path.join(TOOLS_DIR, n)).isDirectory())
    .filter(n => existsSync(path.join(TOOLS_DIR, n, "spec.mjs")));
  for (const slug of slugs) {
    try {
      const mod = await import(pathToFileURL(path.join(TOOLS_DIR, slug, "spec.mjs")).href);
      const spec = mod.spec || mod.default;
      assertValidDescriptor(spec);
    } catch (err) {
      fail("descriptors", `${slug}: ${err.message}`);
    }
  }
}

async function check2_surface_agreement() {
  const manifestPath = path.join(WELL_KNOWN, "manifest.json");
  const openapiPath = path.join(WELL_KNOWN, "openapi.json");
  if (!existsSync(manifestPath) || !existsSync(openapiPath)) {
    fail("surface-agreement", "manifest.json or openapi.json missing — run `npm run prebuild`");
    return;
  }
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const openapi = JSON.parse(readFileSync(openapiPath, "utf8"));

  const manifestSlugs = new Set(manifest.tools.map(t => t.slug));
  const openapiSlugs = new Set(
    Object.keys(openapi.paths)
      .filter(p => p.startsWith("/tools/"))
      .map(p => p.replace(/^\/tools\//, ""))
  );

  for (const s of manifestSlugs) {
    if (!openapiSlugs.has(s)) fail("surface-agreement", `${s} in manifest but not openapi`);
  }
  for (const s of openapiSlugs) {
    if (!manifestSlugs.has(s)) fail("surface-agreement", `${s} in openapi but not manifest`);
  }

  for (const tool of manifest.tools) {
    const perTool = path.join(WELL_KNOWN, "tools", `${tool.slug}.json`);
    if (!existsSync(perTool)) {
      fail("surface-agreement", `${tool.slug}: per-tool manifest missing`);
      continue;
    }
    const single = JSON.parse(readFileSync(perTool, "utf8"));
    if (single.slug !== tool.slug) fail("surface-agreement", `${tool.slug}: per-tool slug drift`);
    if (single.priceUsd !== tool.priceUsd) fail("surface-agreement", `${tool.slug}: priceUsd drift between manifest and per-tool`);
  }
}

async function check3_registry_agreement() {
  const manifestPath = path.join(WELL_KNOWN, "manifest.json");
  if (!existsSync(manifestPath)) return;
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const manifestSlugs = new Set(manifest.tools.map(t => t.slug));

  try {
    const specs = await registryList();
    const registrySlugs = new Set(specs.map(s => s.slug));
    for (const s of manifestSlugs) {
      if (!registrySlugs.has(s)) fail("registry", `${s} in manifest but not registry`);
    }
    for (const s of registrySlugs) {
      if (!manifestSlugs.has(s)) fail("registry", `${s} in registry but not manifest`);
    }
  } catch (err) {
    fail("registry", err.message);
  }
}

async function check4_mcp_agreement() {
  const manifestPath = path.join(WELL_KNOWN, "manifest.json");
  if (!existsSync(manifestPath)) return;
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));

  const captured = { status: 200, body: null, headers: {} };
  const req = {
    method: "POST",
    url: "/api/agentic/mcp",
    headers: {},
    body: { jsonrpc: "2.0", id: 1, method: "tools/list" },
  };
  const res = {
    headersSent: false,
    status(code) { captured.status = code; return this; },
    setHeader() {},
    json(obj) { captured.body = obj; this.headersSent = true; return this; },
    end() { this.headersSent = true; return this; },
  };
  await handleMcp(req, res);
  const tools = captured.body?.result?.tools || [];
  const mcpSlugs = new Set(tools.map(t => t.name));
  const manifestSlugs = new Set(manifest.tools.map(t => t.slug));
  for (const s of manifestSlugs) {
    if (!mcpSlugs.has(s)) fail("mcp", `${s} in manifest but not MCP tools/list`);
  }
  for (const s of mcpSlugs) {
    if (!manifestSlugs.has(s)) fail("mcp", `${s} in MCP tools/list but not manifest`);
  }
}

async function check5_handlers() {
  if (!existsSync(TOOLS_DIR)) return;
  const slugs = readdirSync(TOOLS_DIR)
    .filter(n => statSync(path.join(TOOLS_DIR, n)).isDirectory())
    .filter(n => existsSync(path.join(TOOLS_DIR, n, "spec.mjs")));
  for (const slug of slugs) {
    const handlerPath = path.join(TOOLS_DIR, slug, "handler.mjs");
    if (!existsSync(handlerPath)) {
      fail("handlers", `${slug}: handler.mjs missing`);
      continue;
    }
    try {
      const mod = await import(pathToFileURL(handlerPath).href);
      const fn = mod.handler || mod.default;
      if (typeof fn !== "function") fail("handlers", `${slug}: handler is not a function`);
    } catch (err) {
      fail("handlers", `${slug}: ${err.message}`);
    }
  }
}

async function check6_bazaar_schema_file() {
  const file = path.join(PROJECT_ROOT, "public/.well-known/schemas/x402-extension-bazaar-v2.json");
  if (!existsSync(file)) {
    fail("bazaar-schema", `missing ${file} (self-hosted bazaar v2 schema)`);
    return;
  }
  try {
    const j = JSON.parse(readFileSync(file, "utf8"));
    if (!j.$id || !j.properties?.discoverable) fail("bazaar-schema", "schema file is missing $id or discoverable");
  } catch (err) {
    fail("bazaar-schema", `parse ${file}: ${err.message}`);
  }
}

/**
 * Self-validate: run each tool's emitted `extensions.bazaar.schema` against
 * its own `extensions.bazaar.info`. If they disagree, the Agentic Market
 * Seller Tools validator will report "v2 discovery extension validation
 * failed". This caught the 2026-05-30 bug where our schema described the
 * bazaar block instead of the info object.
 */
async function check7_bazaar_self_validates_info() {
  const specs = await registryList();
  // Synthesize a minimal Vercel-like request so buildPaymentRequired can
  // compute its resource URL (the value of that field doesn't matter here).
  const reqStub = { url: "/api/agentic/tools/x", headers: { "x-forwarded-proto": "https", "x-forwarded-host": "agentic.clawbots.org", host: "agentic.clawbots.org" } };
  for (const spec of specs) {
    if (spec.priceUsd === 0) continue;  // free tools have no bazaar extension
    const env = buildPaymentRequired(reqStub, {
      priceUsd: String(spec.priceUsd),
      description: spec.description,
      maxTimeoutSeconds: spec.x402?.maxTimeoutSeconds ?? 60,
      spec,
    });
    const info   = env?.extensions?.bazaar?.info;
    const schema = env?.extensions?.bazaar?.schema;
    if (!info)   { fail("bazaar-self-validate", `${spec.slug}: extensions.bazaar.info missing`); continue; }
    if (!schema) { fail("bazaar-self-validate", `${spec.slug}: extensions.bazaar.schema missing`); continue; }
    const r = validateInput(schema, info);
    if (!r.valid) {
      const sample = r.errors.slice(0, 3).map(e => `${e.path}: ${e.msg}`).join("; ");
      fail("bazaar-self-validate", `${spec.slug}: info fails its own schema — ${sample}`);
    }
  }
}

async function check8_erc8257_manifests() {
  const manifestPath = path.join(WELL_KNOWN, "manifest.json");
  if (!existsSync(manifestPath)) return;
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const ercDir = path.join(PROJECT_ROOT, "public/.well-known/ai-tool");

  for (const tool of manifest.tools) {
    const file = path.join(ercDir, `${tool.slug}.json`);
    if (!existsSync(file)) {
      fail("erc8257-ai-tool", `${tool.slug}: public/.well-known/ai-tool manifest missing`);
      continue;
    }
    const doc = JSON.parse(readFileSync(file, "utf8"));
    if (doc.schemaVersion !== "erc-8257-tool-manifest/v1") fail("erc8257-ai-tool", `${tool.slug}: schemaVersion drift`);
    if (doc.type !== "https://ercs.ethereum.org/ERCS/erc-8257#tool-manifest-v1") fail("erc8257-ai-tool", `${tool.slug}: ERC-8257 type URI missing or drifted`);
    if (doc.metadataURI !== tool.manifestUrl) fail("erc8257-ai-tool", `${tool.slug}: metadataURI is not origin-bound to manifestUrl`);
    if (!doc.creatorAddress || !doc.endpoint || !doc.payment || !doc.verifiability) fail("erc8257-ai-tool", `${tool.slug}: required manifest fields missing`);
    if (!Array.isArray(doc.pricing) || doc.pricing.length !== 1) fail("erc8257-ai-tool", `${tool.slug}: pricing must contain exactly one x402 row`);
    const pricing = doc.pricing?.[0];
    if (!pricing || pricing.protocol !== "x402") fail("erc8257-ai-tool", `${tool.slug}: pricing.protocol must be x402`);
    if (!pricing || pricing.amount !== doc.payment.maxAmountRequired) fail("erc8257-ai-tool", `${tool.slug}: pricing.amount must match payment.maxAmountRequired`);
    if (!pricing || pricing.asset !== `${doc.payment.network}/erc20:${String(doc.payment.asset).toLowerCase()}`) fail("erc8257-ai-tool", `${tool.slug}: pricing.asset must bind payment network and asset`);
    if (!pricing || pricing.recipient !== `${doc.payment.network}:${String(doc.payment.payTo).toLowerCase()}`) fail("erc8257-ai-tool", `${tool.slug}: pricing.recipient must bind payment network and payTo`);
    if (doc.verifiability?.tier !== "self-attested") fail("erc8257-ai-tool", `${tool.slug}: default verifiability tier must be self-attested`);
    if (doc.verifiability?.tier === "hardware-attested" && !doc.verifiability?.providerEndpoint) fail("erc8257-ai-tool", `${tool.slug}: hardware attestation needs providerEndpoint`);
    const { manifestHash: recorded, ...hashable } = doc;
    if (recorded !== manifestHash(hashable)) fail("erc8257-ai-tool", `${tool.slug}: manifestHash mismatch`);
  }
}

async function main() {
  process.stdout.write("running validation...\n");
  await check1_descriptors();
  await check2_surface_agreement();
  await check3_registry_agreement();
  await check4_mcp_agreement();
  await check5_handlers();
  await check6_bazaar_schema_file();
  await check7_bazaar_self_validates_info();
  await check8_erc8257_manifests();

  if (failures.length === 0) {
    process.stdout.write("✓ all checks passed\n");
    return;
  }
  process.stderr.write(`\n✗ ${failures.length} failure(s):\n`);
  for (const f of failures) {
    process.stderr.write(`  [${f.label}] ${f.msg}\n`);
  }
  process.exit(1);
}

main().catch(err => {
  process.stderr.write(`\nvalidate failed: ${err.message}\n`);
  process.exit(1);
});
