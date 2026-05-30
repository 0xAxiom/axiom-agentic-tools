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
import { buildManifest, buildSingleToolManifest } from "./_lib-manifest.mjs";
import { buildOpenApi } from "./_lib-openapi.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");
const TOOLS_DIR = path.join(PROJECT_ROOT, "tools");
const OUT_DIR = path.join(PROJECT_ROOT, "public/.well-known/agentic");
const TOOLS_OUT_DIR = path.join(OUT_DIR, "tools");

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
  }

  process.stdout.write(`\n${specs.length} tool(s) + 2 catalog surfaces generated.\n`);
}

main().catch(err => {
  process.stderr.write(`\nprebuild failed: ${err.message}\n`);
  process.exit(1);
});
