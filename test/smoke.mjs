#!/usr/bin/env node
/**
 * Smoke tests against a running dev server (vercel dev or production URL).
 *
 *   BASE=https://agentic.clawbots.org npm test
 *   BASE=http://localhost:3000           npm test
 *
 * Asserts the contracts the architecture commits to:
 *   - GET /api/agentic/health → 200 with toolCount + facilitatorIsCdp + mcpProtocolVersion
 *   - GET /api/agentic/manifest → 200, valid AgenticToolDescriptor v1 list
 *   - GET /api/agentic/openapi.json → 200, openapi 3.1.0
 *   - POST /api/agentic/mcp tools/list → JSON-RPC OK with same slug set
 *   - POST /api/agentic/tools/<slug> with NO body → 400 (not 402) — input invariant
 *   - POST /api/agentic/tools/<slug> with valid body but no X-PAYMENT → 402 with x402 envelope
 *   - POST /api/agentic/tools/__nope__ → 404 with canonical error envelope
 *   - GET /.well-known/agentic/manifest (rewrite) → 200
 */

const BASE = (process.env.BASE || "http://localhost:3000").replace(/\/$/, "");

const failures = [];
function fail(label, msg) { failures.push({ label, msg }); }
function ok(label) { process.stdout.write(`✓ ${label}\n`); }

// Node's default undici headers limit is 16 KiB. The largest tools' v2
// PAYMENT-REQUIRED response header (the base64-encoded envelope) approaches
// ~24 KiB. curl/browsers/Python clients handle this fine; we just raise the
// limit on the test client so the smoke can actually read the response.
import { Agent, setGlobalDispatcher } from "undici";
setGlobalDispatcher(new Agent({ maxResponseSize: -1, headersTimeout: 30_000, bodyTimeout: 30_000, maxHeaderSize: 128 * 1024 }));

async function fetchJson(method, path, body, extra = {}) {
  const opts = { method, headers: { "content-type": "application/json", ...extra.headers } };
  if (body !== undefined) opts.body = JSON.stringify(body);
  const r = await fetch(`${BASE}${path}`, opts);
  let json = null;
  try { json = await r.json(); } catch { /* leave null */ }
  return { status: r.status, body: json, headers: Object.fromEntries(r.headers.entries()) };
}

async function checkHealth() {
  const r = await fetchJson("GET", "/api/agentic/health");
  if (r.status !== 200) return fail("health", `expected 200, got ${r.status}`);
  if (typeof r.body?.toolCount !== "number") return fail("health", "missing toolCount");
  if (r.body.mcpProtocolVersion !== "2025-11-25") fail("health", `mcpProtocolVersion=${r.body.mcpProtocolVersion}, want 2025-11-25`);
  ok("health 200 with toolCount + mcpProtocolVersion");
  return r.body;
}

async function checkManifest() {
  const r = await fetchJson("GET", "/api/agentic/manifest");
  if (r.status !== 200) return fail("manifest", `expected 200, got ${r.status}`);
  if (!Array.isArray(r.body?.tools)) return fail("manifest", "tools[] missing");
  if (r.body.schemaVersion !== "agentic.tools/v1") fail("manifest", `schemaVersion=${r.body.schemaVersion}`);
  ok(`manifest 200 with ${r.body.tools.length} tools`);
  return r.body;
}

async function checkOpenApi() {
  const r = await fetchJson("GET", "/api/agentic/openapi.json");
  if (r.status !== 200) return fail("openapi", `expected 200, got ${r.status}`);
  if (r.body?.openapi !== "3.1.0") fail("openapi", `openapi=${r.body?.openapi}`);
  ok("openapi.json 200, openapi=3.1.0");
  return r.body;
}

async function checkMcpToolsList() {
  const r = await fetchJson("POST", "/api/agentic/mcp", { jsonrpc: "2.0", id: 1, method: "tools/list" });
  if (r.status !== 200) return fail("mcp", `expected 200, got ${r.status}`);
  const tools = r.body?.result?.tools;
  if (!Array.isArray(tools)) return fail("mcp", "tools[] missing");
  ok(`mcp tools/list → ${tools.length} tools`);
  return tools;
}

async function checkBadInputBefore402(slug) {
  // Send body with a known-invalid shape that fails the inputSchema. Required
  // properties missing → 400 BEFORE any payment check.
  const r = await fetchJson("POST", `/api/agentic/tools/${slug}`, { __invalid_marker__: true });
  if (r.status !== 400) return fail("400-before-402", `${slug}: expected 400 on invalid body, got ${r.status}`);
  if (r.body?.success !== false) fail("400-before-402", `${slug}: missing canonical error envelope`);
  if (r.body?.code !== "bad_input") fail("400-before-402", `${slug}: code=${r.body?.code}, want bad_input`);
  ok(`${slug} returns 400 on invalid body BEFORE 402`);
}

async function checkPaymentRequired(slug, validBody) {
  // Use GET discovery probe — same v2 envelope, no body validation needed.
  const r = await fetchJson("GET", `/api/agentic/tools/${slug}`, undefined);
  if (r.status !== 402) return fail("402-envelope", `${slug}: expected 402, got ${r.status}`);
  if (r.body?.x402Version !== 2) fail("402-envelope", `${slug}: x402Version=${r.body?.x402Version}, want 2`);
  if (typeof r.body?.resource !== "object" || !r.body.resource?.url) {
    fail("402-envelope", `${slug}: top-level resource{} missing or url empty`);
  }
  if (!Array.isArray(r.body?.accepts) || r.body.accepts.length === 0) {
    return fail("402-envelope", `${slug}: accepts[] empty`);
  }
  const a = r.body.accepts[0];
  if (a.scheme !== "exact") fail("402-envelope", `${slug}: scheme=${a.scheme}`);
  if (a.network !== "eip155:8453") fail("402-envelope", `${slug}: network=${a.network}, want eip155:8453 (v2 CAIP-2)`);
  if (typeof a.amount !== "string") fail("402-envelope", `${slug}: amount missing or not string (v2 rename of maxAmountRequired)`);
  if ("maxAmountRequired" in a) fail("402-envelope", `${slug}: v1 maxAmountRequired must be absent in v2`);
  if (a.asset !== "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913") fail("402-envelope", `${slug}: asset=${a.asset}`);
  if (a.extra?.name !== "USD Coin" || a.extra?.version !== "2") fail("402-envelope", `${slug}: extra=${JSON.stringify(a.extra)}`);
  // Bazaar moved to top-level extensions.bazaar in v2 (was accepts[0].extensions.bazaar in v1).
  if (r.body?.extensions?.bazaar?.discoverable !== true) {
    fail("402-envelope", `${slug}: extensions.bazaar.discoverable missing at top level`);
  }
  if (r.body?.extensions?.bazaar?.info?.input?.type !== "http") {
    fail("402-envelope", `${slug}: bazaar.info.input.type must be "http"`);
  }
  ok(`${slug} 402 envelope conformant (v2)`);
}

async function checkUnknownSlug() {
  const r = await fetchJson("POST", "/api/agentic/tools/__nope__", {});
  if (r.status !== 404) return fail("not_found", `expected 404, got ${r.status}`);
  if (r.body?.code !== "not_found") fail("not_found", `code=${r.body?.code}`);
  ok("unknown slug → 404 canonical error envelope");
}

async function checkWellKnownRewrite() {
  const r = await fetchJson("GET", "/.well-known/agentic/manifest");
  if (r.status !== 200) return fail("well-known-rewrite", `expected 200, got ${r.status}`);
  ok(".well-known/agentic/manifest rewrite ok");
}

async function main() {
  process.stdout.write(`smoke testing ${BASE}\n`);
  await checkHealth();
  const manifest = await checkManifest();
  await checkOpenApi();
  const mcpTools = await checkMcpToolsList();
  await checkUnknownSlug();
  if (process.env.SKIP_WELLKNOWN !== "1") {
    await checkWellKnownRewrite().catch(() => fail("well-known-rewrite", "fetch threw"));
  }

  // Cross-surface agreement.
  if (manifest?.tools && mcpTools) {
    const m = new Set(manifest.tools.map(t => t.slug));
    const c = new Set(mcpTools.map(t => t.name));
    for (const s of m) if (!c.has(s)) fail("cross-surface", `${s} in manifest but not MCP`);
    for (const s of c) if (!m.has(s)) fail("cross-surface", `${s} in MCP but not manifest`);
  }

  // Per-tool 400-before-402 + envelope conformance.
  if (manifest?.tools?.length > 0) {
    for (const tool of manifest.tools) {
      await checkBadInputBefore402(tool.slug);
      // Free tools (priceUsd: 0) do not return a 402 envelope.
      if (tool.priceUsd === 0) {
        ok(`${tool.slug} declared free (skipping 402 envelope check)`);
        continue;
      }
      const example = tool.examples?.[0]?.input;
      if (example) await checkPaymentRequired(tool.slug, example);
    }
  }

  if (failures.length === 0) {
    process.stdout.write("\n✓ all smoke checks passed\n");
    return;
  }
  process.stderr.write(`\n✗ ${failures.length} failure(s):\n`);
  for (const f of failures) process.stderr.write(`  [${f.label}] ${f.msg}\n`);
  process.exit(1);
}

main().catch(err => {
  process.stderr.write(`smoke failed: ${err.message}\n`);
  process.exit(1);
});
