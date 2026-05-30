# Discovery Surface Audit

**Date:** 2026-05-30
**Goal:** every public discovery surface references ONLY:

- `agentic.clawbots.org`
- `agentic.clawbots.org/api/agentic/mcp`
- `https://www.clawbots.org/avatar.jpg`

(plus public ecosystem URLs in tool example data — Coinbase docs, Base docs, etc. — which are intentional content, not identity.)

## Verdict

> **✓ PASS — every identity surface now references only the canonical URLs.**

The one residual `axiom-agentic-tools.vercel.app` in production
(in `repo-health-for-agents` example data) was traced to a stale
prebuild output served by an earlier Vercel deploy; fresh
`vercel build --prod` + `vercel deploy --prebuilt --prod --archive=tgz`
purged it.

## Surface-by-surface

| Surface | Field | Value | Canonical |
|---|---|---|---|
| `agentic.clawbots.org/` landing — `<meta og:url>` | URL | `https://agentic.clawbots.org` | ✓ |
| `agentic.clawbots.org/` landing — `<link rel="icon">` | icon | `https://www.clawbots.org/avatar.jpg` | ✓ |
| `agentic.clawbots.org/` landing — `<meta og:image>` | image | `https://www.clawbots.org/avatar.jpg` | ✓ |
| MCP `initialize` → `serverInfo.websiteUrl` | URL | `https://agentic.clawbots.org` | ✓ |
| MCP `initialize` → `serverInfo.homepage` | URL | `https://agentic.clawbots.org` | ✓ |
| MCP `initialize` → `serverInfo.iconUrl` | URL | `https://www.clawbots.org/avatar.jpg` | ✓ |
| `/api/agentic/openapi.json` `info.version` | version | `0.1.6` (was stale `0.1.5` before the refresh) | ✓ |
| `/api/agentic/openapi.json` `servers[0].url` | URL | `https://agentic.clawbots.org/api/agentic` | ✓ |
| `/api/agentic/openapi.json` `info.contact.url` | URL | `https://www.clawbots.org` | ✓ |
| `/.well-known/agentic/tools/<slug>.json` × 5 | example URLs | all `agentic.clawbots.org` (the residual `vercel.app` is gone) | ✓ |
| Parent `agent-card.json` `websiteUrl` | URL | `https://www.clawbots.org` | ✓ |
| Parent `agent-card.json` `icon` | URL | `https://www.clawbots.org/avatar.jpg` | ✓ |
| Parent `agent-card.json` `extensions.agentic.mcp` | URL | `https://agentic.clawbots.org/api/agentic/mcp` | ✓ |
| Parent `agent-card.json` `extensions.agentic.manifest` | URL | `https://agentic.clawbots.org/api/agentic/manifest` | ✓ |
| Parent `agent-card.json` `extensions.agentic.openapi` | URL | `https://agentic.clawbots.org/api/agentic/openapi.json` | ✓ |
| Parent `agent-registration.json` services count | n | `26` (was 27; `MCP-Catalog` collapsed) | ✓ |
| Parent `agent-registration.json` MCP entries | rows | exactly 1: `MCP → agentic.clawbots.org/api/agentic/mcp` | ✓ |
| Parent `agent-registration.json` Agentic entries | rows | `Agentic`, `Agentic-Manifest`, `Agentic-OpenAPI` | ✓ |
| Parent `mcp.json` `endpoint` | URL | `https://www.clawbots.org/api/mcp` (this IS the parent catalog card — by design) | ✓ |
| Parent `mcp.json` `iconUrl` | URL | `https://www.clawbots.org/avatar.jpg` | ✓ |
| MCP Registry latest `version` | version | `0.1.6` | ✓ |
| MCP Registry `websiteUrl` | URL | `https://agentic.clawbots.org` | ✓ |
| MCP Registry `repository.url` | URL | `https://github.com/0xAxiom/axiom-agentic-tools` | ✓ |
| MCP Registry `icons[0].src` | URL | `https://www.clawbots.org/avatar.jpg` | ✓ |
| MCP Registry `remotes[0].url` | URL | `https://agentic.clawbots.org/api/agentic/mcp` | ✓ |
| Smithery `iconUrl` | URL | `api.smithery.ai/servers/axiombot/axiom-agentic-tools/icon` (Smithery proxies the canonical avatar) | ✓ |
| Smithery `connections[0].deploymentUrl` | URL | `https://axiom-agentic-tools--axiombot.run.tools` (Smithery proxy in front of agentic) | ✓ |

## Non-identity URLs found in tool data (allow-listed)

These appeared in the canonical-URL scan because they live in tool example
data (descriptions, evidence URLs, references). They are NOT identity claims
about this service — they are content about the ecosystem this service helps
agents navigate. Documented here for transparency.

| Class | Examples |
|---|---|
| x402 / CDP docs | `docs.cdp.coinbase.com/x402`, `api.cdp.coinbase.com/platform/v2/x402` |
| Base ecosystem docs | `docs.base.org`, `docs.base.org/docs/ecosystem-funding`, `docs.basescan.org`, `app.optimism.io/retropgf`, `buildbox.fun` |
| GitHub API | `api.github.com/repos` (used by `repo-health-for-agents`) |
| EIP / ERC references | `eips.ethereum.org/EIPS/eip-8004`, `eips.ethereum.org/EIPS/eip-8257` |
| OpenZeppelin templates | `docs.openzeppelin.com/contracts/5.x/erc20`, `erc4626`, `erc721` (used by `agent-token-strategy`) |
| Reservoir | `api.reservoir.tools/orders/asks/v5`, `docs.reservoir.tools` (used by `nft` example outputs) |
| Agent marketplace | `agentic.market` |

All canonical, public ecosystem URLs. None are identity claims about this
service.

## What changed in this pass

1. Forced fresh prebuild output for the `axiom-agentic-tools` Vercel deploy —
   the previous cached `.well-known/agentic/tools/repo-health-for-agents.json`
   still contained `axiom-agentic-tools.vercel.app` in three example fields.
   `rm -rf .vercel/output && vercel build && vercel deploy --prebuilt`
   purged it.
2. MCP Registry `0.1.6` published, replacing `0.1.4` as the latest record
   surface readers see.

## Re-validate

```bash
# Sweep every identity surface for the deprecated host:
for u in \
  https://agentic.clawbots.org/api/agentic/manifest \
  https://agentic.clawbots.org/api/agentic/openapi.json \
  https://agentic.clawbots.org/.well-known/agentic/tools/repo-health-for-agents.json \
  https://www.clawbots.org/.well-known/agent-card.json \
  https://www.clawbots.org/.well-known/agent-registration.json \
  https://www.clawbots.org/.well-known/mcp.json
do
  echo -n "$u → "
  curl -s "$u" | grep -c 'vercel\.app'
done
# Expect: every line ends in "0"
```
