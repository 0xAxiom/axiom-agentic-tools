# 8004scan Current-Profile Audit

**Date:** 2026-05-30
**Live snapshot:** captured at 16:45 UTC after the v0.1.15 deploy
+ services-refocus deploy + URIUpdated refresh ping.

## Surfaces inspected

| Surface | URL | Status |
|---|---|---|
| Agent registration | `https://www.clawbots.org/.well-known/agent-registration.json` | HTTP 200 |
| Agent card (A2A) | `https://www.clawbots.org/.well-known/agent-card.json` | HTTP 200 |
| Agentic manifest | `https://agentic.clawbots.org/api/agentic/manifest` | HTTP 200 |
| Agentic MCP | `https://agentic.clawbots.org/api/agentic/mcp` | HTTP 200 (initialize round-trip) |
| Agentic OpenAPI | `https://agentic.clawbots.org/api/agentic/openapi.json` | HTTP 200 |
| Agentic landing | `https://agentic.clawbots.org` | HTTP 200 |
| 8004scan profile | `https://8004scan.io/agents/base/1183` | will reflect refresh on next crawl |

## agent-registration.json — current shape

```json
{
  "type": "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
  "name": "Axiom",
  "description": "Axiom is a Base-native autonomous agent platform exposing MCP and x402 services for agent builders. Public capabilities include agent monetization, workflow design, token strategy, grant discovery, and agent readiness analysis. Tool Pass infrastructure remains available as a separate ERC-8257 surface.",
  "image": "https://www.clawbots.org/avatar.jpg",
  "version": "1.0.0",
  "category": "agent-infrastructure",
  "documentation": "https://agentic.clawbots.org",
  "sourceCode": "https://github.com/0xAxiom/axiom-agentic-tools",
  "license": "MIT",
  "tags": ["mcp","agentic","agent-economy","x402","agent-marketplace","bazaar","smithery","automation","a2a","base","autonomous-agent","tool-pass"],
  "x402Support": true,
  "updatedAt": 1780161452,
  "services": [
    { "name": "A2A",      "endpoint": "https://www.clawbots.org/.well-known/agent-card.json", "version": "0.3.0" },
    { "name": "Web",      "endpoint": "https://www.clawbots.org" },
    { "name": "MCP",      "endpoint": "https://agentic.clawbots.org/api/agentic/mcp",      "version": "2025-11-25" },
    { "name": "Agentic",  "endpoint": "https://agentic.clawbots.org",                      "version": "0.1.14" },
    { "name": "Manifest", "endpoint": "https://agentic.clawbots.org/api/agentic/manifest",  "version": "agentic.tools/v1" },
    { "name": "OpenAPI",  "endpoint": "https://agentic.clawbots.org/api/agentic/openapi.json", "version": "3.1.0" },
    { "name": "ENS",      "endpoint": "axiombotx.base.eth",                                 "version": "v1" },
    { "name": "Wallet",   "endpoint": "eip155:8453:0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5" }
  ],
  "registrations": [
    { "agentId": 1183, "agentRegistry": "eip155:8453:0x8004A169FB4a3325136EB29fA0ceB6D2e539a432" }
  ],
  "supportedTrust": ["reputation","crypto-economic"],
  "active": true,
  "capabilities": {
    "toolPass":  { "registry":"eip155:8453:0x265BB…", "passContract":"0xfc9c…", "catalog":"https://www.clawbots.org/tools", "toolCount":18, "tools":[ … 18 slugs … ] },
    "agentic":   { "manifest":"…", "mcp":"…", "openapi":"…", "landing":"…", "marketplaces":{ "mcpRegistry":"…", "smithery":"…", "bazaar":"…" } }
  }
}
```

## What was outdated (now fixed)

| Finding | Severity | State |
|---|---|---|
| `services[]` included 18 ERC-8257 tool endpoints at top level — drowned out the agent identity | HIGH | resolved; moved to `capabilities.toolPass.tools` |
| Description led with "AI agent tool surface" + endpoint count — Tool Pass-led positioning | HIGH | resolved; rewritten to autonomous-agent statement |
| Tags led with `wallet-risk`, `gas-oracle`, `nft-intel` — Tool Pass-era taxonomy | HIGH | resolved; lead tags now `mcp / agentic / agent-economy / x402 / agent-marketplace / bazaar / smithery / a2a / base / autonomous-agent` |
| `services` mixed identity entries (`A2A`, `MCP`, `Agentic`, `ENS`, `agentWallet`) with per-endpoint Tool Pass rows | HIGH | resolved; 8 canonical identity rows only |
| Two MCP entries (parent catalog + agentic lane) | MED | resolved earlier (P0-02); single canonical `MCP` row, parent serves Tool Pass holders directly without being advertised |
| Missing `x402Support` boolean | MED | resolved; `true` |
| Missing `updatedAt` freshness signal | LOW | resolved; unix-seconds populated at generation time |
| `documentation` pointed at `/tools` (Tool Pass catalog) | MED | resolved; → `https://agentic.clawbots.org` |
| `sourceCode` pointed at parent monorepo (`0xAxiom/axiom`) | MED | resolved; → `0xAxiom/axiom-agentic-tools` (the open-source agentic repo) |
| `category` = `"defi,security,analytics,tools"` (multi-domain catalog flavor) | LOW | resolved; `"agent-infrastructure"` |
| Marketplace listings not surfaced at all in JSON | LOW | resolved; `capabilities.agentic.marketplaces` deep-links MCP Registry, Smithery, CDP Bazaar |
| **WA040** — `agentURI` is HTTPS, not content-addressed | INFO | open follow-up; see [`docs/8004SCAN_CONTENT_ADDRESSING_DECISION.md`](./8004SCAN_CONTENT_ADDRESSING_DECISION.md) |
| `agentHash` not set on-chain (mitigates WA040 without IPFS migration) | INFO | open follow-up |

## What remains (intentional, low-severity)

| Item | Rationale |
|---|---|
| `image` is JPEG (best-practice prefers PNG/SVG/WebP) | The canonical avatar is `avatar.jpg`. JPEG is on the supported-scheme list; preference is "preferred", not required. Re-encoding the avatar is a separate visual-design decision. |
| `supportedTrust` lists 2 of 4 spec values (`reputation`, `crypto-economic`) | Honest — we do not run TEE attestation, do not have a meaningful social-graph trust. |
| `tags` retains `tool-pass` at the tail | Tool Pass is still a real surface (ERC-8257 holders use it); honest categorisation. Leading tags are agentic; the Tool Pass tag stays for crawler completeness. |
| `Wallet` service endpoint uses CAIP-10 string instead of an `agentWallet` reserved type | Spec accepts CAIP-10 strings directly; the reserved `agentWallet` setter is not exposed on this contract impl. |

## Other surfaces (Phase 1 sanity)

| Surface | Field | Value | OK? |
|---|---|---|---|
| `agent-card.json` | `websiteUrl` | `https://www.clawbots.org` | ✓ (added 2026-05-30) |
| `agent-card.json` | `icon` | `https://www.clawbots.org/avatar.jpg` | ✓ |
| `agent-card.json` | `extensions.agentic.mcp` | canonical agentic MCP | ✓ |
| agentic MCP `initialize.serverInfo` | `name`, `version`, `protocolVersion`, `websiteUrl`, `iconUrl` | `axiom-agentic-tools`, `0.1.15`, `2025-11-25`, `https://agentic.clawbots.org`, `https://www.clawbots.org/avatar.jpg` | ✓ |
| agentic OpenAPI `info` | `title`, `version`, `servers[0].url` | `Axiom Agentic Tools`, `0.1.15`, `https://agentic.clawbots.org/api/agentic` | ✓ |
| agentic manifest | reachable + Bazaar-discoverable | yes | ✓ |
| agentic landing meta | `og:url`, `og:image` | canonical | ✓ |
