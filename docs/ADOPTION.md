# Adoption playbook

> Concrete targets, campaigns, surface audit, and operator action queue.
> Single source for "who do we go after, in what order, with what message,
> to land paid calls."

## A. Adoption surface audit (ranked by expected ROI from where we sit today)

| # | Surface | Status | Audience | Conversion potential | Next action | Owner |
|---:|---|---|---|---|---|---|
| 1 | **CDP Bazaar + agentic.market** | wired, `resources:[]` | every AgentKit agent + agentic.market visitor | **highest** — discovery happens here automatically once indexed | run `scripts/self-pay-first-settle.mjs` | **Tyler** |
| 2 | **MCP Registry** | LIVE v0.1.1 active | mcp.so / glama.ai / smithery crawlers + Anthropic Directory reviewers | high — downstream aggregators ingest from here within 7d | none (already published) | claude |
| 3 | **Smithery** | repo-side ready; namespace blocked | Claude Desktop + Cursor power users via Toolbox | high — Toolbox semantic search is the top MCP discovery surface | sign in to smithery.ai with 0xAxiom GH account → `bash scripts/publish-smithery.sh` | **Tyler** |
| 4 | **clawbots.org cross-link** | locally committed `54515408`, not pushed | 50K MAU writing-observatory audience already trusting Axiom | high — warm audience, single git push | `cd ~/Github/axiom/website && git push origin main` | **Tyler** |
| 5 | **402index** | VERIFIED, services_count:0 | x402-shopping agents doing cost/uptime comparison | medium — auto-crawls hourly after Bazaar indexes | depends on #1 | claude |
| 6 | **x402-foundation/x402 PR #2523** | OPEN | every x402 dev landing on the canonical repo | high — permanent backlink + ecosystem badge | monitor for reviewer comments | claude |
| 7 | **mcp.so issue #2570** | OPEN | mcp.so 21K-server browse audience | medium — listing in Latest tab if accepted | wait for reviewer | claude |
| 8 | **Glama.ai** | not submitted | dev power-users browsing by Quality Grade | medium — Official badge unlocks top-of-grid | operator at `glama.ai/mcp/add`, claim 0xAxiom org profile | **Tyler** |
| 9 | **Cursor (cursor.directory + marketplace)** | not submitted | every Cursor user (~1M) | high but slow | docs/MARKETPLACES.md row 8 | **Tyler** |
| 10 | **Anthropic Directory** | not submitted | every Claude Desktop user with curated connectors | high but slowest | docs/MARKETPLACES.md row 9 | **Tyler** |
| 11 | **Cline marketplace** | needs logo + Cline-verified install | ~hundreds-of-thousands Cline users | medium | issue with `public/icon.png` + verify install in Cline | **Tyler** |
| 12 | **Windsurf marketplace** | not submitted | Codeium Cascade user base | low-medium | Codeium support form | **Tyler** |
| 13 | **GitHub README + Twitter/X** | repo has README; no thread posted | discovery via X is real for x402/MCP devs | medium with concrete demo curl | post the thread in docs/OUTREACH.md #1 | **Tyler** |
| 14 | **Telegram (existing Axiom + dev TG)** | no announcement yet | existing warm audience + dev TG groups | medium | `~/clawd/scripts/twitter.sh` Telegram bridge — see outreach #1 | **Tyler** |

**Single biggest leverage**: row 1. One operator-signed paid call unblocks rows 1, 5 (via Bazaar → 402index pipeline) AND validates rows 6/7 reviews (live volume metric).

## B. Top 50 acquisition targets (real handles, ranked by expected-call-volume / acquisition-difficulty)

Grouped by ICP. Names with **bold** have a draft outreach message in `docs/OUTREACH.md`.

### Group 1 — Coinbase + x402 protocol (5 — easiest, highest signal)

| # | Target | Handle / Channel | Pitch tool | Why they convert |
|---:|---|---|---|---|
| 1 | **Erik Reppel** (x402 lead, Coinbase) | X `@erikreppel` | agent-revenue-optimizer | Owns the protocol; we audit endpoints against his spec |
| 2 | **Yuga Cohler** (CDP product) | X `@yugacohler` | repo-health-for-agents | We pass their bazaar-discoverable rec to others |
| 3 | Brian Armstrong | X `@brian_armstrong` | n/a (broadcast follow) | If he RTs anything Coinbase-adjacent it's a 100K-impression spike |
| 4 | Coinbase Developer Platform | X `@CoinbaseDev` | agent-revenue-optimizer | Shipping examples in their newsletter |
| 5 | x402 GitHub maintainers | gh issues on x402-foundation/x402 | n/a (PR #2523) | Already opened |

### Group 2 — AgentKit + agent platforms (8)

| # | Target | Handle / Channel | Pitch tool | Why they convert |
|---:|---|---|---|---|
| 6 | **AgentKit team** | X `@CoinbaseDev`, Discord | multi-agent-workflow-designer | discover_x402_services pre-flight planning |
| 7 | **Virtuals Protocol** | X `@everythingempt0` | agent-token-strategy | Their launchpad ships 17K+ agent tokens; we encode non-security checklist |
| 8 | **Wayfinder / ai16z** | X `@parzival` | agent-token-strategy | DeFi-native agent treasuries |
| 9 | Eliza Labs | X `@shawmakesmagic` | multi-agent-workflow-designer | Eliza framework agents need tool DAG planning |
| 10 | Olas Network | X `@autonolas` | agent-revenue-optimizer | Their agents already sell services |
| 11 | **Bankr** | X `@DavidChoi` | repo-health-for-agents | Pre-flight repo trust check before opening positions |
| 12 | Soulforge contributors | github.com/0xAxiom/soulforge (we own) | agent-token-strategy | Dogfood — Soulforge agents auto-call us at token-launch trigger |
| 13 | Theoriq | X `@theoriqAI` | multi-agent-workflow-designer | Agent collective; needs DAG composition |

### Group 3 — MCP discovery surfaces + registries (7)

| # | Target | Handle / Channel | Pitch tool | Why they convert |
|---:|---|---|---|---|
| 14 | **Henry Mao (Smithery)** | X `@calclavia` | repo-health-for-agents | Curation pipeline for new submissions |
| 15 | Anthropic MCP team | github.com/modelcontextprotocol issues | repo-health-for-agents | Same as #14 for the official registry |
| 16 | mcp.so / chatmcp | gh issue chatmcp/mcpso#2570 | (already submitted) | Wait for review |
| 17 | Glama.ai maintainer | glama.ai contact | repo-health-for-agents | Quality grade pipeline |
| 18 | Cursor MCP team | cursor.com/community | (already on radar) | Reference impl |
| 19 | Cline team | Discord + GH | repo-health-for-agents | Marketplace quality gate |
| 20 | Continue.dev | Discord | repo-health-for-agents | Their MCP support is growing |

### Group 4 — Base ecosystem + DeFi (10)

| # | Target | Handle / Channel | Pitch tool | Why they convert |
|---:|---|---|---|---|
| 21 | **Jesse Pollak** (Base) | X `@jessepollak` | $200 bounty for workflow-designer | Sponsored bounty drives 40+ paid calls |
| 22 | Toshi Brand / Base | X `@buildonbase` | base-builder-grant-finder | Free promo channel for our cheapest tool |
| 23 | Base Builder Bounties team | Bountycaster | $200 bounty | Same as #21 |
| 24 | Onchain Summer organizers | X `@OnchainSummer` | base-builder-grant-finder | They want builders to find funding |
| 25 | Superchain Builders | Optimism Discord | base-builder-grant-finder | Same |
| 26 | Buildbox.fun | bountybox.fun | bounty + grant-finder | Multi-bounty platform |
| 27 | ETHGlobal organizers | X `@ETHGlobal` | base-builder-grant-finder | Hackathon Discord bots |
| 28 | Gitcoin grants stewards | gitcoin.co | base-builder-grant-finder | Cross-promote |
| 29 | Stand With Crypto | X | base-builder-grant-finder | Policy-adjacent grants audience |
| 30 | Talent Protocol | X `@TalentProtocol` | repo-health-for-agents | Their Builder Score wants more inputs |

### Group 5 — Solo builders / influencer-devs (10)

| # | Target | Handle / Channel | Pitch tool | Why they convert |
|---:|---|---|---|---|
| 31 | Sourceful / Ethan | X `@SourcefulXBT` | agent-revenue-optimizer | Ships x402 demos publicly |
| 32 | Patrick Murakami (fewsats) | X `@patmur1010` | (402index dialog) | Already verified on his index |
| 33 | Vitalik direct (longshot) | X `@VitalikButerin` | repo-health-for-agents | If he runs it on a personal repo it's a 1M-impression event |
| 34 | Dan Romero | X `@dwr` | repo-health-for-agents | Farcaster founder; Farcaster has agent-builder community |
| 35 | Pol Murakami (Coinbase) | X `@pol_murakami` | agent-revenue-optimizer | x402-secure adjacent |
| 36 | Justin Hunter (Pinata) | X `@polluterofminds` | repo-health-for-agents | His audience ships MCP servers |
| 37 | Linda Xie | X `@ljxie` | base-builder-grant-finder | Investor with builder audience |
| 38 | Ryan Sean Adams | X `@RyanSAdams` | agent-token-strategy | Bankless audience interested in agent-econ |
| 39 | Yi Sun | X `@theyisun` | agent-token-strategy | Axiom (same name, different) founder; clean intro on name collision |
| 40 | Tarun Chitra | X `@tarunchitra` | multi-agent-workflow-designer | Loves DAG composition / risk |

### Group 6 — Communities + automated channels (10)

| # | Target | Channel | Pitch | Why |
|---:|---|---|---|---|
| 41 | x402 Discord | `discord.gg/x402` (search) | weekly thread post | x402 builders gather here |
| 42 | MCP Discord | modelcontextprotocol Discord | post in #showcase | MCP server authors |
| 43 | Base Builders TG | Telegram group | announcement + grant-finder | Existing trust channel |
| 44 | Farcaster `/agents` channel | Warpcast | demo cast | Agent-builder community |
| 45 | ai16z Discord | Eliza Discord | DAG composition demo | Agent-framework users |
| 46 | r/MCP | reddit.com/r/MCP | post showing tools/list | MCP-curious devs |
| 47 | r/ethdev | reddit.com/r/ethdev | repo audit demo | Ethereum devs |
| 48 | HN Show HN | news.ycombinator.com | "Show HN: 5 agent tools..." | Broad dev audience |
| 49 | dev.to MCP tag | dev.to/t/mcp | install guide post | Long-tail SEO |
| 50 | Lobste.rs | lobste.rs | "Free MCP marketplace audit" | Dev-leaning audience |

## C. First-10 paid call campaign (week 1)

Pre-condition: row 1 from surface audit done (Tyler self-pays the seed settle).

| Day | Action | Owner | Expected calls |
|---|---|---|---|
| 0 (morning) | Tyler runs `scripts/self-pay-first-settle.mjs` against `base-builder-grant-finder` ($0.05). | Tyler | 1 |
| 0 (afternoon) | Tyler posts on `@AxiomBot` the **technical thread**: live curl of `agent-revenue-optimizer` audit against `https://x402.org` showing the JSON verdict + Basescan tx hash. Embed actual JSON, not screenshot. CC `@erikreppel @CoinbaseDev`. | Tyler | 2 |
| 0 (evening) | Tyler DMs `docs/OUTREACH.md` #1 (Erik Reppel) + #5 (Henry Mao) — the two highest-leverage protocol-level contacts. | Tyler | 0 (relationship) |
| 1 | Tyler pushes `~/Github/axiom/website` cross-link commit `54515408` so clawbots.org links to agentic.clawbots.org. | Tyler | 4 (warm 50K MAU funnel) |
| 1 | Tyler completes Smithery namespace OAuth and runs `scripts/publish-smithery.sh`. | Tyler | 0 (unblocks future) |
| 2 | Tyler audits 3 known-broken-x402 endpoints publicly and posts results in MCP Discord `#showcase`. Each thread says "here's how we found it, here's the fix list, paid version is at agentic.clawbots.org/api/agentic/tools/agent-revenue-optimizer". | Tyler | 1 |
| 3 | Tyler comments on coinbase/x402 PR #2523 with "running ourselves" curl output. Reviewer pickup converts to 1-2 calls. | Tyler | 1 |
| 5 | Tyler DMs `docs/OUTREACH.md` #6 (Jesse Pollak) with the $200 bounty proposal. If accepted, the bounty itself generates 40+ paid calls. | Tyler | 1 |

Target: **10 paid calls from ≥5 unique wallets within 7 days of seed settle**.

If by day 5 we're not at ≥5 calls: pivot to "audit 30 specific repos and DM their owners with the score" (high-friction but high-conversion).

## D. First-100 paid call campaign (days 7–30)

Pre-condition: Bazaar reports our 5 resources in `/discovery/merchant?payTo=…` (confirmed via `node scripts/check-bazaar-indexing.mjs`).

**Three concurrent loops**:

### Loop 1 — Workflow-designer self-referencing (target 30 calls)

Already in code: `multi-agent-workflow-designer` catalog includes the 4 other Axiom paid tools as canonical entries. Every workflow plan that buys $0.10 designer recommends $0.20-0.40 of Axiom sub-steps. Estimated multiplier 2-3× on every workflow buyer.

### Loop 2 — Free-audit → paid-fix funnel (target 50 calls)

Every `repo-health-for-agents` audit at the landing page now shows a real upsell card: "Want the recommendation list as JSON your agent can execute? Pay $0.10 for `agent-revenue-optimizer`". Concrete next action embedded in the free output. 5-10% click-to-pay conversion → 50 calls per 1000 free audits.

Drive free audit traffic via:
- HN Show HN ("Free MCP-marketplace audit for any GitHub repo")
- Twitter thread auditing 5 famous MCP server repos and posting scores
- mcp.so/glama.ai discovery once accepted

### Loop 3 — Sponsored bounty (target 40 calls)

$200 USDC bounty on Base Builder Bounties / Buildbox / Bountycaster for "best workflow composed using `multi-agent-workflow-designer`". Bounty winners typically run the tool 5-10× each across 5+ submissions = 25-50 calls direct, plus content for future.

**Combined target: 100 paid calls / ≥20 distinct payer wallets / per-tool CV <0.7 / revenue ≥$10 USDC by day 30.**

## E. Partner integration strategy (top 9, deeper than outreach DMs)

| # | Partner | Integration concept | Value to them | Value to us | Outreach in `docs/OUTREACH.md` |
|---:|---|---|---|---|---|
| 1 | Coinbase CDP | Listed reference example in `x402-foundation/x402/typescript/site/ecosystem` | Real implementation receiving real paid calls; builders cite Axiom as the canonical x402 self-audit | Permanent backlink, dev-rel discovery, RT amplification | #1 (Erik Reppel) — PR #2523 already opened |
| 2 | AgentKit team | Wire `multi-agent-workflow-designer` as the `discover_x402_services` pre-flight planner | Their agents converge faster, fewer wasted x402 probes | Recurring per-agent calls, multi-call funnel | #2 |
| 3 | Virtuals Protocol | Token-launchpad pre-flight using `agent-token-strategy`'s non-security checklist | Defensible legal posture on every launch | 17K+ launches × 1 call each | #3 (via Virtuals founder) |
| 4 | Wayfinder | Embed `agent-token-strategy` in agent-treasury decisioning | DeFi-native token issuance flow | Recurring per-agent | #3 (Parzival) |
| 5 | Bankr Signals | Pre-flight `repo-health-for-agents` on every protocol before position open | Reduces drawdown on broken-protocol incidents | Recurring (free tier) → conversion to paid `agent-revenue-optimizer` for full envelope | #7 (David Choi) |
| 6 | Smithery | `repo-health-for-agents` for auto-grading submissions | Curation pipeline scales beyond manual review | $25/mo per registry; reputational moat | #5 (Henry Mao) |
| 7 | MCP Registry maintainers | Same as Smithery but for the official registry | Same | Same | (DM Tadas Antanavicius via GH) |
| 8 | mcp.so | Featured slot for our submission | Editorial benefits from a verified high-quality entry | Featured = 10-50× homepage impressions | Issue #2570 already submitted |
| 9 | Glama.ai | Official-badge claim → top-of-grid | Same | Same | Operator visits glama.ai/mcp/add |

## F. Integration opportunities by tool

For each of our 5 tools, top 3 places to get embedded:

### `repo-health-for-agents` (free; viral)
1. GitHub PR-Bot extension (run on every PR for `x402` / `mcp-server` repos)
2. Smithery / MCP Registry curation pipelines
3. clawbots.org/agentic landing page (already wired as primary funnel)

### `agent-revenue-optimizer` ($0.10)
1. CDP Bazaar Crawler curator agent (auto-audit before promoting)
2. AgentKit dev experience (pre-deploy self-check)
3. Coinbase x402 docs example

### `multi-agent-workflow-designer` ($0.10)
1. AgentKit runtime pre-flight (replace generic `discover_x402_services`)
2. Claude Desktop / Cursor agent loops via MCP
3. Long-running AgentKit worker mid-task re-planning

### `agent-token-strategy` ($0.15)
1. Virtuals / Wayfinder launchpads (1 call per agent created)
2. Soulforge (we own; auto-call at token-launch trigger)
3. Onchain Summer hackathon templates

### `base-builder-grant-finder` ($0.05)
1. Discord bots in ETHGlobal / Onchain Summer / Buildspace servers (`/grants` slash command)
2. AgentKit YC-cohort daily Slack digest
3. Base Builders TG / Farcaster `/base` channel cast

## G. Operator action queue — sorted by impact-per-minute

Only items requiring Tyler personally. **Top of list = highest leverage, ≤5 min each.**

| Rank | Action | Time | Expected impact | Dependency |
|---:|---|---:|---|---|
| 1 | Fund `0x523Eff3d…dde5` with ~$0.10 USDC + cents of ETH on Base, then run `X402_PRIVATE_KEY=$(security find-generic-password -a axiom -s openclaw.NET_PRIVATE_KEY -w) node scripts/self-pay-first-settle.mjs` | 5 min | **Unlocks CDP Bazaar + agentic.market + 402index ranking + 4 downstream surfaces** | wallet has funds |
| 2 | `cd ~/Github/axiom/website && git push origin main` to ship the locally-committed cross-link `54515408` | 30 sec | clawbots.org → agentic.clawbots.org funnel; surfaces to 50K MAU | review other dirty files in that tree |
| 3 | Sign in to `https://smithery.ai` with the 0xAxiom GitHub account; then run `bash ~/Github/axiom-agentic-tools/scripts/publish-smithery.sh` | 2 min | Smithery listing live; ranking score will land 80+ on first publish given the metadata work | — |
| 4 | Visit `https://glama.ai/mcp/add` with repo URL `https://github.com/0xAxiom/axiom-agentic-tools` and claim `0xAxiom` org profile | 3 min | Official badge → top-of-grid; A-grade on first scan | — |
| 5 | Send DMs #1 + #5 from `docs/OUTREACH.md` (Erik Reppel CDP + Henry Mao Smithery) | 5 min | Both are the highest-leverage relationship-level contacts | — |
| 6 | Post the technical X thread from `docs/OUTREACH.md` #1 with live curl + JSON output from `agent-revenue-optimizer` audit | 10 min | ~1500 impressions; 2-5 quote-tweets in x402/MCP subcommunity | seed settle complete |
| 7 | DM #2 (AgentKit/Virtuals) + #3 (Wayfinder/Parzival) | 5 min | Highest-volume potential partner integrations | — |
| 8 | Open `gh issue create` on `cline/mcp-marketplace` with `public/icon.png` + repo URL + Cline-verified install confirmation (install in Cline locally, screenshot the success) | 10 min | Listing in Marketplace tab for ~100K-cohort | install Cline locally |
| 9 | Send DM #6 (Jesse Pollak — $200 bounty proposal) | 5 min | If accepted, single highest-velocity 40-call event | Have $200 USDC escrow ready |
| 10 | Send DMs #4, #7 (402index team + Bankr) | 5 min | Long-tail integration channels | — |
| 11 | Audit 3 famous MCP server repos (`modelcontextprotocol/servers`, `anthropics/courses`, an x402 ecosystem entry) at the live landing page and post scores | 15 min | Demo content; each score is shareable | landing page live (DONE) |
| 12 | Submit to Anthropic Directory via `claude.com/docs/connectors/building` | 30 min | Longest-tail but highest-volume Claude Desktop user reach | OAuth flow |

**Order matters**: 1 must happen before 6, 9, 11. Everything else can run in parallel.

## H. What Tyler should do TODAY (under 30 min total) to maximize paid calls this week

1. **Fund wallet + run seed settle** — 5 min. Unlocks 4 marketplaces simultaneously.
2. **Push clawbots.org cross-link** — 30 sec. Pulls 50K MAU into the funnel.
3. **Smithery OAuth + publish** — 2 min. Unlocks the highest-traffic MCP power-user surface.
4. **Send DM #1 to Erik Reppel** — 3 min copy-paste from `docs/OUTREACH.md`. Single most leveraged relationship message in the queue.
5. **Post the X technical thread** — 10 min. The seed settle gives us the screenshot proof to embed.

**Net impact estimate**: 3-5 paid calls within 24h, 10 paid calls within 5 days, all of which trigger the downstream surfaces.
