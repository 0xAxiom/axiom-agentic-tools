# Architecture

> Axiom's agentic-market tool lane. Standalone Vercel ESM repo. x402 + MCP.
> No NFT pass. CDP facilitator by default.

## Goal

Be discoverable through:

- **agentic.market** (Coinbase x402 frontend)
- **x402 Bazaar** (CDP discovery index)
- **402index.io** (protocol-agnostic paid-API directory)
- **MCP Registry** (`registry.modelcontextprotocol.io`)
- **Smithery** (`smithery.ai`)

Be callable from:

- Plain x402 HTTP (any agent that can sign EIP-3009)
- MCP clients (Claude Code, Cursor, Codex, Cline, Windsurf)
- A2A via the wrapped manifest

## Why a separate lane

The clawbots.org tool lane at `~/Github/axiom/website/api/_tools/` is
ERC-8257-first, Tool-Pass-first, on-chain-provenance-first. Agents on
agentic.market want a simpler value contract: send USDC, get structured
output, no NFT prerequisite.

Mixing the two would either dilute the Tool Pass holder benefit (bad for
NFT economy) or starve the agentic.market lane of marketplace discoverability
signals (bad for adoption). Keeping them separate lets each optimize for its
own indexer.

## High-level pipeline

```
agent                                                Vercel function
 │                                                    │
 │ POST /api/agentic/tools/agent-revenue-optimizer    │
 │ ────────────────────────────────────────────────►  │
 │                                                    │ 1. CORS preflight
 │                                                    │ 2. method allowlist (POST only)
 │                                                    │ 3. INPUT VALIDATION  ← 400 BEFORE 402
 │                                                    │ 4. deprecation check
 │                                                    │ 5. gate.checkAccess
 │ ◄──────────  402 { x402Version:1, accepts:[...] }  │    ↳ no X-PAYMENT → 402 envelope
 │                                                    │
 │ sign EIP-3009 USDC transferWithAuthorization       │
 │                                                    │
 │ POST /api/agentic/tools/agent-revenue-optimizer    │
 │   X-PAYMENT: <base64 authorization>                │
 │ ────────────────────────────────────────────────►  │
 │                                                    │ 5b. facilitator.verify  ← CDP
 │                                                    │ 5c. facilitator.settle  ← CDP indexes us
 │                                                    │ 6. handler({input, ...})
 │                                                    │ 7. OUTPUT VALIDATION
 │                                                    │ 8. respond 200
 │ ◄──────────  200 { ...structured result... }       │    + X-PAYMENT-RESPONSE
 │              X-PAYMENT-RESPONSE: <base64>          │
```

## Source of truth

```
tools/<slug>/spec.mjs        ── exports the AgenticToolDescriptor v1
tools/<slug>/handler.mjs     ── exports the async handler
        │
        │ npm run prebuild (scripts/generate-manifest.mjs)
        ▼
public/.well-known/agentic/
  manifest.json              ── aggregated catalog (every discovery surface reads this)
  openapi.json               ── OpenAPI 3.1 covering all tools
  tools/<slug>.json          ── single-tool deep link

        │
        │ runtime (read by Vercel functions)
        ▼
GET  /api/agentic/manifest        ── serves manifest.json
GET  /api/agentic/openapi.json    ── serves openapi.json
GET  /api/agentic/health          ── { ok, toolCount, facilitatorIsCdp, mcpProtocolVersion }
POST /api/agentic/mcp             ── JSON-RPC 2025-11-25 (in-process dispatch)
POST /api/agentic/tools/:slug     ── x402-paid execution
```

## MCP dispatch — in-process

`POST /api/agentic/mcp` calls `tools/call` IN-PROCESS via `registry.invoke`.
NOT a fresh HTTP round-trip. That means:

- **One paywall enforcement site.** `route.mjs` is the only place
  `gate.checkAccess` runs. MCP and HTTP cannot disagree about whether a
  call is paid.
- **No double-fetch latency.** Saves 100–300ms.
- **No unbounded outbound spend.** The server is never a paying client
  of itself in MVP. If a `tools/call` arrives without `X-PAYMENT`,
  `registry.invoke` returns the 402 envelope; the MCP handler surfaces it
  as `{ isError: true, content: [...] }` with the full `accepts[]` block
  so the agent can sign and retry on the HTTP transport.

Phase 2 may add a feature-flagged "agent pays" mode behind a daily budget cap.

## x402 details

- **Facilitator**: `https://api.cdp.coinbase.com/platform/v2/x402` (CDP).
  Public `x402.org/facilitator` works for verify/settle but is NOT indexed
  by the Coinbase Bazaar — switching is the highest-leverage discoverability
  fix.
- **Asset**: USDC on Base (`0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`).
- **Network**: `base` (mainnet). `base-sepolia` allowed in dev.
- **Scheme**: `exact` (EIP-3009 `transferWithAuthorization`, gasless).
- **Pay-to**: `0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5` (Axiom treasury).
- **EIP-712 domain**: `{ name: "USD Coin", version: "2" }` — must match what
  USDC reports on Base. If mismatched, every signature fails `/verify`.
- **maxTimeoutSeconds**: 60–120 (tighter than the website's 300; limits
  replay window).
- **Bazaar v2 extension**: included on every paid endpoint:
  ```json
  {
    "extensions": {
      "bazaar": {
        "discoverable": true,
        "info": { "description": "...", "input": {"$ref":"..."}, "output": {"example": {...}} },
        "schema": "https://raw.githubusercontent.com/coinbase/x402/main/specs/extensions/bazaar/v2.schema.json",
        "routeTemplate": "/api/agentic/tools/:slug"
      }
    }
  }
  ```

## Validate-before-pay invariant

A malformed request is rejected with HTTP **400** BEFORE the gate ever runs.
This is enforced in `route.mjs` (input validation runs before `checkAccess`)
and verified by both `scripts/validate.mjs` and `test/smoke.mjs`.

A caller can probe the schema with garbage input for free; only valid bodies
trigger a 402.

## Error envelope

Every non-2xx, non-402 response is:

```json
{ "success": false, "code": "<safe_code>", "message": "<safe_message>", "requestId": "<uuid>" }
```

Raw facilitator detail, stack traces, and upstream error text NEVER reach
the response body. They go to structured stderr only (`api/_lib/errors.mjs`).

## Output validation

Handler responses are validated against the tool's `outputSchema` AFTER
execution. If the handler drifts, the route layer returns **500
output_schema_violation** even though the caller paid. This is intentional
for MVP — it enforces the no-slop bar. Phase 2 may add automated refunds
for output-validation failures.

## Logging

Single-line JSON to stdout/stderr via `api/_lib/log.mjs`. Per request:

```json
{"level":"info","ts":"...","requestId":"...","slug":"...","version":"...","tier":"payment","status":200,"ms":342,"payer":"0x...","tx":"0x..."}
```

Vercel ingests. `jq` parseable. No external metrics dependency in MVP.

## Deploy

Vercel project `axiom-agentic-tools`. Node 20+ ESM. Env vars (set via
`vercel env`):

| Env var | Value |
|---|---|
| `X402_FACILITATOR_URL` | `https://api.cdp.coinbase.com/platform/v2/x402` |
| `CDP_API_KEY_ID`       | (from CDP dashboard) |
| `CDP_API_KEY_SECRET`   | (from CDP dashboard) |
| `X402_PAY_TO`          | `0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5` |
| `X402_NETWORK`         | `base` |
| `BASE_RPC_URL`         | `https://mainnet.base.org` |
| `PUBLIC_BASE_URL`      | `https://axiom-agentic.vercel.app` (or aliased subdomain) |

After deploy, the discovery surfaces live at:

- `https://axiom-agentic.vercel.app/api/agentic/manifest`
- `https://axiom-agentic.vercel.app/api/agentic/openapi.json`
- `https://axiom-agentic.vercel.app/api/agentic/mcp`
- `https://axiom-agentic.vercel.app/.well-known/agentic/manifest`
- `https://axiom-agentic.vercel.app/.well-known/402index-verify.txt`

See `DISCOVERY.md` for the marketplace listing playbook.

## What this lane does NOT do

- No NFT Tool Pass gate.
- No ERC-8257 on-chain registration in this repo (the other lane owns that).
- No SIWE auth.
- No streaming responses (every endpoint is request/response).
- No webhooks. No long-running tasks. No background jobs. Each call is bounded
  by `maxDuration: 60` in `vercel.json`.
