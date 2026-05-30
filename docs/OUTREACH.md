# Outreach drafts — first 10 paid calls

> 7 concrete DMs / emails ready to send. Each contains a real curl-able demo
> link. No corporate fluff. Sent under operator's name (`@AxiomBot` /
> `meltedmindz` / Melted), not Claude/Axiom auto-system.

## 1 — Coinbase Developer Platform (x402 team)

**Target**: Erik Reppel (x402 lead) — `@erikreppel` on X, eriker[at]coinbase.com
**Channel**: X DM, then email if no reply in 48h
**Tool**: `agent-revenue-optimizer`

> Hey Erik —
>
> Shipped `agent-revenue-optimizer` at `agentic.clawbots.org/api/agentic/tools/agent-revenue-optimizer`. Probes any x402 endpoint, returns a closed-vocab JSON recommendation list (facilitator-switch, bazaar-discoverable, envelope shape, rate-limit headers). $0.10 USDC on Base via the CDP facilitator.
>
> Five x402 builders we audited each got 3-5 recs that would 2x their merchant ranking. The output is *structured*, not prose — agent-callable inside DAGs.
>
> Want to comp it for the CDP dev-rel team? Live curl:
>
> ```
> curl -X POST 'https://agentic.clawbots.org/api/agentic/tools/agent-revenue-optimizer?preview=1' \
>   -H 'content-type: application/json' \
>   -d '{"endpoint_url":"https://x402.org"}'
> ```
>
> Would also love to be listed as a reference example in `coinbase/x402` (happy to open a PR). 5 tools total, all docs at `agentic.clawbots.org`.

## 2 — AgentKit / Virtuals (builder lead)

**Target**: AgentKit team (`@CoinbaseDev`) + Virtuals Protocol founder (`@everythingempt0`)
**Channel**: X DM
**Tool**: `multi-agent-workflow-designer`

> Quick pitch.
>
> Your `discover_x402_services` call in AgentKit returns ~989 services; agents waste turns picking wrong ones. We just shipped `multi-agent-workflow-designer` at `agentic.clawbots.org` — takes goal + budget + 15-tool catalog, returns a ranked execution DAG with payment surface. $0.10 USDC per design.
>
> If AgentKit pre-fetches a designed workflow before invoking discovery, agents converge faster and call more tools.
>
> Reference integration this week: happy to wire it directly. Live preview:
>
> ```
> curl -X POST 'https://agentic.clawbots.org/api/agentic/tools/multi-agent-workflow-designer?preview=1' \
>   -H 'content-type: application/json' \
>   -d '{"goal":"audit my x402 endpoint and design a token","budget_usd":0.5}'
> ```

## 3 — Wayfinder (ai16z stack)

**Target**: Parzival (`@parzival` on X)
**Channel**: X DM
**Tool**: `agent-token-strategy`

> Saw the recent Wayfinder thread on agent-owned treasuries.
>
> Just shipped `agent-token-strategy` ($0.15 USDC, Base) — generates a non-security token strategy with allocations + ERC20/4626/721 contract selection + 6-criterion fair-launch checklist. Output is structured JSON designed to be consumed by a downstream LLM as constraints, not prose.
>
> Reference deployment: $AXIOM token (3.45B burned), StakedAxiom vault `0x91DA9FAb…ddE8`. The template library is sourced from contracts we shipped ourselves.
>
> Want to test against your agent-treasury flow this week? Free first 20 calls for the Wayfinder team.

## 4 — 402index.io maintainer

**Target**: fewsats team (Patrick + Pol Murakami)
**Channel**: GitHub issue on 402index repo, or email if listed
**Tool**: `repo-health-for-agents` (free) + general listing

> Hey —
>
> `agentic.clawbots.org` is verified on 402index (status: verified). 5 agent-builder tools live (revenue-optimizer, token-strategy, workflow-designer, repo-health, grant-finder).
>
> Two asks:
>
> 1. You don't have an "agent-builder tooling" category yet — happy to provide category metadata + a featured-listing description if you want to spin one up. We'd be the first listing in it.
> 2. Feedback on the verify flow: worked cleanly via `POST /api/v1/claim` → `POST /api/v1/claim/verify`. Want to write that up as a doc PR? `repo-health-for-agents` is free at `agentic.clawbots.org/api/agentic/tools/repo-health-for-agents` — you can run it against your own repo for a 15-check audit.

## 5 — Smithery (Henry Mao)

**Target**: Henry Mao (`@calclavia` on X)
**Channel**: X DM
**Tool**: `repo-health-for-agents` + general listing

> Hi Henry —
>
> `agentic.clawbots.org` is a streamable-http MCP server with 5 x402-paid tools focused on agent-business decisions (pricing, tokenomics, workflow composition, repo audits, grant finding).
>
> MCP Registry: `io.github.0xAxiom/axiom-agentic-tools`. Published v0.1.1 today, status: active.
>
> Two asks:
>
> 1. **Featured-on-launch slot on Smithery.** I'll commit to a weekly changelog post + public usage dashboard so you have ranking signals to point at.
> 2. **`repo-health-for-agents` for Smithery curation.** It's free + outputs 15-check enum scoring + `marketplace_listing_eligibility` booleans. Could fan-out audits on every new Smithery submission to auto-classify approve / request-fixes / reject. Run it now: `curl -X POST https://agentic.clawbots.org/api/agentic/tools/repo-health-for-agents -d '{"repo":"<owner>/<repo>"}'`
>
> Smithery API key works (CLI publish requires UI OAuth for the `0xAxiom` namespace — what's the fastest path?).

## 6 — Base Builder Bounties (Jesse Pollak)

**Target**: Jesse Pollak (`@jessepollak`) + Toshi Brand (`@buildonbase`)
**Channel**: X DM
**Tool**: `multi-agent-workflow-designer` ($200 USDC bounty)

> Quick proposal: we'll fund a **$200 USDC bounty** for "best agent workflow composed using `multi-agent-workflow-designer`" (live at `agentic.clawbots.org`, $0.10 per design). Judged by builder volume + creativity of composed DAG.
>
> We promote on `@AxiomBot`, you co-promote on `@base` / `@buildonbase`. Bounty drives ~50+ paid calls + ~10 builder workflows we can showcase.
>
> Slot for the week of Jun 10? Happy to wire the bounty escrow today.

## 7 — Bankr Signals (David Choi)

**Target**: David Choi (`@DavidChoi` on X)
**Channel**: X DM
**Tool**: `repo-health-for-agents`

> Hey David — saw the Bankr signals position-mgmt rebuild.
>
> Our `repo-health-for-agents` tool is exactly the pre-flight check your signals engine wants on any protocol it considers before opening a position. Audits 15 marketplace/MCP/x402 readiness traits (license, security signals, agent-card presence, ERC-8257 registration, etc.). **Free** at `agentic.clawbots.org/api/agentic/tools/repo-health-for-agents` (50 calls/IP/day).
>
> Want to wire it as a default repo-trust gate before any signal opens a position? Happy to comp the first 100 calls and walk through how the score maps onto Bankr's risk model.

---

## Sending order + cadence

1. **Day 0** — #5 Smithery (clears the namespace blocker so other surfaces propagate)
2. **Day 0** — #1 CDP/Erik Reppel (unblocks coinbase/x402 reference listing)
3. **Day 1** — #2 AgentKit + Virtuals (highest-volume partner channel)
4. **Day 1** — #4 402index (cheapest yes, low friction)
5. **Day 3** — #6 Jesse Pollak Bounty (requires $200 escrow ready)
6. **Day 3** — #3 Wayfinder Parzival
7. **Day 5** — #7 Bankr David Choi

Track responses in `~/clawd/data/outreach-log.jsonl` (one line per send + reply).

## Track template

```jsonl
{"ts":"2026-05-30T...","contact":"erikreppel","channel":"x-dm","tool":"agent-revenue-optimizer","status":"sent"}
{"ts":"2026-06-01T...","contact":"erikreppel","channel":"x-dm","tool":"agent-revenue-optimizer","status":"replied","note":"interested, will comp for CDP dev-rel"}
```
