#!/usr/bin/env node
/**
 * scripts/check-bazaar-indexing.mjs
 *
 * Polls CDP Bazaar discovery endpoints to verify indexing state. Public,
 * unauthenticated. Safe to run at any time. Designed to be cron'd after a
 * first settle to detect when the ~6h indexer crawl picks us up.
 *
 *   node scripts/check-bazaar-indexing.mjs
 */

const PAY_TO = "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5";
const BAZAAR = "https://api.cdp.coinbase.com/platform/v2/x402";

const SEARCH_QUERIES = [
  "x402 audit",
  "agent workflow",
  "token strategy",
  "repo health",
  "base grant",
];

async function getJson(url) {
  const r = await fetch(url, { headers: { accept: "application/json" } });
  const j = await r.json();
  return { status: r.status, body: j };
}

async function main() {
  process.stdout.write(`==> CDP Bazaar indexing check\n`);
  process.stdout.write(`    payTo: ${PAY_TO}\n\n`);

  const merchant = await getJson(`${BAZAAR}/discovery/merchant?payTo=${PAY_TO}`);
  process.stdout.write(`merchant?payTo=${PAY_TO.slice(0, 10)}…  HTTP ${merchant.status}\n`);
  const total = merchant.body?.pagination?.total ?? 0;
  process.stdout.write(`  total indexed resources : ${total}\n`);
  if (Array.isArray(merchant.body?.resources)) {
    for (const r of merchant.body.resources.slice(0, 20)) {
      process.stdout.write(`    - ${r.url || r.resource || "(unknown)"}\n`);
    }
  }

  process.stdout.write(`\nsearch ranking by keyword:\n`);
  for (const q of SEARCH_QUERIES) {
    const url = `${BAZAAR}/discovery/search?query=${encodeURIComponent(q)}&network=eip155:8453`;
    const r = await getJson(url);
    const hits = Array.isArray(r.body?.resources) ? r.body.resources : [];
    const ourHit = hits.findIndex(h =>
      (h.url || "").includes("agentic.clawbots.org") ||
      (h.payTo || "").toLowerCase() === PAY_TO.toLowerCase()
    );
    const rank = ourHit >= 0 ? `#${ourHit + 1}/${hits.length}` : `not in top ${hits.length || "?"}`;
    process.stdout.write(`  "${q}" : ${rank}\n`);
  }

  if (total === 0) {
    process.stdout.write(`\n  → CDP has not yet indexed any agentic.clawbots.org resource.\n`);
    process.stdout.write(`    Trigger by running scripts/self-pay-first-settle.mjs (requires operator wallet).\n`);
    process.exit(1);
  }
  process.stdout.write(`\n✓ indexed — ${total} resource(s) live on Bazaar/agentic.market\n`);
}

main().catch(err => { process.stderr.write(`\n✗ ${err.message}\n`); process.exit(2); });
