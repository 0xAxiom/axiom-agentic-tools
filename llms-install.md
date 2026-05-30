# Install instructions for AI agents

> Single-paste install for `axiom-agentic-tools` on every supported MCP client.
> Remote streamable-http; no `npx`, no Docker, no local runtime.

## Why this server

Five JSON-output tools for builders shipping agentic services on Base.
Pay-per-call USDC on Base via Coinbase CDP x402. No API keys. No accounts.
No NFT pass. One audit tool (`repo-health-for-agents`) is **free** with a
50-calls-per-IP-per-day limit.

| Tool | Price | What you'd call it for |
|---|---:|---|
| `agent-revenue-optimizer` | $0.10 | "audit my x402 endpoint for pricing / discoverability / envelope issues" |
| `agent-token-strategy` | $0.15 | "design a non-security token spec for my agent (allocations + contracts)" |
| `multi-agent-workflow-designer` | $0.10 | "compose an executable DAG of x402/MCP/REST tools under a budget" |
| `repo-health-for-agents` | free | "score this GitHub repo for agent-marketplace / MCP / x402 readiness" |
| `base-builder-grant-finder` | $0.05 | "what Base ecosystem grants/hackathons close soonest for my project" |

## Claude Code

```bash
claude mcp add --transport http axiom https://agentic.clawbots.org/api/agentic/mcp
```

That's it. No env vars. Claude Code's Tool Search uses the server-level
`instructions` block we emit to know when to surface these tools.

## Cursor

Add this to `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "axiom-agentic-tools": {
      "url": "https://agentic.clawbots.org/api/agentic/mcp"
    }
  }
}
```

Or use the **Add to Cursor** deeplink on https://agentic.clawbots.org.

## Cline

Add to your Cline MCP servers config:

```json
{
  "mcpServers": {
    "axiom-agentic-tools": {
      "url": "https://agentic.clawbots.org/api/agentic/mcp",
      "transport": "streamable-http"
    }
  }
}
```

## Windsurf (Codeium Cascade)

Add to `~/.codeium/windsurf/mcp_config.json`:

```json
{
  "mcpServers": {
    "axiom-agentic-tools": {
      "serverUrl": "https://agentic.clawbots.org/api/agentic/mcp"
    }
  }
}
```

## OpenAI Agent Builder (visual)

In the canvas, drag an MCP node and paste:

```
https://agentic.clawbots.org/api/agentic/mcp
```

server_label: `axiom-agentic-tools`

## OpenAI Agents SDK (Python)

```python
from agents.mcp.server import MCPServerStreamableHttp

axiom_server = MCPServerStreamableHttp(
    params={"url": "https://agentic.clawbots.org/api/agentic/mcp"},
    cache_tools_list=True,
)

# In your Agent:
agent = Agent(
    name="my-agent",
    instructions="Use axiom-agentic-tools for x402/marketplace/grant tasks.",
    mcp_servers=[axiom_server],
)
```

## Paying for calls

Free tools (`repo-health-for-agents`) work with no setup.

For paid tools, your MCP client needs an x402-aware HTTP client. The
canonical options:

- **TypeScript**: `npm i x402-fetch viem` then `wrapFetchWithPayment(fetch, walletClient)`
- **Python**: `pip install x402` then `X402Client(private_key=..., network="base")`
- **Just curl + manual signing**: see https://agentic.clawbots.org/api/agentic/openapi.json `x-codeSamples` per tool

The 402 envelope describes a USDC transfer on Base via EIP-3009
`transferWithAuthorization`. Sign it; replay with `X-PAYMENT` header;
the server settles through the CDP facilitator and returns 200.

## Preview tier (free, qualifies the buyer before paying)

Three paid tools expose `?preview=1` returning a strict subset of the full
output — no payment required, rate-limited 10/h per IP:

- `agent-revenue-optimizer?preview=1` → just the verdict + 3 `current_state` signals
- `multi-agent-workflow-designer?preview=1` → step count + total cost estimate
- `base-builder-grant-finder?preview=1` → single soonest-deadline program

Use these to confirm shape + decide before paying.

## Discovery + provenance

- Manifest (codeSamples + mcpClient configs inline): https://agentic.clawbots.org/api/agentic/manifest
- OpenAPI 3.1 with `x-codeSamples`: https://agentic.clawbots.org/api/agentic/openapi.json
- Stats snapshot: https://agentic.clawbots.org/api/agentic/stats
- Health: https://agentic.clawbots.org/api/agentic/health
- MCP Registry entry: `io.github.0xAxiom/axiom-agentic-tools` (status: active, v0.1.1)
- 402index: verified
- Repo (MIT): https://github.com/0xAxiom/axiom-agentic-tools
