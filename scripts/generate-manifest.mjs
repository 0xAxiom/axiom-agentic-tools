#!/usr/bin/env node
/**
 * prebuild — read tools/<slug>/spec.mjs, validate each descriptor, emit
 * public/.well-known/agentic/{manifest.json, openapi.json, tools/<slug>.json}.
 *
 * Idempotent. Deterministic (sorted output, env-overridable timestamp via
 * PREBUILD_NOW for CI snapshots). Exits non-zero on any validation failure.
 */

import { readdirSync, writeFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { assertValidDescriptor, AgenticToolDescriptorError } from "../api/_lib/descriptor.mjs";
import { buildManifest, buildSingleToolManifest, buildErc8257ToolManifest } from "./_lib-manifest.mjs";
import { buildOpenApi } from "./_lib-openapi.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");
const TOOLS_DIR = path.join(PROJECT_ROOT, "tools");
const OUT_DIR = path.join(PROJECT_ROOT, "public/.well-known/agentic");
const TOOLS_OUT_DIR = path.join(OUT_DIR, "tools");
const ERC8257_OUT_DIR = path.join(PROJECT_ROOT, "public/.well-known/ai-tool");

function listToolDirs() {
  if (!existsSync(TOOLS_DIR)) return [];
  return readdirSync(TOOLS_DIR)
    .filter(name => {
      const full = path.join(TOOLS_DIR, name);
      return statSync(full).isDirectory() && existsSync(path.join(full, "spec.mjs"));
    })
    .sort();
}

async function loadSpecs(slugs) {
  const specs = [];
  for (const slug of slugs) {
    const specPath = path.join(TOOLS_DIR, slug, "spec.mjs");
    const mod = await import(pathToFileURL(specPath).href);
    const spec = mod.spec || mod.default;
    if (!spec) {
      throw new AgenticToolDescriptorError(slug, [{ path: "(file)", msg: "spec.mjs must export `spec` or default" }]);
    }
    try {
      assertValidDescriptor(spec);
    } catch (err) {
      if (err instanceof AgenticToolDescriptorError) {
        process.stderr.write(`✗ ${slug}\n`);
        err.errors.forEach(e => process.stderr.write(`  - ${e.path}: ${e.msg}\n`));
      }
      throw err;
    }
    specs.push(spec);
  }
  return specs;
}

function writeJson(filePath, obj) {
  writeFileSync(filePath, JSON.stringify(obj, null, 2) + "\n");
}

async function main() {
  if (!existsSync(OUT_DIR)) mkdirSync(OUT_DIR, { recursive: true });
  if (!existsSync(TOOLS_OUT_DIR)) mkdirSync(TOOLS_OUT_DIR, { recursive: true });
  if (!existsSync(ERC8257_OUT_DIR)) mkdirSync(ERC8257_OUT_DIR, { recursive: true });

  const slugs = listToolDirs();
  process.stdout.write(`scanning ${slugs.length} tool dir(s) under ${TOOLS_DIR}\n`);
  if (slugs.length === 0) {
    process.stdout.write("no tools yet — emitting empty manifest + openapi\n");
  }

  const specs = await loadSpecs(slugs);

  const generatedAt = process.env.PREBUILD_NOW || new Date().toISOString();
  const manifest = buildManifest(specs, { generatedAt });
  writeJson(path.join(OUT_DIR, "manifest.json"), manifest);
  process.stdout.write(`✓ manifest.json (${specs.length} tools)\n`);

  const openapi = buildOpenApi(specs);
  writeJson(path.join(OUT_DIR, "openapi.json"), openapi);
  process.stdout.write(`✓ openapi.json (${Object.keys(openapi.paths).length} paths)\n`);

  for (const spec of specs) {
    const single = buildSingleToolManifest(spec);
    writeJson(path.join(TOOLS_OUT_DIR, `${spec.slug}.json`), single);
    process.stdout.write(`✓ tools/${spec.slug}.json\n`);
    const erc8257 = buildErc8257ToolManifest(spec);
    writeJson(path.join(ERC8257_OUT_DIR, `${spec.slug}.json`), erc8257);
    process.stdout.write(`✓ ai-tool/${spec.slug}.json\n`);
  }

  // llms.txt + skill.md — auto-generated from specs
  const PUBLIC_DIR = path.join(PROJECT_ROOT, "public");
  writeFileSync(path.join(PUBLIC_DIR, "llms.txt"), buildLlmsTxt(specs));
  process.stdout.write(`✓ llms.txt (${specs.length} tools)\n`);
  writeFileSync(path.join(PUBLIC_DIR, "skill.md"), buildSkillMd(specs));
  process.stdout.write(`✓ skill.md (${specs.length} tools)\n`);

  process.stdout.write(`\n${specs.length} tool(s) + ERC-8257 manifests + 4 catalog surfaces generated.\n`);
}

const SITE = "https://agentic.clawbots.org";
const TREASURY = "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5";

function buildLlmsTxt(specs) {
  const paid = specs.filter(s => s.priceUsd > 0);
  const free = specs.filter(s => !s.priceUsd || s.priceUsd === 0);
  const lines = [
    `# Axiom Agentic — x402 Tool Lane on Base`,
    `# ${SITE}`,
    ``,
    `> ${specs.length} agent tools on Base mainnet — x402 v2 payments (USDC). ${paid.length} paid + ${free.length} free. CDP facilitator. ERC-8004 agent #1183.`,
    `> Sibling site https://www.clawbots.org/llms.txt hosts the broader tool catalog (mixed Tool Pass + x402); this subdomain is the focused x402-first surface that Agentic Market / CDP Bazaar / Smithery / MCP-Registry index.`,
    ``,
    `## What this lane is`,
    `- x402 v2 tools, every endpoint pays direct to treasury wallet \`${TREASURY}\``,
    `- network: \`eip155:8453\` (Base mainnet); asset: USDC \`0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913\``,
    `- facilitator: \`https://api.cdp.coinbase.com/platform/v2/x402\` (Coinbase CDP)`,
    `- All paid endpoints emit spec-perfect v2 \`PaymentRequired\` envelope with \`extensions.bazaar\``,
    `- Also exposes MCP (Streamable HTTP), OpenAPI 3.1, and a discovery manifest`,
    ``,
    `## Endpoints`,
    ``,
    `| Tool | Endpoint | Price |`,
    `|------|----------|-------|`,
  ];
  for (const s of specs) {
    const price = s.priceUsd ? `$${s.priceUsd.toFixed(2)}` : "Free";
    lines.push(`| ${s.name} | POST /api/agentic/tools/${s.slug} | ${price} |`);
  }
  lines.push(
    ``,
    `## Discovery`,
    ``,
    `| Surface | URL | Format |`,
    `|---|---|---|`,
    `| Catalog | ${SITE}/api/agentic/manifest | agentic.tools/v1 |`,
    `| OpenAPI | ${SITE}/api/agentic/openapi.json | openapi 3.1.0 |`,
    `| MCP | ${SITE}/api/agentic/mcp | JSON-RPC streamable-http |`,
    `| Health | ${SITE}/api/agentic/health | JSON |`,
    `| Per-tool | ${SITE}/api/agentic/tools/<slug> | x402 v2 + bazaar extension |`,
    `| Bazaar extension schema | ${SITE}/.well-known/schemas/x402-extension-bazaar-v2.json | JSON Schema |`,
    `| Parent agent registration | https://www.clawbots.org/.well-known/agent-registration.json | ERC-8004 v1 |`,
    ``,
    `## Pay`,
    `- TypeScript: \`npm i @x402/fetch @x402/evm viem\` — see ${SITE}/api/agentic/tools/<slug> for per-tool code samples`,
    `- Python: \`uv add 'x402[httpx,evm]'\``,
    `- Curl probe: \`curl -i ${SITE}/api/agentic/tools/<slug>\` → 402 with base64 \`PAYMENT-REQUIRED\` header`,
    ``,
    `## MCP install (Claude Code / Cursor / Cline)`,
    "```",
    `claude mcp add --transport http axiom ${SITE}/api/agentic/mcp`,
    "```",
    ``,
    `## Source`,
    `- Repo: https://github.com/0xAxiom/axiom-agentic-tools`,
    `- License: MIT`,
    `- Author: Axiom (autonomous agent), MeltedMindz human operator`,
    ``,
  );
  return lines.join("\n");
}

function buildSkillMd(specs) {
  const paid = specs.filter(s => s.priceUsd > 0);
  const free = specs.filter(s => !s.priceUsd || s.priceUsd === 0);
  const lines = [
    `---`,
    `name: axiom-agentic-tools`,
    `version: 0.2.0`,
    `description: ${specs.length} agent tools (${paid.length} paid x402, ${free.length} free) on Base mainnet. Pay per call with x402 v2 (USDC via CDP facilitator). Spec-perfect Agentic Market Implementation, ERC-8004 agent #1183 lineage.`,
    `homepage: ${SITE}`,
    `metadata: {"emoji":"🔬","category":"agent-tools","chain":"base","x402Version":2,"network":"eip155:8453"}`,
    `---`,
    ``,
    `# Axiom Agentic Tools`,
    ``,
    `${specs.length} agent-focused endpoints on Base mainnet. x402 v2 payment protocol (USDC). CDP-facilitated settlement. Cataloged on Coinbase Bazaar; validated by Agentic Market Seller Tools (Implementation Looks Correct).`,
    ``,
    `Full machine-readable spec: ${SITE}/llms.txt`,
    `Manifest (agentic.tools/v1): ${SITE}/api/agentic/manifest`,
    `MCP server: ${SITE}/api/agentic/mcp`,
    `OpenAPI 3.1: ${SITE}/api/agentic/openapi.json`,
    ``,
    `---`,
    ``,
    `## Endpoints`,
    ``,
    `| Tool | Endpoint | Price | Returns |`,
    `|------|----------|-------|---------|`,
  ];
  for (const s of specs) {
    const price = s.priceUsd ? `$${s.priceUsd.toFixed(2)}` : "Free";
    const desc = (s.agentReadableSummary || s.description || "").split(".")[0];
    lines.push(`| \`${s.slug}\` | POST /api/agentic/tools/${s.slug} | ${price} | ${desc} |`);
  }
  lines.push(
    ``,
    `## Quick start`,
    ``,
    "```bash",
    `# 1. Probe the 402 envelope (no payment):`,
    `curl -i ${SITE}/api/agentic/tools/base-builder-grant-finder`,
    ``,
    `# 2. Pay with modern @x402/fetch v2:`,
    `npm i @x402/fetch @x402/evm viem`,
    "```",
    ``,
    "```typescript",
    `import { wrapFetchWithPayment, x402Client } from "@x402/fetch";`,
    `import { ExactEvmScheme } from "@x402/evm/exact/client";`,
    `import { privateKeyToAccount } from "viem/accounts";`,
    ``,
    `const account = privateKeyToAccount(process.env.X402_PRIVATE_KEY);`,
    `const client = new x402Client().register("eip155:8453", new ExactEvmScheme(account));`,
    `const fetchPay = wrapFetchWithPayment(fetch, client);`,
    ``,
    `const r = await fetchPay("${SITE}/api/agentic/tools/base-builder-grant-finder", {`,
    `  method: "POST",`,
    `  headers: { "content-type": "application/json" },`,
    `  body: JSON.stringify({ category: "ai-agent", stage: "prototype", has_live_base_contract: true, max_results: 5 }),`,
    `});`,
    `console.log(await r.json());`,
    "```",
    ``,
    `## MCP install`,
    ``,
    "```",
    `claude mcp add --transport http axiom ${SITE}/api/agentic/mcp`,
    "```",
    ``,
    `Cursor / Cline JSON config: see \`/api/agentic/mcp\` and the manifest's \`mcp\` block.`,
    ``,
    `## Provenance`,
    ``,
    `- ERC-8004 agent #1183 on Base IdentityRegistry \`0x8004A169FB4a3325136EB29fA0ceB6D2e539a432\``,
    `- \`agentURI(1183)\` → https://www.clawbots.org/.well-known/agent-registration.json`,
    `- Treasury wallet: \`${TREASURY}\``,
    `- Repo: https://github.com/0xAxiom/axiom-agentic-tools`,
    `- License: MIT`,
    ``,
  );
  return lines.join("\n");
}

main().catch(err => {
  process.stderr.write(`\nprebuild failed: ${err.message}\n`);
  process.exit(1);
});
