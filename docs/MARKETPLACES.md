# Marketplace submission status

> Tracks every directory we want to be listed on, current status, and the
> exact unblock command or URL.

| Surface | Status | Unblock |
|---|---|---|
| **MCP Registry** (`registry.modelcontextprotocol.io`) | ✅ LIVE — `io.github.0xAxiom/axiom-agentic-tools` v0.1.1 active | n/a |
| **402index.io** | ✅ VERIFIED — services_count: 0 (pre-Bazaar-settle) | Wait for hourly crawl after first paid settle |
| **mcp.so** | ⏳ SUBMITTED — issue [chatmcp/mcpso#2570](https://github.com/chatmcp/mcpso/issues/2570) | Wait for reviewer merge |
| **CDP Bazaar / agentic.market** | ⚠️ wired but `resources: []` | First paid settle via `node scripts/self-pay-first-settle.mjs` |
| **Smithery** | ⚠️ BLOCKED — namespace OAuth | Sign in to smithery.ai with the GitHub account that owns the 0xAxiom org, then `npx -y @smithery/cli@latest mcp publish https://agentic.clawbots.org/api/agentic/mcp -n 0xAxiom/axiom-agentic-tools` |
| **Glama.ai** | ⚠️ BLOCKED — web form | Operator visits `https://glama.ai/mcp/add`; paste repo URL `https://github.com/0xAxiom/axiom-agentic-tools`; claim profile under `0xAxiom` GitHub org for Official badge |
| **Cline marketplace** | ⚠️ BLOCKED — needs 400×400 PNG logo + Cline-verified install | (1) Generate `400x400.png` logo from `avatar.jpg`; (2) operator opens [this submission form](https://github.com/cline/mcp-marketplace/issues/new?template=mcp-server-submission.yml) with repo URL + logo + check both testing boxes |
| **Cursor (cursor.directory + cursor.com/marketplace)** | ⚠️ BLOCKED — submission via Cursor team | Operator visits `https://cursor.directory/submit` (or [their submission form](https://cursor.com/docs/marketplace/submission)) with repo URL + MCP config block |
| **Anthropic Directory** (`claude.ai/directory`) | ⚠️ BLOCKED — editorial review | Operator submits via `claude.com/docs/connectors/building` flow; requires remote URL + OAuth-or-open-access classification + short description |
| **Claude marketplaces** (`claudemarketplaces.com`) | ⚠️ BLOCKED — community marketplace | Operator submits via `claudemarketplaces.com/submit` web form |
| **Windsurf marketplace** | ⚠️ BLOCKED — Codeium support | Operator submits via `docs.windsurf.com/windsurf/cascade/mcp` submission flow |

## Auto-pickup expectations (no action needed)

After v0.1.1 publish to MCP Registry, the following surfaces typically
ingest within 7 days via passive crawl:

- mcp.so (if the manual submission stalls)
- glama.ai (manual submission still recommended for Official badge)
- mcp-marketplace.io
- fastmcp.me

## Order of priority

1. **First paid settle** → unblocks CDP Bazaar + agentic.market + 402index ranking
2. **Smithery (operator OAuth)** → unblocks the largest power-user discovery surface
3. **clawbots.org cross-link push** → unblocks existing-audience funnel (single git push)
4. **Cline + Cursor + Windsurf** → IDE-MCP install surfaces; each ~5 min once logo exists
5. **Anthropic Directory + claudemarketplaces.com** → long-tail community discovery

## Helpful commands

```bash
# Check current MCP Registry entry
curl -s 'https://registry.modelcontextprotocol.io/v0/servers?search=0xAxiom' \
  | jq '.servers[] | select(.server.name == "io.github.0xAxiom/axiom-agentic-tools")'

# Check 402index status
curl -s 'https://402index.io/api/v1/claim' -X POST \
  -H 'content-type: application/json' \
  -d '{"domain":"agentic.clawbots.org"}'

# Check CDP Bazaar indexing
node scripts/check-bazaar-indexing.mjs

# Trigger MCP Registry republish (after server.json bump)
gh workflow run publish-mcp-registry -R 0xAxiom/axiom-agentic-tools -f dry_run=false
```
