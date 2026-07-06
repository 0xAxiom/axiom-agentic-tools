#!/usr/bin/env node
/**
 * In-process smoke against the registry. No Vercel server needed.
 *
 * For each tool:
 *   1. invoke with the spec.examples[0].input
 *   2. assert HTTP 402 (no X-PAYMENT header)
 *   3. assert the 402 body is a valid x402 envelope with bazaar.discoverable
 *   4. invoke with deliberately invalid input
 *   5. assert HTTP 400 with code='bad_input' (BEFORE the 402)
 *
 * Does NOT exercise the handler — that requires a paid call.
 */

import { list, invoke } from "../api/_lib/registry.mjs";

const failures = [];
function fail(label, msg) { failures.push({ label, msg }); }
function ok(label) { process.stdout.write(`✓ ${label}\n`); }

async function main() {
  const specs = await list();
  process.stdout.write(`testing ${specs.length} tools in-process\n`);

  for (const spec of specs) {
    const example = spec.examples?.[0]?.input;
    if (!example) {
      fail(spec.slug, "no examples[0].input");
      continue;
    }

    // 1. Valid input behavior depends on price tier:
    //    - paid tools (priceUsd > 0): expect 402 envelope
    //    - free tools (priceUsd === 0): no payment required; we don't invoke
    //      the handler here (it would actually do real work), just confirm
    //      the manifest carries the free tier marker.
    if (spec.priceUsd === 0) {
      if (spec.marketplace?.freeTier?.enabled !== true) {
        fail(spec.slug, "priceUsd:0 tool missing marketplace.freeTier.enabled:true");
      } else {
        ok(`${spec.slug} free tier declared`);
      }
    } else {
      const paymentRequired = await invoke(spec.slug, example, {});
      if (paymentRequired.status !== 402) {
        fail(spec.slug, `expected 402 on unpaid call, got ${paymentRequired.status} body=${JSON.stringify(paymentRequired.body).slice(0,200)}`);
      } else {
        const body = paymentRequired.body;
        if (body?.x402Version !== 2) fail(spec.slug, "x402Version != 2");
        if (typeof body?.resource !== "object" || !body.resource?.url) fail(spec.slug, "top-level resource{} missing or url empty");
        if (!Array.isArray(body?.accepts) || body.accepts.length === 0) fail(spec.slug, "accepts[] empty");
        else {
          const a = body.accepts[0];
          if (a.scheme !== "exact") fail(spec.slug, `scheme=${a.scheme}`);
          if (a.network !== "eip155:8453") fail(spec.slug, `network=${a.network}`);
          if (typeof a.amount !== "string") fail(spec.slug, "amount missing or not string");
          if ("maxAmountRequired" in a) fail(spec.slug, "v1 maxAmountRequired must be absent");
          if (a.asset !== "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913") fail(spec.slug, `asset=${a.asset}`);
          if (a.payTo !== spec.x402.payTo) fail(spec.slug, `payTo drift`);
          if (a.extra?.name !== "USD Coin" || a.extra?.version !== "2") fail(spec.slug, `extra=${JSON.stringify(a.extra)}`);
          if (a.extensions?.bazaar) fail(spec.slug, "bazaar extension must be top-level, not accept-level");
          if (body.extensions?.bazaar?.discoverable !== true) fail(spec.slug, "bazaar.discoverable !== true");
        }
        ok(`${spec.slug} 402 envelope conformant`);
      }
    }

    // 2. Garbage input → 400 (BEFORE 402 / before any tier branch)
    const garbage = { __invalid_marker__: true };
    const badInput = await invoke(spec.slug, garbage, {});
    if (badInput.status !== 400) {
      fail(spec.slug, `expected 400 on invalid input, got ${badInput.status}`);
    } else if (badInput.body?.code !== "bad_input") {
      fail(spec.slug, `400 code=${badInput.body?.code}, want bad_input`);
    } else if (!Array.isArray(badInput.body.fieldErrors) || badInput.body.fieldErrors.length === 0) {
      fail(spec.slug, "400 missing fieldErrors[]");
    } else {
      ok(`${spec.slug} 400 before 402 with fieldErrors`);
    }
  }

  // Unknown slug → 404
  const notFound = await invoke("__nope__", {}, {});
  if (notFound.status !== 404 || notFound.body?.code !== "not_found") {
    fail("unknown-slug", `expected 404 not_found, got ${notFound.status} code=${notFound.body?.code}`);
  } else {
    ok("unknown slug → 404 not_found");
  }

  if (failures.length === 0) {
    process.stdout.write(`\n✓ all ${specs.length} tool invariants passed\n`);
    return;
  }
  process.stderr.write(`\n✗ ${failures.length} failure(s):\n`);
  for (const f of failures) process.stderr.write(`  [${f.label}] ${f.msg}\n`);
  process.exit(1);
}

main().catch(err => {
  process.stderr.write(`inprocess test failed: ${err.message}\n${err.stack}\n`);
  process.exit(1);
});
