# axiom-agentic-tools

> Axiom's **agentic.market / x402 Bazaar / MCP / 402index** tool lane.
> x402-first. MCP-first. No NFT pass. Pay-per-call USDC on Base.

This repo is a **separate lane** from the ERC-8257 Tool Pass tools at
`~/Github/axiom/website/api/_tools/` (clawbots.org). That lane is for
on-chain provenance / OpenSea-native registration / Tool Pass holders.

This lane is for the **agent-economy marketplace**:

- Discoverable through `agentic.market`, the Coinbase x402 Bazaar, and `402index.io`.
- Callable via plain x402 HTTP, MCP (Claude Code / Cursor / Codex / Cline / Windsurf), or A2A.
- No API keys. No accounts. No NFT requirement. Pay USDC on Base per call.

## Surfaces

| URL | Purpose |
|---|---|
| `GET  /api/agentic/manifest` | Machine-readable list of every tool in this lane (the `AgenticToolDescriptor` array). |
| `GET  /api/agentic/openapi.json` | OpenAPI 3.1 schema covering all tools. |
| `GET  /api/agentic/health` | Lightweight health probe. |
| `POST /api/agentic/mcp` | MCP JSON-RPC server (`initialize`, `tools/list`, `tools/call`). |
| `POST /api/agentic/tools/:slug` | x402-paid tool invocation. |
| `GET  /.well-known/agentic/manifest` → manifest | Conventional discovery surface. |
| `GET  /.well-known/agentic/openapi.json` → openapi | Conventional discovery surface. |
| `GET  /.well-known/agentic/mcp` → mcp | Conventional discovery surface. |

## Payment flow (x402)

1. Client calls `POST /api/agentic/tools/<slug>` without an `X-PAYMENT` header.
2. Server validates the request body. If the body is malformed, returns **400** — **no payment ever charged**.
3. If the body is valid, server returns canonical x402 **402** envelope describing `payTo`, `asset` (USDC on Base), `maxAmountRequired`.
4. Client signs a USDC `transferWithAuthorization` and re-sends the request with `X-PAYMENT: <base64 authorization>`.
5. Server calls the facilitator `/verify` → `/settle`. On success, executes the tool and returns the result with `X-PAYMENT-RESPONSE` set.

The facilitator URL is configurable via `X402_FACILITATOR_URL`. Default is the
**CDP facilitator** (Coinbase Developer Platform), which is what agentic.market
and the Coinbase Bazaar index from.

## Tool catalog (MVP — 5 tools)

| Slug | Price | Purpose |
|---|---|---|
| `agent-revenue-optimizer` | $0.10 | Improve x402 revenue for a publisher: pricing, bundling, marketplace listing gaps, 7-day action plan. |
| `agent-token-strategy` | $0.15 | Token utility design for an autonomous agent (non-security framing, sinks/sources, launch readiness). |
| `multi-agent-workflow-designer` | $0.10 | Compose a workflow across agents + tools given budget/latency/trust constraints. |
| `base-builder-grant-finder` | $0.05 | Ranked grants / accelerators / hackathons for a Base builder. |
| `repo-health-for-agents` | $0.10 | Audit a GitHub repo for agent/tool marketplace readiness. |

Each tool ships with a full `AgenticToolDescriptor v1` (schema in `api/_lib/descriptor.mjs`).

## Local development

```bash
cp .env.example .env
npm install
npm run dev   # vercel dev (requires `vercel link` once)
```

## Validation

```bash
npm run validate   # surface-consistency check
npm test           # smoke tests against local dev server
```

## Deploy

```bash
vercel --prod
```

The repo is wired to its own Vercel project (do **not** deploy to the
clawbots.org project). After deploy, set the discovery aliases in DNS
(`agentic.clawbots.org` → this project) and submit the `manifest` URL to
agentic.market and the MCP Registry.

## What this lane does NOT do

- Does not require an AXIOM Tool Pass NFT.
- Does not register tools on the ERC-8257 ToolRegistry (that's the other lane).
- Does not share `payTo` policy with the other lane in code, even though both
  default to the same treasury — both can be repointed independently.
- Does not depend on the clawbots.org domain. Discoverable as its own host.
