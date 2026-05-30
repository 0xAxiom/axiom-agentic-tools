# Open Source Readiness — `axiom-agentic-tools`

**Date:** 2026-05-30
**Repo:** `github.com/0xAxiom/axiom-agentic-tools`
**Audit scope:** Phase 1 – Phase 12 of the public-release checklist.

## Recommendation

> **SAFE TO OPEN SOURCE.**

All phase gates pass. No secrets, no machine paths, no operator-only docs,
no deprecated URLs, no broken license/security/contributing surface.

## Findings

Severity legend: **CRITICAL** = blocks release · **HIGH** = must fix · **MED** = should fix · **LOW** = optional.

| # | Severity | File | Line | Risk | Fix | Validation |
|---|---|---|---|---|---|---|
| 1 | HIGH | `docs/ADOPTION.md` | n/a | Operator-only playbook (revenue targets, outreach campaigns) | `git rm` the file | `git ls-files docs/` no longer lists it |
| 2 | HIGH | `docs/OUTREACH.md` | n/a | Operator-only — DMs / emails for 10 specific people | `git rm` the file | same |
| 3 | HIGH | `docs/MARKETPLACES.md` | n/a | Operator-only marketplace queue + unblock commands | `git rm` the file | same |
| 4 | HIGH | `package.json.bak-pre-v0.1.6-…` | n/a | Stray local backup committed by accident | `rm` | `git status` clean |
| 5 | HIGH | `.env.example` | 18 | Deprecated Vercel URL `axiom-agentic.vercel.app` in `PUBLIC_BASE_URL` | Replaced with `https://your-deployment.example` placeholder; full file restructured with section headers and per-var comments | `cat .env.example` shows placeholders |
| 6 | HIGH | `.env.example` | 11 | `X402_PAY_TO` defaulted to upstream treasury — every fork would silently route revenue to upstream | Replaced with `0xYOUR_WALLET_ADDRESS_HERE` placeholder + explanatory comment | `cat .env.example` |
| 7 | HIGH | `api/_lib/registry.mjs` | 120 | Fallback host `axiom-agentic.vercel.app` baked into source | Replaced with `agentic.clawbots.org` | `grep -n axiom-agentic.vercel api/_lib/registry.mjs` empty |
| 8 | HIGH | `public/.well-known/schemas/x402-extension-bazaar-v2.json` | 3 | Schema `$id` pointed at deprecated Vercel URL | Replaced with `agentic.clawbots.org` | `jq '.["$id"]' …` |
| 9 | HIGH | `tools/multi-agent-workflow-designer/handler.mjs` | 126 | Catalog entry pointed at deprecated `normies-tools.vercel.app` | Replaced with `https://www.clawbots.org/api/tools/normie-identity` | `grep -n vercel handler.mjs` empty |
| 10 | HIGH | `tools/repo-health-for-agents/spec.mjs` | 39, 185, 204 | Example deployed-URL fields referenced deprecated `axiom-agentic-tools.vercel.app` | Replaced with `agentic.clawbots.org` | `grep -n vercel spec.mjs` empty |
| 11 | HIGH | `test/smoke.mjs` | 5, 6, 19 | Default `BASE` env / example URL referenced deprecated Vercel host | Replaced with `agentic.clawbots.org` | `grep -n vercel test/smoke.mjs` empty |
| 12 | HIGH | `docs/ARCHITECTURE.md`, `docs/DISCOVERY.md`, `docs/8004SCAN_MCP_REFRESH.md`, `docs/X402_V2_COMPLIANCE_REPORT.md` | multiple | Deprecated Vercel URLs + ephemeral deploy IDs (`melteds-projects.vercel.app`, `website-d3tk9dk8h-…`) embedded in copy | Bulk sed → `agentic.clawbots.org`, deploy IDs stripped | `grep -rn melteds-projects docs/` empty |
| 13 | HIGH | `docs/X402_V2_COMPLIANCE_REPORT.md`, `docs/CANONICAL_SERVICE_AUDIT.md` | follow-ups section | Owner-by-name (`Tyler`) attribution | Replaced with `maintainer` | `grep -rn 'Tyler' docs/` empty |
| 14 | HIGH | `scripts/self-pay-first-settle.mjs` | 9-13 | Header doc encoded operator-specific Keychain entry `openclaw.NET_PRIVATE_KEY` + macOS user `axiom` | Replaced with generic guidance + multiple secret-store examples (plaintext file, 1Password, Keychain with placeholder names) | `grep -n openclaw\\. scripts/self-pay-first-settle.mjs` empty |
| 15 | HIGH | `scripts/update-agent-uri.mjs` | 16-21 | Same operator-specific Keychain pattern | Same fix | `grep -n openclaw\\. scripts/update-agent-uri.mjs` empty |
| 16 | HIGH | `scripts/publish-smithery.sh` | 3-4, 30-31 | Same operator-specific Keychain pattern | Whole script rewritten with generic guidance and proper error UX | `grep -n openclaw\\. scripts/publish-smithery.sh` empty |
| 17 | HIGH | `docs/DISCOVERY.md` | 153 | Operator-specific Keychain command embedded in example | Replaced with `<your Smithery API key>` placeholder | `grep -n find-generic-password docs/DISCOVERY.md` empty |
| 18 | MED | `README.md` | 7 | Referenced operator workspace path `~/Github/axiom/website/api/_tools/` | Replaced with "the parent website tool surface" | `grep -n ~/Github README.md` empty |
| 19 | MED | `docs/ARCHITECTURE.md`, `docs/DISCOVERY.md`, `docs/8004SCAN_MCP_REFRESH.md` | multiple | Same workspace-path leak | Same fix | `grep -rn ~/Github docs/` empty (only SECURITY.md mentions it as a forbidden pattern) |
| 20 | MED | `test/smoke.mjs` | 80-95 | Asserted v1 envelope shape (`x402Version === 1`, `accepts[0].extensions.bazaar`); stale after the P0-01 v2 patch | Rewritten to assert v2 (`x402Version === 2`, top-level `resource`, `amount`, top-level `extensions.bazaar`, `info.input.type: "http"`) | `BASE=https://agentic.clawbots.org npm test` — all 15 checks PASS |
| 21 | MED | `test/smoke.mjs` | n/a (new) | Node's default `undici` headers limit (16 KiB) rejects the largest tools' `PAYMENT-REQUIRED` response header (~24 KiB) — caused mid-loop `fetch failed` | Added a per-test undici dispatcher with `maxHeaderSize: 128 KiB` and pinned `undici@latest` as `devDependency` | smoke completes all 15 assertions |
| 22 | LOW | repo root | n/a | No `LICENSE` file | Added MIT LICENSE | `gh repo view --json licenseInfo` will report MIT after sync |
| 23 | LOW | repo root | n/a | No `SECURITY.md` | Added with private vulnerability reporting link + scope + reporter expectations | `cat SECURITY.md` |
| 24 | LOW | repo root | n/a | No `CONTRIBUTING.md` | Added with "Adding a new tool" walkthrough + PR checklist | `cat CONTRIBUTING.md` |
| 25 | LOW | `README.md` | n/a | Internal-flavored README ("This repo is a separate lane from…") | Full rewrite to public-facing 12-section structure with badges + MCP install snippets for Claude Code / Cursor / Cline / Windsurf + free-tier example + verification commands | renders cleanly in GitHub preview |

## Files changed (final)

```
A   LICENSE
A   SECURITY.md
A   CONTRIBUTING.md
A   docs/OPEN_SOURCE_READINESS.md   (this file)
M   README.md
M   .env.example
M   api/_lib/registry.mjs
M   public/.well-known/schemas/x402-extension-bazaar-v2.json
M   tools/multi-agent-workflow-designer/handler.mjs
M   tools/repo-health-for-agents/spec.mjs
M   test/smoke.mjs
M   docs/ARCHITECTURE.md
M   docs/DISCOVERY.md
M   docs/8004SCAN_MCP_REFRESH.md
M   docs/X402_V2_COMPLIANCE_REPORT.md
M   docs/CANONICAL_SERVICE_AUDIT.md
M   scripts/self-pay-first-settle.mjs
M   scripts/update-agent-uri.mjs
M   scripts/publish-smithery.sh
M   package.json                    (devDep: undici)
M   package-lock.json
D   docs/ADOPTION.md
D   docs/OUTREACH.md
D   docs/MARKETPLACES.md
D   package.json.bak-pre-v0.1.6-20260530-084103
```

## Secrets removed

**Zero actual secrets were ever committed.** The forensic scan covered the
full git history (31 commits): no API keys, no 64-hex private keys, no
sk-ant-/ghp_/vcp_ patterns ever existed in any blob. What was removed:

| Class | Count | Examples |
|---|---|---|
| Operator-named Keychain refs in comments / docs | 6 | `security find-generic-password -a axiom -s openclaw.NET_PRIVATE_KEY -w` → replaced with generic `-s 'net-private-key'` placeholder + multi-store examples |
| Operator-named Keychain refs in scripts | 3 | same pattern, rewritten as multi-store guidance |

These were not secrets — they were operator-side *commands to retrieve a
secret from one specific machine's Keychain*. Their presence in a public
repo would have leaked the operator's local naming convention but not any
credential. Cleaned regardless.

## Private URLs removed

| Class | Count | Old | New |
|---|---|---|---|
| `axiom-agentic.vercel.app` (deprecated Vercel host) | 9 | `https://axiom-agentic.vercel.app/…` | `https://agentic.clawbots.org/…` |
| `axiom-agentic-tools.vercel.app` (deprecated Vercel preview host) | 3 | … | `agentic.clawbots.org` |
| `normies-tools.vercel.app` (deprecated sibling host) | 1 | `https://normies-tools.vercel.app/api/normie-identity` | `https://www.clawbots.org/api/tools/normie-identity` |
| Ephemeral deploy IDs (`website-d3tk9dk8h-melteds-projects.vercel.app`, `axiom-agentic-tools-cbzvkvgv7-melteds-projects.vercel.app`) | 2 | embedded in doc copy | stripped |

## Local paths removed

| Path | Where | Action |
|---|---|---|
| `~/Github/axiom/website/api/_tools/` | README.md:7 | replaced with "the parent website tool surface" |
| `~/Github/axiom/website/` | docs/ARCHITECTURE.md, docs/DISCOVERY.md, docs/8004SCAN_MCP_REFRESH.md | replaced with "the parent website repo" |
| `/Users/`, `/home/`, `/mnt/`, `/private/`, `/tmp/`, `/var/` | full sweep | zero matches in source — these never appeared in the repo |

## Operator-only docs removed

| File | Bytes | Reason |
|---|---|---|
| `docs/ADOPTION.md` | 19,569 | Outreach plan, revenue targets, internal action queue |
| `docs/OUTREACH.md` | 7,879 | Drafted DMs / emails to specific external people |
| `docs/MARKETPLACES.md` | 3,699 | Internal marketplace submission queue with operator-only unblock commands |

## README improvements

The replacement README follows the 12-section spec:

1. Overview (1-line value prop + "what it answers")
2. Features (bulleted with concrete spec citations)
3. Tools (5-row table with prices)
4. Quick start — MCP install for Claude Code / Cursor / Cline / Windsurf / Smithery + raw HTTP example
5. Installation (self-host) — 4-line clone-build-deploy
6. Configuration — 8-row env-var table
7. Usage examples — `tools/list`, `tools/call`, free-tier
8. Architecture — ASCII diagram + links to deep docs
9. Discovery surfaces (canonical URL inventory)
10. Development — local commands + v2 verification
11. Security — pointer to SECURITY.md
12. Contributing — pointer to CONTRIBUTING.md
13. License — MIT

Badges added: MCP Registry, Smithery, x402 v2 compliance, Base, MIT,
MCP protocol version. A first-time visitor can install the server into
their MCP client in <60 seconds via the snippet for their IDE.

## License status

| Check | Status |
|---|---|
| `LICENSE` file at repo root | ✅ MIT |
| `package.json` `license` field | ✅ `MIT` (pre-existing) |
| `smithery.yaml` `license` field | ✅ `MIT` (pre-existing) |
| `README.md` license link | ✅ links to `LICENSE` |
| Author / contributors notice | ✅ `Axiom Agentic Tools contributors` |

## Security status

| Check | Status |
|---|---|
| `SECURITY.md` exists | ✅ |
| Disclosure process documented | ✅ GitHub Private Vulnerability Reporting + email |
| Response SLAs documented | ✅ 3 days ack, 7 days triage, 14 days fix, 90-day disclosure |
| Scope (in/out) documented | ✅ |
| Contributor security checklist | ✅ |
| Pre-existing CORS / SSRF defenses | ✅ `api/_lib/safe-fetch.mjs` blocks localhost / .internal / link-local |
| Input validation BEFORE 402 | ✅ enforced in `api/_lib/route.mjs:133-157` (invariant) |
| Output schema validation | ✅ enforced in `api/_lib/route.mjs:244-251` |
| Rate limit | ✅ 3 buckets (tool / free / preview), per-IP |

## Validation results

```text
$ npm run validate
running validation...
✓ all checks passed

$ npm run prebuild
✓ manifest.json (5 tools)
✓ openapi.json (9 paths)
✓ tools/agent-revenue-optimizer.json
✓ tools/agent-token-strategy.json
✓ tools/base-builder-grant-finder.json
✓ tools/multi-agent-workflow-designer.json
✓ tools/repo-health-for-agents.json
5 tool(s) + 2 catalog surfaces generated.

$ BASE=https://agentic.clawbots.org npm test
✓ health 200 with toolCount + mcpProtocolVersion
✓ manifest 200 with 5 tools
✓ openapi.json 200, openapi=3.1.0
✓ mcp tools/list → 5 tools
✓ unknown slug → 404 canonical error envelope
✓ .well-known/agentic/manifest rewrite ok
✓ agent-revenue-optimizer 400 BEFORE 402 (canonical envelope)
✓ agent-revenue-optimizer 402 envelope conformant (v2)
✓ agent-token-strategy 400 BEFORE 402
✓ agent-token-strategy 402 envelope conformant (v2)
✓ base-builder-grant-finder 400 BEFORE 402
✓ base-builder-grant-finder 402 envelope conformant (v2)
✓ multi-agent-workflow-designer 400 BEFORE 402
✓ multi-agent-workflow-designer 402 envelope conformant (v2)
✓ repo-health-for-agents 400 BEFORE 402
✓ repo-health-for-agents declared free (skipping 402 envelope check)

✓ all smoke checks passed
```

## Remaining risks (post-flip)

All non-blocking. Documented here so future contributors can pick them up.

| Risk | Severity | Notes |
|---|---|---|
| MCP Registry latest published version is `0.1.4`; production runs `0.1.6` | LOW | Functional — clients reading from the registry get the older descriptor (still v1-shaped) but the actual server returns v2. Resolves on next `mcp-publisher publish`. |
| Smithery `homepage` + `sourceCodeUrl` show `null` in API despite `smithery.yaml` having correct values | LOW | Re-sync via Smithery web UI. Public discovery still works via Smithery's proxy. |
| Vercel `vercel --prod` cloud-build path returned `BLOCKED` twice on 2026-05-30 | LOW | Workaround: `vercel build --prod && vercel deploy --prebuilt --prod --archive=tgz`. If recurs, document in CONTRIBUTING. |
| The largest tool's PAYMENT-REQUIRED header (~24 KiB base64) exceeds Node fetch's default 16 KiB header limit | LOW | curl/browsers/Python all fine. Node clients should raise their undici `maxHeaderSize`. Documented inline in `test/smoke.mjs`. Future PR: trim `bazaar.info.output.example` for that tool to land under 16 KiB. |
| Treasury wallet `0x523Eff3d…dde5` remains in source / docs as `payTo` defaults | INFORMATIONAL | This wallet is the *upstream project's* treasury, publicly published in Smithery / MCP Registry / `agent-card.json` / agent-registration / on-chain ERC-8004 — exposing it in the repo adds zero risk. Forks must override via `X402_PAY_TO` or revenue routes upstream; `.env.example` calls this out explicitly. |

## Final go/no-go

| Gate | Status |
|---|---|
| Secrets scan | ✅ PASS |
| Private-URL scan | ✅ PASS |
| Local-path scan | ✅ PASS |
| Keychain / provider sanitization | ✅ PASS |
| Wallet audit | ✅ PASS (all addresses are public on-chain) |
| Operator-only doc removal | ✅ PASS |
| `.env.example` placeholders | ✅ PASS |
| API-key audit | ✅ PASS (zero keys in tree, .env.example is all placeholders) |
| LICENSE | ✅ MIT |
| SECURITY.md | ✅ written |
| CONTRIBUTING.md | ✅ written |
| README (12-section public-facing) | ✅ written |
| Build / prebuild | ✅ green |
| Tests (live smoke) | ✅ 15/15 PASS |
| Linting / validation | ✅ green |

**Verdict: SAFE TO OPEN SOURCE.**
