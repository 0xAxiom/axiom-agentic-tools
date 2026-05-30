# Discovery Watch — design + deployment

**Date:** 2026-05-30
**Lives at:** `~/clawd/discovery/` (workspace; not in this repo).
**Cron:** `~/.openclaw/cron/jobs.json` — 6 new entries with the prefix
`discovery-*`.

## What it does

A standalone subsystem that watches every surface where Axiom's discovery
identity matters. Polls each one on a fixed cadence, snapshots the result
to a JSON-lines history file, and sends a Telegram alert **only on a
meaningful change**. Each watcher is dead-simple: poll → diff → silent
unless something interesting happened.

## Surfaces and cadence

| Surface | Watcher | Cadence | Telegram? | Tracks |
|---|---|---|---|---|
| CDP Bazaar | `bazaar-watch.mjs` | every 15 min | yes | `resources_count`, indexed URLs, CDP `/supported` (alerts if `base` gains `x402Version:2` — resolves ROOT_CAUSE conflict) |
| agentic.market | `agentic-market-watch.mjs` | every 6 h | yes | search visibility for queries `axiom`, `mcp`, `x402`, `base`, `infrastructure`; direct domain probe |
| MCP Registry | `mcp-registry-watch.mjs` | daily 09:00 PT | yes | latest published version, icon presence, repository/website/mcp_remote integrity |
| Smithery | `smithery-watch.mjs` | daily 09:05 PT | yes | quality score, use_count, homepage/sourceCodeUrl population, icon |
| Wallet (USDC → treasury) | `wallet-watch.mjs` | hourly | yes | unique external payers (DEX swaps + bootstrap hopper excluded), repeat payers, 10/100/1000 paid-call milestones |
| Dashboard | `dashboard.mjs` | every 30 min | no (silent) | aggregates everything into `dashboard.json` + `DASHBOARD.md` |

## Alert examples

- `🚀 Bazaar resources_count 0 → 5 (+5)`
- `🎯 Bazaar newly indexed: /api/agentic/tools/agent-revenue-optimizer, /api/agentic/tools/agent-token-strategy (+3 more)`
- `🎉 CDP /supported now lists x402Version=2 for base — v1/v2 conflict resolvable; see ROOT_CAUSE.md path D`
- `🎯 agentic.market FIRST LISTING detected (1 query match)`
- `📦 MCP Registry version 0.1.6 → 0.1.15`
- `📈 Smithery score 64 → 97`
- `🔥 Smithery use_count 12 → 47`
- `💰 FIRST EXTERNAL WALLET detected — payer(s): 0x123…, 0x456…`
- `🔄 FIRST REPEAT WALLET detected — retention live`
- `🏆 100 paid calls milestone reached`
- `⚠️ Bazaar merchant endpoint failed (was OK): status=500`
- `⚠️ Smithery iconUrl disappeared`

## Deduplication / no-spam guarantees

- A watcher emits **zero output** when the new snapshot equals the previous
  one. Empty stdout = no Telegram message (the openclaw cron prompt
  enforces this — pure pass-through).
- Each watcher writes its snapshot to JSONL **before** computing the diff,
  so even silent runs build observable history.
- Baselines (first-ever snapshot) emit at most one short summary line, not
  a full diff.

## Files

```
~/clawd/discovery/
├── jobs/
│   ├── _lib.mjs                       shared: history read/append, safeFetch, timeline append, alert emit
│   ├── bazaar-watch.mjs               CDP merchant + /supported (every 15 min)
│   ├── agentic-market-watch.mjs       search visibility (every 6 h)
│   ├── mcp-registry-watch.mjs         latest version + metadata (daily 09:00 PT)
│   ├── smithery-watch.mjs             score + metadata (daily 09:05 PT)
│   ├── wallet-watch.mjs               on-chain USDC transfers (hourly)
│   └── dashboard.mjs                  aggregate to JSON + MD (every 30 min)
├── data/
│   ├── bazaar-history.jsonl           append-only snapshots
│   ├── agentic-market-history.jsonl
│   ├── mcp-registry-history.jsonl
│   ├── smithery-history.jsonl
│   └── wallet-history.jsonl
├── alerts/                            one .txt per emitted alert
├── dashboard.json                     latest aggregated snapshot
├── DASHBOARD.md                       human-readable dashboard
└── DISCOVERY_TIMELINE.md              append-only adoption history
```

## Openclaw cron registration

All 6 jobs registered in `~/.openclaw/cron/jobs.json` (pre-edit backup at
`jobs.json.bak-pre-discovery-watch-20260530-104227`). Each job is an
`agentTurn` whose prompt instructs the agent to pass through the script's
stdout verbatim with no commentary, so Telegram only receives the alert
text. Empty stdout → no Telegram message.

Job names + schedules:

```
*/15 * * * *   discovery-bazaar-watch          → telegram→2104116566
0 */6 * * *    discovery-agentic-market-watch  → telegram→2104116566
0 9 * * *      discovery-mcp-registry-watch    → telegram→2104116566
5 9 * * *      discovery-smithery-watch        → telegram→2104116566
0 * * * *      discovery-wallet-watch          → telegram→2104116566
*/30 * * * *   discovery-dashboard-refresh     → silent
```

All schedules use `America/Los_Angeles`.

## Telegram destination

Existing openclaw delivery convention: `to: "2104116566"` (matches the
daily-wrap and axiom-nest-time jobs). Each discovery cron uses
`delivery.mode: "announce", channel: "telegram"`. Bridge is the
ButlerAxiomBot route managed by openclaw gateway.

## Failure detection

Each watcher flips to `ok: false` on any endpoint failure. The diff logic
treats `prev.ok=true, now.ok=false` as a regression and emits a `⚠️` alert.
This catches:

- Bazaar merchant endpoint disappearing (CDP outage)
- agentic.market listing collapse
- Smithery score wipe
- MCP Registry deletion / unexpected metadata change
- USDC RPC failure (rare; multiple RPCs available via `BASE_RPC_URL`)

## Re-baseline protocol

If a watcher's history gets noisy from test runs:

```bash
> ~/clawd/discovery/data/<surface>-history.jsonl
node ~/clawd/discovery/jobs/<surface>-watch.mjs
```

The next run becomes the new baseline; subsequent runs are silent-on-no-change.

## Verifying it works

```bash
# 1. All 5 watchers should be silent right now
for s in bazaar agentic-market mcp-registry smithery wallet; do
  OUT=$(node ~/clawd/discovery/jobs/${s}-watch.mjs)
  [ -z "$OUT" ] && echo "✓ $s silent" || echo "✗ $s: $OUT"
done

# 2. Dashboard reads the latest baseline
node ~/clawd/discovery/jobs/dashboard.mjs
cat ~/clawd/discovery/dashboard.json | jq

# 3. Cron registration
jq '.jobs[] | select(.name | startswith("discovery-")) | {name, schedule: .schedule.expr}' ~/.openclaw/cron/jobs.json
```

## What happens next (without operator intervention)

| When | What | Trigger |
|---|---|---|
| Next 15 min | First scheduled `bazaar-watch` run | cron `*/15 * * * *` |
| Next 6h | First scheduled `agentic-market-watch` run | cron `0 */6 * * *` |
| Tomorrow 09:00 PT | First scheduled MCP Registry + Smithery runs | cron |
| Next hour | First scheduled `wallet-watch` | cron |
| When CDP indexes us | Bazaar watcher alerts `🚀 Bazaar resources_count 0 → N` | observed change |
| When an external wallet pays | Wallet watcher alerts `💰 FIRST EXTERNAL WALLET detected` | observed change |
| When the same wallet pays again | Wallet watcher alerts `🔄 FIRST REPEAT WALLET detected` | observed change |
| When CDP supports x402 v2 for base | Bazaar watcher alerts `🎉 CDP /supported now lists x402Version=2 for base` | observed change |

No further code is required for any of these — they fire automatically
the moment the polled surface state changes.
