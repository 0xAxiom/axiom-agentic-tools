#!/usr/bin/env node
/**
 * scripts/report.mjs — Daily / weekly / monthly adoption report.
 *
 * Three data sources, each authoritative for different metrics:
 *   1. /api/agentic/stats   — current in-memory counter (lossy at cold start)
 *   2. Basescan tokentx     — durable USDC Transfer events to payTo (revenue truth)
 *   3. public/.well-known/agentic/settlements.json — per-slug attribution
 *
 * Usage:
 *   node scripts/report.mjs                # human + json to stdout
 *   node scripts/report.mjs --json         # json only (for cron / piping)
 *   BASE=... PAY_TO=... node scripts/report.mjs
 *
 * Exit codes:
 *   0  ok
 *   1  upstream error (Basescan, agentic.clawbots.org)
 */

import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");

const BASE = (process.env.BASE || "https://agentic.clawbots.org").replace(/\/$/, "");
const PAY_TO = process.env.PAY_TO || "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5";
const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const LEDGER_PATH = path.join(PROJECT_ROOT, "public/.well-known/agentic/settlements.json");

const jsonOnly = process.argv.includes("--json");

const WINDOWS = {
  "24h": 86_400,
  "7d":  604_800,
  "30d": 2_592_000,
};

async function fetchJson(url, { timeoutMs = 10_000 } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { accept: "application/json" } });
    return { status: r.status, body: await r.json() };
  } catch (err) {
    return { status: 0, body: null, error: err.message };
  } finally {
    clearTimeout(t);
  }
}

async function getStats() {
  const r = await fetchJson(`${BASE}/api/agentic/stats`);
  if (r.status !== 200) return { error: r.error || `stats HTTP ${r.status}` };
  return r.body;
}

/**
 * Basescan tokentx API returns ERC-20 transfer events filtered by contract +
 * address. We hit the public endpoint (no key required for low-volume reads).
 * Each event: { from, to, value, timeStamp, hash }.
 */
async function getUsdcTransfers() {
  const url = `https://api.basescan.org/api?module=account&action=tokentx`
    + `&contractaddress=${USDC_BASE}`
    + `&address=${PAY_TO}`
    + `&startblock=0&endblock=99999999&sort=desc`;
  const r = await fetchJson(url, { timeoutMs: 15_000 });
  if (r.status !== 200) return { error: r.error || `basescan HTTP ${r.status}` };
  const result = Array.isArray(r.body?.result) ? r.body.result : [];
  // Keep only INCOMING transfers (to == PAY_TO).
  return result
    .filter(t => (t.to || "").toLowerCase() === PAY_TO.toLowerCase())
    .map(t => ({
      from: (t.from || "").toLowerCase(),
      hash: t.hash,
      ts: Number(t.timeStamp) * 1000,
      amount_usdc: Number(t.value) / 1e6,
    }));
}

function readLedger() {
  if (!existsSync(LEDGER_PATH)) return [];
  try {
    const j = JSON.parse(readFileSync(LEDGER_PATH, "utf8"));
    return Array.isArray(j) ? j : [];
  } catch { return []; }
}

function windowAgg(transfers, ledger, windowSec, nowMs) {
  const cutoff = nowMs - windowSec * 1_000;
  const inWindow = transfers.filter(t => t.ts >= cutoff);
  const payers = new Set(inWindow.map(t => t.from));
  const revenue = inWindow.reduce((s, t) => s + t.amount_usdc, 0);

  // Per-payer counts.
  const perPayer = new Map();
  for (const t of inWindow) {
    perPayer.set(t.from, (perPayer.get(t.from) || 0) + 1);
  }
  const topPayers = [...perPayer.entries()]
    .map(([addr, count]) => ({ addr, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  // Per-slug attribution from ledger.
  const slugCounts = {};
  for (const e of ledger) {
    if (!e.ts) continue;
    const ts = Date.parse(e.ts);
    if (Number.isFinite(ts) && ts >= cutoff && e.slug) {
      slugCounts[e.slug] = (slugCounts[e.slug] || 0) + 1;
    }
  }
  const topTools = Object.entries(slugCounts)
    .map(([slug, count]) => ({ slug, count }))
    .sort((a, b) => b.count - a.count);

  return {
    settles: inWindow.length,
    unique_payers: payers.size,
    revenue_usdc: Math.round(revenue * 1_000_000) / 1_000_000,
    top_payers: topPayers,
    top_tools_from_ledger: topTools,
  };
}

function repeatPayerRate(transfers) {
  const perPayer = new Map();
  for (const t of transfers) perPayer.set(t.from, (perPayer.get(t.from) || 0) + 1);
  const total = perPayer.size;
  const repeat = [...perPayer.values()].filter(c => c >= 2).length;
  return { total_unique_payers: total, repeat_payers: repeat, repeat_rate_pct: total > 0 ? Math.round((repeat / total) * 1_000) / 10 : 0 };
}

async function main() {
  const nowMs = Date.now();
  const reportedAt = new Date(nowMs).toISOString();
  const stats = await getStats();
  const transfers = await getUsdcTransfers();
  const ledger = readLedger();

  if (Array.isArray(transfers) === false) {
    // transfers is an error obj
    if (jsonOnly) {
      process.stdout.write(JSON.stringify({ ok: false, error: transfers.error, reported_at: reportedAt }, null, 2) + "\n");
    } else {
      process.stderr.write(`✗ basescan: ${transfers.error}\n`);
    }
    process.exit(1);
  }

  const windows = {};
  for (const [name, sec] of Object.entries(WINDOWS)) {
    windows[name] = windowAgg(transfers, ledger, sec, nowMs);
  }

  const lifetime = {
    total_settles: transfers.length,
    total_revenue_usdc: Math.round(transfers.reduce((s, t) => s + t.amount_usdc, 0) * 1_000_000) / 1_000_000,
    ...repeatPayerRate(transfers),
    first_settle_at: transfers.length > 0 ? new Date(transfers[transfers.length - 1].ts).toISOString() : null,
    last_settle_at: transfers.length > 0 ? new Date(transfers[0].ts).toISOString() : null,
  };

  const report = {
    reported_at: reportedAt,
    pay_to: PAY_TO,
    server: {
      base: BASE,
      stats_started_at: stats?.started_at || null,
      stats_totals: stats?.totals || null,
      stats_per_tool: stats?.per_tool || null,
      stats_error: stats?.error || null,
    },
    lifetime,
    windows,
    note: "Basescan tokentx is the durable revenue source. /api/agentic/stats is per-instance and resets on cold start.",
  };

  if (jsonOnly) {
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
    return;
  }

  // Human summary.
  const fmt = n => (typeof n === "number" ? n.toFixed(4) : "n/a");
  process.stdout.write(`\nAxiom Agentic Tools — ${reportedAt}\n`);
  process.stdout.write(`payTo: ${PAY_TO}\n\n`);
  process.stdout.write(`LIFETIME ON-CHAIN:\n`);
  process.stdout.write(`  settles                : ${lifetime.total_settles}\n`);
  process.stdout.write(`  revenue                : $${fmt(lifetime.total_revenue_usdc)} USDC\n`);
  process.stdout.write(`  unique payers          : ${lifetime.total_unique_payers}\n`);
  process.stdout.write(`  repeat payers          : ${lifetime.repeat_payers} (${lifetime.repeat_rate_pct}%)\n`);
  process.stdout.write(`  first / last settle    : ${lifetime.first_settle_at || "(no settles yet)"} / ${lifetime.last_settle_at || "n/a"}\n\n`);
  for (const [name, w] of Object.entries(windows)) {
    process.stdout.write(`WINDOW ${name}:\n`);
    process.stdout.write(`  settles                : ${w.settles}\n`);
    process.stdout.write(`  revenue                : $${fmt(w.revenue_usdc)} USDC\n`);
    process.stdout.write(`  unique payers          : ${w.unique_payers}\n`);
    if (w.top_tools_from_ledger.length > 0) {
      process.stdout.write(`  top tools (ledger)     : ${w.top_tools_from_ledger.map(t => `${t.slug}(${t.count})`).join(", ")}\n`);
    }
    if (w.top_payers.length > 0) {
      process.stdout.write(`  top payers             : ${w.top_payers.map(p => `${p.addr.slice(0, 10)}…(${p.count})`).join(", ")}\n`);
    }
    process.stdout.write("\n");
  }
  process.stdout.write(`SERVER (in-memory, lossy):\n`);
  if (stats?.error) {
    process.stdout.write(`  stats error: ${stats.error}\n`);
  } else if (stats?.totals) {
    process.stdout.write(`  started_at  : ${stats.started_at}\n`);
    process.stdout.write(`  totals      : all=${stats.totals.all} paid=${stats.totals.paid} free=${stats.totals.free} preview=${stats.totals.preview}\n`);
  }
}

main().catch(err => { process.stderr.write(`unexpected: ${err.message}\n`); process.exit(2); });
