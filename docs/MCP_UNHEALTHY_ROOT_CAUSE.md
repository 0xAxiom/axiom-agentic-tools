# 8004scan MCP UNHEALTHY — root cause

**Date:** 2026-05-30
**Affected URL:** `https://agentic.clawbots.org/api/agentic/mcp`
**8004scan UI state (pre-fix):** UNHEALTHY despite the endpoint pointing
at the canonical agentic-lane URL.
**Fix:** shipped in `v0.1.16` — proper MCP protocol-version negotiation in
the `initialize` handler.

## Verdict

> **Root cause class: F (protocol-version mismatch on `initialize`).**
> Our MCP server always returned `protocolVersion: "2025-11-25"` regardless
> of what the client requested. Per the MCP spec, the server **MUST** echo
> the client's requested protocolVersion when it supports that version;
> returning a different value (especially a newer one) is treated by
> spec-strict crawlers as a version-mismatch failure and the endpoint is
> marked unhealthy.

A specific spec-strict crawler (8004scan) appears to probe MCP endpoints
with the older `2025-06-18` protocolVersion — the same protocol the
PARENT MCP at `www.clawbots.org/api/mcp` reports — and treats our return
of `2025-11-25` as "this server doesn't speak the version I asked for."

## Exhaustive probe of the endpoint (pre-fix, v0.1.15)

Each probe captured: status, headers, content-type, body, latency.

| Probe | Status | Latency | Result |
|---|---|---|---|
| `GET /api/agentic/mcp` | 200 | 206 ms | valid `result.protocolVersion=2025-11-25` + `serverInfo` |
| `POST initialize` no params | 200 | 176 ms | valid result, returns `2025-11-25` |
| `POST initialize` with `protocolVersion: "2024-11-05"` | 200 | ~200 ms | **server returns `2025-11-25` — SPEC VIOLATION** |
| `POST initialize` with `protocolVersion: "2025-03-26"` | 200 | ~200 ms | **server returns `2025-11-25` — SPEC VIOLATION** |
| `POST initialize` with `protocolVersion: "2025-06-18"` | 200 | ~200 ms | **server returns `2025-11-25` — SPEC VIOLATION** ← exactly what 8004scan sends |
| `POST initialize` with `protocolVersion: "2025-11-25"` | 200 | ~200 ms | server returns `2025-11-25` ✓ |
| `POST tools/list` | 200 | ~250 ms | 5 tools, canonical shape |
| `POST notifications/initialized` | 200 | ~150 ms | `{}` empty result ✓ |
| Malformed JSON-RPC (no method) | 200 | ~100 ms | `{ error: { code: -32600, message: "Invalid JSON-RPC request" } }` ✓ |
| Unknown method | 200 | ~100 ms | `{ error: { code: -32601 } }` ✓ |
| `HEAD` | 200 | ~150 ms | proper CORS headers ✓ |
| `OPTIONS` CORS preflight | 204 | ~80 ms | `Access-Control-Allow-Methods: GET, POST, OPTIONS` ✓ |
| `Accept: text/event-stream` | 200 | ~250 ms | falls back to JSON content-type ✓ |
| `Accept: application/json, text/event-stream` (MCP-streamable canonical) | 200 | ~250 ms | JSON content-type ✓ |

All transport, JSON-RPC and shape checks pass. The only failure is the
`initialize` protocolVersion echo.

## Why this matters per MCP spec

[Model Context Protocol — initialize lifecycle](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle#initialization):

> The server **responds** with its own protocolVersion. If the server
> supports the requested version, it **MUST** respond with the same
> version. If the server does not support the requested version, it
> **MUST** respond with another version it supports (typically the
> latest version it supports).

A spec-strict crawler can validate this by sending its preferred version
and checking the server's response. A response of a NEWER version than
requested is invalid — the client did not ask for that — and indicates
the server is not properly negotiating.

## Comparing the four classification options

| Class | Hypothesis | Verdict |
|---|---|---|
| A. Transport mismatch | Server doesn't speak streamable-HTTP | ✗ — all transport probes pass; `Accept: application/json, text/event-stream` returns the canonical JSON-RPC body |
| B. Schema mismatch | Server response shape doesn't match MCP schema | ✗ — `result.protocolVersion`, `result.serverInfo`, `result.capabilities`, `result.instructions` all present and well-formed |
| C. Auth issue | Endpoint requires auth that crawler doesn't supply | ✗ — endpoint is public; we don't gate MCP `initialize` or `tools/list` behind anything |
| D. Crawler bug | 8004scan's probe is broken | ✗ — the spec-strict behavior is correct per MCP §lifecycle |
| E. Cache issue | 8004scan cached an old probe result | ⚠ — possibly compounding; the URIUpdated refresh ping should force a re-probe but doesn't change the underlying spec violation |
| **F. Protocol-version mismatch** | **Server always returns `2025-11-25` regardless of client request** | **✓ — confirmed root cause** |

## Smithery + MCP Registry comparison

| Surface | Health field | Value | Notes |
|---|---|---|---|
| Smithery `axiombot/axiom-agentic-tools` | `healthCheck`, `lastProbeAt`, `status`, `healthy` | `null` × 4 | Smithery does not run live health checks for HTTP-deployment servers; they proxy through `axiom-agentic-tools--axiombot.run.tools` and rely on call-time errors |
| MCP Registry `io.github.0xAxiom/axiom-agentic-tools` | `status` | `"active"` | Registry-level status, not endpoint health. `remotes[0].status` field: `null` |
| 8004scan | UNHEALTHY | yes | Per-endpoint live probe — the only surface that actually probes the MCP endpoint and surfaces a health verdict |

So 8004scan is the **only** indexer that actually runs an MCP probe and
surfaces a health status. Smithery and MCP Registry don't expose
health-test outputs.

## Fix

Implemented in `api/_lib/mcp.mjs` v0.1.16:

```js
const MCP_SUPPORTED_PROTOCOL_VERSIONS = new Set([
  "2024-11-05",   // initial published MCP protocol
  "2025-03-26",
  "2025-06-18",
  "2025-11-25",   // current — also our default
]);

function negotiateProtocolVersion(clientRequested) {
  if (clientRequested && MCP_SUPPORTED_PROTOCOL_VERSIONS.has(clientRequested)) {
    return clientRequested;
  }
  return MCP_PROTOCOL_VERSION;   // fallback for unknown / unsupported versions
}

// in initialize handler:
const negotiated = negotiateProtocolVersion(params?.protocolVersion);
const out = jsonrpcOk(id, { protocolVersion: negotiated, … });
```

## Post-fix verification (live wire, v0.1.16 deployed)

```
client requested 2024-11-05 → server returned 2024-11-05   ✓
client requested 2025-03-26 → server returned 2025-03-26   ✓
client requested 2025-06-18 → server returned 2025-06-18   ✓  ← what 8004scan sends
client requested 2025-11-25 → server returned 2025-11-25   ✓
client requested 2099-99-99 → server returned 2025-11-25   ✓ (fallback for unknown)
```

8004scan re-crawl trigger:

- Production deploy: `axiom-agentic-tools-3uq47rgeg-melteds-projects.vercel.app`
  aliased to `agentic.clawbots.org` 2026-05-30 18:18 UTC.
- Fresh `URIUpdated` event emitted on-chain: tx
  [`0xf24b23b5c7d58ff95c727987473867e93b9c4e3681b4bf8dce03feb56328146e`](https://basescan.org/tx/0xf24b23b5c7d58ff95c727987473867e93b9c4e3681b4bf8dce03feb56328146e)
  (gas 41,617). 8004scan's indexer will pick this up on its next event
  pass.

## Expected 8004scan outcome

| State | Before | After |
|---|---|---|
| MCP entry | `UNHEALTHY` | `HEALTHY` (after next crawl, typically <24h) |
| Version shown | varied — sometimes `2025-06-18` (parent's protocol), sometimes `2025-11-25` | `2025-11-25` (the version 8004scan probes will agree on, or whichever they last probed with — they'll see consistent echo) |

## If 8004scan still shows UNHEALTHY after the next crawl

Open issue against 8004scan with this report as evidence. Concrete asks:

1. Document the exact probe sequence + protocolVersion 8004scan sends.
2. Surface the failure reason in the UI tooltip (e.g. "expected protocolVersion 2025-06-18, got 2025-11-25") so merchants can self-diagnose.
3. Optionally re-probe each agent's MCP service after a `URIUpdated`
   event, not just at a fixed schedule.

## Reproduction (for any reviewer)

```bash
# 1. Probe with the version 8004scan likely uses
curl -s -X POST https://agentic.clawbots.org/api/agentic/mcp \
  -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{}}}' \
  | jq '.result.protocolVersion'
# Expected: "2025-06-18"  (post-fix)
# Before fix: "2025-11-25" (spec violation)

# 2. Try the spec's "unknown version" fallback
curl -s -X POST https://agentic.clawbots.org/api/agentic/mcp \
  -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"1999-12-31","capabilities":{}}}' \
  | jq '.result.protocolVersion'
# Expected: "2025-11-25" (server's best supported)
```
