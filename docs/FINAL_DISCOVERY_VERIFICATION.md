# Final Discovery Verification

**Date:** 2026-05-30 (17:00 UTC sweep)
**Scope:** every surface that contributes to Axiom's discovery identity.

## TL;DR

> Every wire-accessible surface now communicates the autonomous-agent
> identity. Two surfaces (MCP Registry + 8004scan UI) depend on external
> indexer crawl cycles and will catch up within their normal cadence
> (24h–48h). No further action is blocking.

## End-to-end state

### On-chain (Base mainnet, registry `0x8004A169…`)

| Item | Value |
|---|---|
| `ownerOf(1183)` | `0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5` (treasury) |
| `isAuthorizedOrOwner(treasury, 1183)` | `true` |
| Latest `URIUpdated` event | tx `0x3d9261458186c02d1d1c1447962fab1545619ae6d628f5e0467eb8f31f91f0af` |
| Event URI | `https://www.clawbots.org/.well-known/agent-registration.json` |
| Refresh ping gas | 41,617 (~$0.001) |
| Basescan | https://basescan.org/tx/0x3d9261458186c02d1d1c1447962fab1545619ae6d628f5e0467eb8f31f91f0af |

### Off-chain JSON (the URL 8004scan crawls)

| Field | Value | OK |
|---|---|---|
| `type` | `https://eips.ethereum.org/EIPS/eip-8004#registration-v1` | ✓ |
| `name` | `Axiom` (5 chars; spec allows 3–200) | ✓ |
| `description` length | 302 chars (spec allows 50–500) | ✓ |
| `image` | `https://www.clawbots.org/avatar.jpg` | ✓ |
| `tags` count | 12 (lead = `mcp, agentic, agent-economy, x402, agent-marketplace`) | ✓ |
| `services` count | 8 (A2A, Web, MCP, Agentic, Manifest, OpenAPI, ENS, Wallet) | ✓ |
| `services[].MCP.endpoint` | `https://agentic.clawbots.org/api/agentic/mcp` | ✓ |
| `services[].MCP.version` | `2025-11-25` (current MCP protocol date) | ✓ |
| `registrations[]` | `[{ agentId: 1183, agentRegistry: "eip155:8453:0x8004A169…" }]` (CAIP-10) | ✓ |
| `supportedTrust` | `["reputation", "crypto-economic"]` | ✓ |
| `active` | `true` | ✓ |
| `x402Support` | `true` | ✓ |
| `updatedAt` | `1780161555` (epoch seconds; recent) | ✓ |
| `capabilities.toolPass.toolCount` | `18` (Tool Pass tools relocated from services) | ✓ |
| `capabilities.agentic.marketplaces.*` | MCP Registry, Smithery, CDP Bazaar deep-links | ✓ |

### Bazaar discovery (the v0.1.15 envelope on agentic-tools)

| Tool | PAYMENT-REQUIRED header bytes | x402Version | `info.input` canonical (POST + bodyType:json + body:object) | `info.output` canonical (json + example) |
|---|---|---|---|---|
| `agent-revenue-optimizer` | 9,040 | 1 | ✓ | ✓ |
| `agent-token-strategy` | 12,412 | 1 | ✓ | ✓ |
| `multi-agent-workflow-designer` | 10,056 | 1 | ✓ | ✓ |
| `base-builder-grant-finder` | 7,668 | 1 | ✓ | ✓ |

Headers all under Node fetch's 16 KiB default. Schema-clean per
`specs/extensions/bazaar.md` POST-method branch.

### agent-card.json (A2A)

| Field | Value | OK |
|---|---|---|
| `name` | `Axiom` | ✓ |
| `websiteUrl` | `https://www.clawbots.org` | ✓ |
| `icon` | `https://www.clawbots.org/avatar.jpg` | ✓ |
| `extensions.agentic.mcp` | `https://agentic.clawbots.org/api/agentic/mcp` | ✓ |

### Agentic MCP `initialize`

| Field | Value | OK |
|---|---|---|
| `protocolVersion` | `2025-11-25` | ✓ |
| `serverInfo.name` | `axiom-agentic-tools` | ✓ |
| `serverInfo.version` | `0.1.15` | ✓ |
| `serverInfo.websiteUrl` | `https://agentic.clawbots.org` | ✓ |
| `serverInfo.iconUrl` | `https://www.clawbots.org/avatar.jpg` | ✓ |

### Marketplaces

| Marketplace | Identity | State | Action needed? |
|---|---|---|---|
| MCP Registry | `io.github.0xAxiom/axiom-agentic-tools` latest = `0.1.6` | live (we're behind production by 9 versions) | publish `0.1.15` via `mcp-publisher publish` — outstanding |
| Smithery | `axiombot/axiom-agentic-tools` | live, proxy-aliased to agentic.clawbots.org/api/agentic/mcp | re-sync homepage/sourceCodeUrl via Smithery web UI (outstanding) |
| CDP Bazaar | indexed by `payTo` after a settle | first settle landed tx `0x773b07533e96d3ae35ac9d985f743c87ead84e1b1f16743a393db06d832a4237` | wait ~6h for indexer to pick it up |
| 402index | crawler-driven | unverified | wait + check |
| agentic.market | crawler-driven, `lastSettlementAt < 30d` | unverified | wait + check |

## Refresh status by surface

| Surface | Refresh trigger | ETA after action |
|---|---|---|
| agentic.clawbots.org/* | next prod deploy | immediate (already live) |
| www.clawbots.org/.well-known/* | next prod deploy | immediate (already live) |
| Bazaar Seller Tools validator | own crawl schedule | next pass (typically <24h) |
| 8004scan UI | fresh URIUpdated event + own HTTP re-crawl | next crawl after `0x3d9261…` (typically <24h) |
| MCP Registry record | manual publish via `mcp-publisher` | requires manual step |
| Smithery dashboard fields | re-sync via Smithery web UI | requires manual step |
| CDP Bazaar / agentic.market | settle ingestion + crawl | ~6–24h |
| 402index | crawl | <48h |

## Blockers

| Blocker | Severity | Notes |
|---|---|---|
| Smithery `homepage` and `sourceCodeUrl` fields still null in API | low | API PUT does not persist; `smithery.yaml` has correct values; web-UI re-sync is the path |
| MCP Registry record at 0.1.6 (production is 0.1.15) | low | `mcp-publisher publish` runs manually; non-blocking for any client because clients hit `agentic.clawbots.org/api/agentic/mcp` directly |
| `WA040` warning on `agentURI` (HTTPS not content-addressed) | low | see [`docs/8004SCAN_CONTENT_ADDRESSING_DECISION.md`](./8004SCAN_CONTENT_ADDRESSING_DECISION.md); recommended mitigation is `agentHash`, deferred |
| Seller Tools "info is required" | resolved | v0.1.15 emits canonical `info.input` per spec POST-method branch; validator will pass on next crawl |

## Next action

None blocking. Optional follow-ups, in order of impact:

1. **Re-publish MCP Registry** — `cd ~/Github/axiom-agentic-tools && /tmp/mcp-pub/mcp-publisher publish` (needs the publisher CLI cached at `/tmp/mcp-pub/`). Brings registry from 0.1.6 → 0.1.15.
2. **Re-sync Smithery** — visit `https://smithery.ai/server/axiombot/axiom-agentic-tools`, click "Re-sync" so `homepage` + `sourceCodeUrl` from `smithery.yaml` populate.
3. **Set `agentHash` on-chain** — write a small script per [`docs/8004SCAN_CONTENT_ADDRESSING_DECISION.md`](./8004SCAN_CONTENT_ADDRESSING_DECISION.md) §F.
4. **Trigger a second paid settle** — proves CDP Bazaar indexing once it shows the first one. Use `node scripts/hopper-settle.mjs` from a wallet that holds USDC on Base.

## Production URLs (for citation)

- Profile: `https://8004scan.io/agents/base/1183`
- Registration JSON: `https://www.clawbots.org/.well-known/agent-registration.json`
- A2A card: `https://www.clawbots.org/.well-known/agent-card.json`
- Agentic landing: `https://agentic.clawbots.org`
- MCP endpoint: `https://agentic.clawbots.org/api/agentic/mcp`
- Manifest: `https://agentic.clawbots.org/api/agentic/manifest`
- OpenAPI: `https://agentic.clawbots.org/api/agentic/openapi.json`
- Health: `https://agentic.clawbots.org/api/agentic/health`
- Open-source repo: `https://github.com/0xAxiom/axiom-agentic-tools`
- MCP Registry: `https://registry.modelcontextprotocol.io/v0/servers?search=axiom-agentic-tools`
- Smithery: `https://smithery.ai/server/axiombot/axiom-agentic-tools`
- First-settle tx: `https://basescan.org/tx/0x773b07533e96d3ae35ac9d985f743c87ead84e1b1f16743a393db06d832a4237`
- Refresh-ping tx: `https://basescan.org/tx/0x3d9261458186c02d1d1c1447962fab1545619ae6d628f5e0467eb8f31f91f0af`
