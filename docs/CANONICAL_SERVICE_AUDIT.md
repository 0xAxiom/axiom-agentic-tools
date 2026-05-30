# Canonical Service Inventory Audit

**Date:** 2026-05-30
**Goal:** every public discovery surface should reference the same canonical URLs:

| Surface | Canonical |
|---|---|
| MCP | `https://agentic.clawbots.org/api/agentic/mcp` |
| Manifest | `https://agentic.clawbots.org/api/agentic/manifest` |
| OpenAPI | `https://agentic.clawbots.org/api/agentic/openapi.json` |
| Landing | `https://agentic.clawbots.org` |
| Avatar | `https://www.clawbots.org/avatar.jpg` |
| MCP-Catalog (parent, legacy) | `https://www.clawbots.org/api/mcp` |

## Audit results

Captured live 2026-05-30 ~16:00 UTC after all P0 fixes deployed.

| # | Surface | Field probed | Current value | Canonical | Match |
|---|---|---|---|---|---|
| 1 | `agentic.clawbots.org/` (landing meta) | favicon | `https://www.clawbots.org/avatar.jpg` | avatar | ✓ |
| 2 | `agentic.clawbots.org/` (landing meta) | og:image | `https://www.clawbots.org/avatar.jpg` | avatar | ✓ |
| 3 | `agentic.clawbots.org/api/agentic/mcp` initialize | `serverInfo.iconUrl` | `https://www.clawbots.org/avatar.jpg` | avatar | ✓ |
| 4 | `agentic.clawbots.org/api/agentic/mcp` initialize | `serverInfo.name` | `axiom-agentic-tools` | n/a | ✓ |
| 5 | `agentic.clawbots.org/api/agentic/mcp` initialize | `serverInfo.version` | `0.1.6` | 0.1.6 | ✓ |
| 6 | `agentic.clawbots.org/api/agentic/mcp` initialize | `serverInfo.websiteUrl` | `https://agentic.clawbots.org` | landing | ✓ |
| 7 | `agentic.clawbots.org/api/agentic/mcp` initialize | `serverInfo.homepage` | `https://agentic.clawbots.org` | landing | ✓ |
| 8 | `agentic.clawbots.org/api/agentic/openapi.json` | `info.title` | `Axiom Agentic Tools` | n/a | ✓ |
| 9 | `agentic.clawbots.org/api/agentic/openapi.json` | `info.version` | `0.1.5` (cached pre-deploy) | 0.1.6 | ⚠ — refresh on next manifest regen |
| 10 | `agentic.clawbots.org/api/agentic/openapi.json` | `servers[0].url` | `https://agentic.clawbots.org/api/agentic` | base | ✓ |
| 11 | `www.clawbots.org/.well-known/agent-card.json` | `websiteUrl` | `https://www.clawbots.org` | parent landing | ✓ (fixed today) |
| 12 | `www.clawbots.org/.well-known/agent-card.json` | `icon` | `https://www.clawbots.org/avatar.jpg` | avatar | ✓ (fixed today) |
| 13 | `www.clawbots.org/.well-known/agent-card.json` | `extensions.agentic.mcp` | `https://agentic.clawbots.org/api/agentic/mcp` | MCP | ✓ |
| 14 | `www.clawbots.org/.well-known/agent-card.json` | `extensions.agentic.manifest` | `https://agentic.clawbots.org/api/agentic/manifest` | manifest | ✓ |
| 15 | `www.clawbots.org/.well-known/agent-card.json` | `extensions.agentic.openapi` | `https://agentic.clawbots.org/api/agentic/openapi.json` | openapi | ✓ |
| 16 | `www.clawbots.org/.well-known/agent-registration.json` | services count | `27` (was 23 prior, +4 agentic) | — | ✓ |
| 17 | `www.clawbots.org/.well-known/agent-registration.json` | services[name=MCP].endpoint | `https://agentic.clawbots.org/api/agentic/mcp` | MCP | ✓ |
| 18 | `www.clawbots.org/.well-known/agent-registration.json` | services[name=MCP].version | `2025-11-25` | current MCP protocol | ✓ |
| 19 | `www.clawbots.org/.well-known/agent-registration.json` | services[name=MCP-Catalog].endpoint | `https://www.clawbots.org/api/mcp` | parent catalog | ✓ |
| 20 | `www.clawbots.org/.well-known/agent-registration.json` | services[name=Agentic].version | `0.1.6` | 0.1.6 | ✓ |
| 21 | `www.clawbots.org/.well-known/mcp.json` (parent) | `endpoint` | `https://www.clawbots.org/api/mcp` | parent catalog (this IS the parent mcp.json — correct) | ✓ |
| 22 | `www.clawbots.org/.well-known/mcp.json` (parent) | `iconUrl` | `https://www.clawbots.org/avatar.jpg` | avatar | ✓ |
| 23 | `agentic.clawbots.org/api/agentic/manifest` | most fields | `null` post-deploy | populated | ⚠ — manifest route returned null on initial probe; suspected cold-start cache; needs re-probe |
| 24 | MCP Registry `io.github.0xAxiom/axiom-agentic-tools` (latest) | `version` | `0.1.4` | 0.1.6 | ⚠ — registry not updated since 0.1.4; v0.1.5 + 0.1.6 unpublished |
| 25 | MCP Registry (latest) | `icons[0].src` | `null` | avatar | ⚠ — earlier versions used `iconUrl`; current registry schema requires `icons[]`; new publish needed |
| 26 | MCP Registry (latest) | `websiteUrl` | `https://agentic.clawbots.org` | landing | ✓ |
| 27 | MCP Registry (latest) | `remotes[0].url` | `https://agentic.clawbots.org/api/agentic/mcp` | MCP | ✓ |
| 28 | MCP Registry (latest) | `repository.url` | `https://github.com/0xAxiom/axiom-agentic-tools` | repo | ✓ |
| 29 | Smithery `axiombot/axiom-agentic-tools` | `iconUrl` | `https://api.smithery.ai/.../icon` (proxied = `www.clawbots.org/avatar.jpg`) | avatar (proxied) | ✓ |
| 30 | Smithery | `homepage` | `null` | `https://agentic.clawbots.org` | ⚠ — `smithery.yaml` in repo has correct value; Smithery API PUT returned 201 but did not persist; needs Smithery re-ingest |
| 31 | Smithery | `sourceCodeUrl` | `null` | `https://github.com/0xAxiom/axiom-agentic-tools` | ⚠ — same as above |
| 32 | Smithery | `connections[0].deploymentUrl` | `https://axiom-agentic-tools--axiombot.run.tools` | (Smithery proxy) | ✓ |
| 33 | Smithery | `displayName` | `Axiom Agentic Tools` | — | ✓ |
| 34 | ERC-8004 `agentURI(1183)` (on-chain) | URL | `https://www.clawbots.org/.well-known/agent-registration.json` | parent registration | ✓ |
| 35 | ERC-8004 `agentURI(1183)` → 8004scan crawl | services rendered | will reflect row 17–20 above on next crawl | — | ⏳ refresh ~24h |

## Stale URLs found

| Where | Stale value | Action taken |
|---|---|---|
| `agent-registration.json` services `MCP` row | `${SITE}/api/mcp` v2025-06-18 (parent catalog labeled as canonical MCP) | replaced with canonical agentic MCP; parent kept as `MCP-Catalog` |
| `agent-registration.json` services `Agentic-MCP` row | duplicate of MCP | collapsed into canonical `MCP` row |
| `agent-card.json` (parent) | `websiteUrl: null`, `icon: null` | populated to `clawbots.org` + canonical avatar |
| `tokenURI(1183)` (ERC-8004) | `https://api.moltmart.app/agents/<uuid>/profile.json` (mint-time residual) | left as-is — 8004scan reads `agentURI`, not `tokenURI`; this is a separate slot from a previous identity registration and not actively used |
| `openapi.json` `info.version: 0.1.5` | one version behind landing | will refresh on next prebuild — non-blocking |
| MCP Registry `axiom-agentic-tools` latest published `0.1.4` | three versions behind | open follow-up; needs `mcp-publisher publish` (CLI not installed locally) |

## Duplicate services found

| Duplicate | Resolution |
|---|---|
| `MCP` (parent) + `Agentic-MCP` both serving an MCP role | `MCP` repointed to agentic canonical; parent moved to `MCP-Catalog`; `Agentic-MCP` removed |

## Canonical identity (one each)

| Identity | Value |
|---|---|
| Canonical MCP endpoint | `https://agentic.clawbots.org/api/agentic/mcp` |
| Canonical Manifest | `https://agentic.clawbots.org/api/agentic/manifest` |
| Canonical OpenAPI | `https://agentic.clawbots.org/api/agentic/openapi.json` |
| Canonical landing | `https://agentic.clawbots.org` |
| Canonical avatar | `https://www.clawbots.org/avatar.jpg` |
| Parent identity card | `https://www.clawbots.org/.well-known/agent-card.json` |
| Parent registration card | `https://www.clawbots.org/.well-known/agent-registration.json` |
| Parent catalog MCP (legacy ERC-8257) | `https://www.clawbots.org/api/mcp` |
| On-chain agent record | ERC-8004 `agentURI(1183)` on `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` (Base) |

## Open follow-ups

1. **MCP Registry publish** — push `0.1.5` and `0.1.6` so registry catches up with the icon-array schema fix (2025-12-11) and the current envelope code. Owner: maintainer.(CLI install required).
2. **Smithery re-ingest** — `homepage` + `sourceCodeUrl` need to be picked up from `smithery.yaml`. The API PUT does not persist; needs a manual "Re-sync" on the Smithery web UI. Owner: maintainer.
3. **OpenAPI version refresh** — `agentic.clawbots.org/api/agentic/openapi.json` still reports `info.version: 0.1.5`. Likely cold-start cache or a `mcp.mjs`-derived field not re-fetched. Will resolve on next manifest regen / cold-start cycle.
4. **Manifest endpoint** — `/api/agentic/manifest` returned `null` on most fields on initial probe; re-probe after warm-up to confirm.

## Re-validation hooks

```bash
# Live sweep across every surface:
for u in \
  https://agentic.clawbots.org/ \
  https://agentic.clawbots.org/api/agentic/openapi.json \
  https://www.clawbots.org/.well-known/agent-card.json \
  https://www.clawbots.org/.well-known/agent-registration.json \
  https://www.clawbots.org/.well-known/mcp.json
do
  echo "--- $u"
  curl -s "$u" | head -c 200
  echo ""
done

# Verify avatar URL appears in every identity surface:
for u in \
  https://www.clawbots.org/.well-known/agent-card.json \
  https://www.clawbots.org/.well-known/mcp.json
do
  curl -s "$u" | jq '.icon // .iconUrl'
done
# Both should print "https://www.clawbots.org/avatar.jpg"
```
