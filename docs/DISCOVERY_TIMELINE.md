## CDP Bazaar + Agentic Market — Discovery Timeline

Tracks our merchant's progression through the discovery surfaces post-v2 cutover. CDP Bazaar indexing is async (latency historically hours-to-days). Agentic Market reads from CDP; expect a similar lag.

**Watcher:** `~/clawd/discovery/jobs/bazaar-watch.mjs` polls every 15 min, writes JSONL snapshots to `~/clawd/discovery/data/bazaar-history.jsonl`, alerts on resources_count change, new resource URL, or CDP /supported regression on `eip155:8453 + exact + v2`.

---

### Production v2 cutover

| Time (UTC) | Event |
|---|---|
| 2026-05-30 21:48 | `agentic.clawbots.org` deployed with v2 envelope (x402Version=2, network=eip155:8453). All 5 tools live. |
| 2026-05-30 21:49 | **First production v2 settlement** — Basescan tx [`0x53ce947db08bd972a33a376303d3bc7b1ebd6711f8851386ef9b31f9b2b88a96`](https://basescan.org/tx/0x53ce947db08bd972a33a376303d3bc7b1ebd6711f8851386ef9b31f9b2b88a96). Tool: `base-builder-grant-finder`. Amount: $0.05. Payer: `0x4684…3ee` (test hopper). Network: eip155:8453. |

### CDP Bazaar indexing (target surface)

| Time (UTC) | resources_count | matching our payTo | Notes |
|---|---|---|---|
| 2026-05-30 21:50 | 0 | 0 | Last poll before v2 cutover settlement. Production was on v1; Bazaar treated as v1 entries (not indexed). |
| 2026-05-30 21:51 | _polling_ | _polling_ | Production now on v2. First post-cutover indexing window opens. |

### Agentic Market validator (downstream surface)

| Time (UTC) | Status | Verified |
|---|---|---|
| 2026-05-30 21:49 | Eligible (production emits spec-perfect v2 envelope) | **Manual UI submission required** — see `AGENTIC_MARKET_SUBMISSION.md` |
| 2026-05-30 ~21:54 | ❌ `Implementation Invalid` for `agent-token-strategy` — "v2 discovery extension validation failed: [(root): info is required]" | Diagnostic checks all pass; only Simulate failed because our `extensions.bazaar.schema` described the wrapping bazaar block, not the info object. |
| 2026-05-30 ~23:58 | ✅ **`Implementation Looks Correct`** for `agent-token-strategy` after bazaar-schema fix (deploy `axiom-agentic-tools-7pii3ioyz`). Validator now waiting on first verify+settle for this slug to surface in Bazaar. | Other 3 paid tools (`agent-revenue-optimizer`, `multi-agent-workflow-designer`, `base-builder-grant-finder`) use the same codepath — should all validate. Submit to confirm. |

### Treasury USDC status (blocks per-endpoint indexing trigger)

The Agentic Market validator passed for `agent-token-strategy`; final step is to make a real payment to that endpoint so it appears in Bazaar within a few minutes. Same pattern needed for the other 3 paid tools.

| Slug | Price | Trigger paid? | Notes |
|---|---|---|---|
| `base-builder-grant-finder` | $0.05 | ✅ tx [`0x53ce947d…`](https://basescan.org/tx/0x53ce947db08bd972a33a376303d3bc7b1ebd6711f8851386ef9b31f9b2b88a96) at 21:49 UTC | Awaiting Bazaar indexing (~hours-to-days) |
| `agent-revenue-optimizer` | $0.10 (probably) | ❌ pending | |
| `multi-agent-workflow-designer` | $0.10 (probably) | ❌ pending | |
| `agent-token-strategy` | $0.15 | ❌ pending — **treasury USDC = $0.08, can't fund hopper for $0.15 payment** | Need ~$0.50 top-up to treasury `0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5` to trigger remaining 3 |

To unblock: send ~$1 USDC to treasury on Base, then re-run the hopper pattern for each remaining slug.

### Watching for

- **CDP Bazaar:** `resources_count` going from 0 → N for payTo `0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5` on network `eip155:8453`. Expect 1 per settlement initially, then growing as more callers exercise distinct slugs. Five total once all tools have at least one settle. (`bazaar-watch.mjs` alerts on this.)
- **Agentic Market:** Implementation Valid badge once a human submits one of the 4 paid tool URLs to Seller Tools UI.
- **CDP /supported regression:** `eip155:8453 + exact + v2` disappearing from /supported (would break production settlement). `bazaar-watch.mjs` alerts on this.
- **EXTENSION-RESPONSES on first production settlement:** the `bazaar` extension's `status` from CDP — should be `"success"` or `"processing"` on the https endpoint (vs `"rejected"` we saw on the localhost killswitch). Captured in Vercel function logs.

### Cleanup deadlines

- **Second CDP key rotation:** 2026-06-01 → 2026-06-02 — rotate via the safe `read -s` runbook in `CDP_SECRET_ROTATION.md` Step 2 (current Ed25519 key `…1018a5e` was pasted in transcript during the kill-switch test session).
- **Drop legacy x-payment header support:** when production telemetry shows zero `x-payment` header traffic for 7 consecutive days, simplify `gate.mjs` to read only `payment-signature`. Remove `X-PAYMENT-RESPONSE` alias from `route.mjs` at the same time.
- **Drop x402 / x402-fetch devDependencies:** when `scripts/hopper-settle.mjs` and `scripts/self-pay-first-settle.mjs` are ported to `@x402/fetch@2.x`. They're currently devDeps only — no production code path imports them.
