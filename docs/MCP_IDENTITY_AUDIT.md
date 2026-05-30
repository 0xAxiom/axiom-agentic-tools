# MCP Identity Audit

**Date:** 2026-05-30
**Goal:** `agentic.clawbots.org/api/agentic/mcp` is the ONLY canonical MCP endpoint exposed through ERC-8004 metadata, `agentURI`, `agent-registration.json`, and 8004scan-facing surfaces. Tool Pass functionality preserved but no longer advertised as an MCP service.

## Verdict

> **✓ PASS — single canonical MCP identity confirmed on every surface.**

The parent `www.clawbots.org/api/mcp` Tool Pass catalog continues to serve
NFT-Pass holders directly (unchanged), but is no longer listed as a second
"MCP" service in the discovery surfaces 8004scan / Bazaar / agent crawlers
consume.

## Per-surface state

| # | Surface | Reads MCP from | Value | Pass |
|---|---|---|---|---|
| 1 | On-chain `agentURI(1183)` (ERC-8004 registry `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`) | the JSON URL stored on-chain | `https://www.clawbots.org/.well-known/agent-registration.json` | ✓ |
| 2 | `agent-registration.json` `services[name="MCP"]` | committed JSON behind that URL | `https://agentic.clawbots.org/api/agentic/mcp` (v `2025-11-25`) | ✓ |
| 3 | `agent-registration.json` `services[name="MCP-Catalog"]` | — | **REMOVED** (was the duplicate Tool Pass surface) | ✓ |
| 4 | `agent-registration.json` total services | — | `26` (was 27 before collapse; +4 agentic, −5 = catalog row removed) | ✓ |
| 5 | `agent-card.json` `extensions.agentic.mcp` | committed JSON | `https://agentic.clawbots.org/api/agentic/mcp` | ✓ |
| 6 | `agent-card.json` `extensions.mcp.url` | (legacy block, Tool Pass) | unchanged — still points at parent `/api/mcp` for the Tool Pass extension only | ✓ (scoped to Tool Pass holders, not advertised as primary) |
| 7 | Live MCP server `serverInfo.name` | `initialize` round-trip | `axiom-agentic-tools` | ✓ |
| 8 | Live MCP server `serverInfo.version` | `initialize` round-trip | `0.1.6` | ✓ |
| 9 | Live MCP server `serverInfo.protocolVersion` | `initialize` round-trip | `2025-11-25` | ✓ |
| 10 | Live MCP server `serverInfo.websiteUrl` | `initialize` round-trip | `https://agentic.clawbots.org` | ✓ |
| 11 | Live MCP server `serverInfo.iconUrl` | `initialize` round-trip | `https://www.clawbots.org/avatar.jpg` | ✓ |
| 12 | MCP Registry `io.github.0xAxiom/axiom-agentic-tools` latest version | registry API | `0.1.6` (published 2026-05-30 via `mcp-publisher login github` + `publish`) | ✓ |
| 13 | MCP Registry `remotes[0].url` | registry record | `https://agentic.clawbots.org/api/agentic/mcp` | ✓ |
| 14 | MCP Registry `icons[0].src` | registry record | `https://www.clawbots.org/avatar.jpg` | ✓ |
| 15 | MCP Registry `websiteUrl` | registry record | `https://agentic.clawbots.org` | ✓ |
| 16 | Smithery `connections[0].deploymentUrl` | Smithery API | `https://axiom-agentic-tools--axiombot.run.tools` (Smithery's proxy in front of agentic) | ✓ |
| 17 | Smithery `iconUrl` | Smithery API | `https://api.smithery.ai/.../icon` (Smithery proxies the canonical avatar) | ✓ |

## What changed in this pass

1. **`generate-tool-surfaces.mjs:194-204`** in the parent website repo: dropped
   the `MCP-Catalog` service entry that advertised `www.clawbots.org/api/mcp`
   as a second MCP. Single `MCP` entry remains, pointing at the agentic lane.
   Comment block updated to spell out the policy.
2. **MCP Registry publish:** `0.1.6` posted (was stuck at `0.1.4`) via
   `mcp-publisher login github -token <gh-pat>` + `mcp-publisher publish`.

## Verify

```bash
# 1. ONE MCP entry in agent-registration.json
curl -s https://www.clawbots.org/.well-known/agent-registration.json \
  | jq '[.services[]|select(.name|test("MCP";"i"))]'
# → [{ "name": "MCP", "endpoint": "https://agentic.clawbots.org/api/agentic/mcp", "version": "2025-11-25" }]

# 2. live MCP serverInfo
curl -s -X POST https://agentic.clawbots.org/api/agentic/mcp \
  -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize"}' \
  | jq '.result.serverInfo'

# 3. MCP Registry has 0.1.6
curl -s "https://registry.modelcontextprotocol.io/v0/servers?search=axiom-agentic-tools" \
  | jq '[.servers[]|select(.server.name|test("axiom-agentic"))][-1].server.version'
# → "0.1.6"
```

## Tool Pass preservation note

Tool Pass holders calling `https://www.clawbots.org/api/mcp` directly see
no change — that surface is untouched. The 18 ERC-8257 tools continue to
serve via that endpoint with their existing NFT-gated SIWE auth. The only
behavioral change is that *agent-crawlers and 8004scan* no longer see
two MCP identities; they see one (`agentic`).

8004scan crawl ETA: <24h on its next cycle.
