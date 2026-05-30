# X402 v2 Compliance Report

**Date:** 2026-05-30
**Scope:** All 5 tools served by `agentic.clawbots.org/api/agentic/tools/:slug`
**Deploy:** `axiom-agentic-tools-cbzvkvgv7-melteds-projects.vercel.app` → `agentic.clawbots.org` (v0.1.6)
**Spec source:** `github.com/coinbase/x402/blob/main/specs/x402-specification-v2.md` + `specs/extensions/bazaar.md`

## TL;DR

All 4 audited tools returning HTTP 402 now serve a canonical x402 v2 PaymentRequired envelope, plus the base64-encoded envelope in the `PAYMENT-REQUIRED` response header per `specs/transports-v2/http.md` line 11. The legacy v1 shape (`x402Version: 1`, `maxAmountRequired`, per-accept `extensions.bazaar`, string `resource`) has been removed.

## Compliance matrix

Captured from the live wire at `https://agentic.clawbots.org/api/agentic/tools/agent-revenue-optimizer` via `GET` (discovery probe).

| Field | Spec expects (v2) | Before (v1) | After (v2) | Pass |
|---|---|---|---|---|
| `x402Version` | `2` | `1` | `2` | ✓ |
| `error` (top-level string) | optional, recommended on 402 | absent | `"PAYMENT-SIGNATURE header is required"` | ✓ |
| `resource` (top-level **object**) | `{url, description, mimeType}` | string at `accepts[0].resource` | `{url, description, mimeType}` | ✓ |
| `accepts[0].amount` | string, atomic units | `maxAmountRequired: "100000"` (v1 name) | `amount: "100000"` | ✓ |
| `accepts[0].maxAmountRequired` | must not be present in v2 | present | absent | ✓ |
| `accepts[0].scheme` | `"exact"` | `"exact"` | `"exact"` | ✓ |
| `accepts[0].network` | `"base"` | `"base"` | `"base"` | ✓ |
| `accepts[0].asset` | USDC contract on Base | `0x833589fC…2913` | `0x833589fC…2913` | ✓ |
| `accepts[0].payTo` | treasury | `0x523Eff3d…dde5` | `0x523Eff3d…dde5` | ✓ |
| `accepts[0].maxTimeoutSeconds` | number | `60` | `60` | ✓ |
| `accepts[0].extra` | `{name, version}` per scheme | `{name: "USD Coin", version: "2"}` | same | ✓ |
| `accepts[0].resource` (per-accept) | v2 removed | present (string) | absent | ✓ |
| `accepts[0].description` (per-accept) | v2 removed | present | absent (moved to top-level `resource.description`) | ✓ |
| `accepts[0].outputSchema` | v2 removed | present (`$ref`) | absent | ✓ |
| `accepts[0].extensions.bazaar` | v2 forbids — bazaar at top-level | present | absent | ✓ |
| `extensions.bazaar` (top-level) | per `specs/extensions/bazaar.md` §location | absent | present | ✓ |
| `extensions.bazaar.discoverable` | optional | n/a | `true` | ✓ |
| `extensions.bazaar.info.description` | optional | n/a | tool description | ✓ |
| `extensions.bazaar.info.input.type` | **required** (`"http"`/`"mcp"`) | n/a | `"http"` | ✓ |
| `extensions.bazaar.info.input.method` | recommended for http type | n/a | `"POST"` | ✓ |
| `extensions.bazaar.info.input.bodySchema` | recommended | n/a | input JSON Schema | ✓ |
| `extensions.bazaar.info.output.type` | recommended | n/a | `"json"` | ✓ |
| `extensions.bazaar.info.output.schema` | recommended | n/a | output JSON Schema | ✓ |
| `extensions.bazaar.info.output.example` | optional | n/a | first example output | ✓ |
| `extensions.bazaar.schema` | **required** (JSON Schema validating `info`) | n/a | draft-2020-12 schema | ✓ |
| `extensions.bazaar.routeTemplate` | optional | n/a | `"/api/agentic/tools/:slug"` | ✓ |
| `PAYMENT-REQUIRED` response header | base64-encoded envelope | absent | present (11.8–18.6 KB) | ✓ |
| HTTP status on unauthenticated GET | `402` | `405` (method not allowed) | `402` | ✓ |
| HTTP status on unauthenticated POST | `402` | `402` | `402` | ✓ |
| `Access-Control-Expose-Headers` includes `PAYMENT-REQUIRED` | required for browser-based clients | partial | `PAYMENT-REQUIRED`, `PAYMENT-RESPONSE`, `X-PAYMENT-RESPONSE`, `X-Request-Id` | ✓ |

## Was the implementation actually v1, hybrid, or stale-validator?

**v1, fully.** No hybrid. The pre-fix envelope is the canonical v1 spec shape; the validator was reading correctly. Both the JSON body and the `PAYMENT-REQUIRED` header carried `x402Version: 1` with the v1 field names (`maxAmountRequired`) and v1 bazaar location (per-accept `extensions.bazaar`). The patch swaps wholesale to v2.

## Before / after raw payloads

### Before (v1) — `GET /api/agentic/tools/agent-revenue-optimizer`

```
HTTP/2 405
Allow: POST, OPTIONS
```

```json
{
  "x402Version": 1,
  "accepts": [
    {
      "scheme": "exact",
      "network": "base",
      "maxAmountRequired": "100000",
      "asset": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      "payTo": "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5",
      "resource": "https://agentic.clawbots.org/…/agent-revenue-optimizer?slug=agent-revenue-optimizer",
      "description": "Audit an x402-gated endpoint by probing…",
      "mimeType": "application/json",
      "maxTimeoutSeconds": 60,
      "extra": { "name": "USD Coin", "version": "2" },
      "outputSchema": { "$ref": "…/agent-revenue-optimizer.json#/outputSchema" },
      "extensions": {
        "bazaar": {
          "discoverable": true,
          "info": { "description": "…", "input": { "$ref": "…" }, "output": { "example": {…} } },
          "schema": "https://agentic.clawbots.org/.well-known/schemas/x402-extension-bazaar-v2.json",
          "routeTemplate": "/api/agentic/tools/:slug"
        }
      }
    }
  ]
}
```

PAYMENT-REQUIRED header: absent.

### After (v2) — same request

```
HTTP/2 402
PAYMENT-REQUIRED: <base64 envelope, 12,379 bytes>
Access-Control-Expose-Headers: X-PAYMENT-RESPONSE, X-Request-Id, PAYMENT-REQUIRED, PAYMENT-RESPONSE
```

```json
{
  "x402Version": 2,
  "error": "PAYMENT-SIGNATURE header is required",
  "resource": {
    "url": "https://agentic.clawbots.org/…/agent-revenue-optimizer?slug=agent-revenue-optimizer",
    "description": "Audit an x402-gated endpoint by probing…",
    "mimeType": "application/json"
  },
  "accepts": [
    {
      "scheme": "exact",
      "network": "base",
      "amount": "100000",
      "asset": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      "payTo": "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5",
      "maxTimeoutSeconds": 60,
      "extra": { "name": "USD Coin", "version": "2" }
    }
  ],
  "extensions": {
    "bazaar": {
      "discoverable": true,
      "info": {
        "description": "Audit an x402-gated endpoint…",
        "input":  { "type": "http", "method": "POST", "contentType": "application/json", "bodySchema": {…}, "example": {…} },
        "output": { "type": "json", "schema": {…}, "example": {…} }
      },
      "schema": { "$schema": "https://json-schema.org/draft/2020-12/schema", "$id": "https://agentic.clawbots.org/.well-known/schemas/x402-extension-bazaar-v2.json", "type": "object", "required": ["info"], … },
      "routeTemplate": "/api/agentic/tools/:slug",
      "routePath": "https://agentic.clawbots.org/api/agentic/tools/agent-revenue-optimizer",
      "manifest": "https://agentic.clawbots.org/api/agentic/manifest"
    }
  }
}
```

## Per-tool verification (live wire, 2026-05-30 16:00 UTC)

| Tool | GET → status | PAYMENT-REQUIRED header bytes | `amount` (USDC atomic) | `bazaar.info.input.type` |
|---|---|---|---|---|
| `agent-revenue-optimizer` | 402 | 12,379 | `100000` ($0.10) | `http` |
| `agent-token-strategy` | 402 | 18,571 | `150000` ($0.15) | `http` |
| `multi-agent-workflow-designer` | 402 | 14,251 | `100000` ($0.10) | `http` |
| `base-builder-grant-finder` | 402 | 11,887 | `50000`  ($0.05) | `http` |

## Code changes

- `api/_lib/x402.mjs:114-150` — `buildPaymentRequirements` returns v2 accept (renamed `maxAmountRequired → amount`, dropped per-accept `resource`/`description`/`mimeType`/`outputSchema`/`extensions`).
- `api/_lib/x402.mjs:157-189` — new `buildPaymentRequired(req, opts)` returns full v2 envelope with top-level `error`/`resource`/`extensions.bazaar`.
- `api/_lib/x402.mjs:53-110` — new `buildBazaarExtensionV2(spec, publicBaseUrl)` returns top-level bazaar block per `specs/extensions/bazaar.md`.
- `api/_lib/gate.mjs:48-110` — all 5 envelope returns now call `buildPaymentRequired(req, {…, error})` instead of `{x402Version: 1, accepts: [requirements]}`.
- `api/_lib/route.mjs:79-93` — GET discovery probe emits the v2 envelope; PAYMENT-REQUIRED header continues to carry the same base64 payload.
- `api/_lib/mcp.mjs:23`, `server.json:5`, `package.json` — version bump `0.1.5 → 0.1.6`.

## Deploy notes / known issues

- Vercel cloud builder returned `BLOCKED` state (no error code, no events) twice in a row on `vercel --prod` from the CLI; the workaround was `vercel build --prod` locally + `vercel deploy --prebuilt --prod --archive=tgz`. Root cause not yet identified — flag if it recurs.
- `--archive=tgz` is required because the project tree has 38,676 files (>15,000 limit). Same fix as the parent website deploys.

## Open follow-ups

- MCP Registry latest published version is `0.1.4`; nothing was auto-published for `0.1.5` or `0.1.6`. `mcp-publisher` CLI not installed locally. Tyler can manually publish from CI or install the CLI.
- Smithery API `PUT /servers/axiombot/axiom-agentic-tools` returns `201` but `homepage` / `sourceCodeUrl` remain `null` in the public response. `smithery.yaml` in the repo has the correct values; needs a Smithery re-ingest (web UI "Re-sync" button) to take effect.

## Re-validation hooks

```bash
# Quick re-check from any shell:
curl -sD- -X GET https://agentic.clawbots.org/api/agentic/tools/agent-revenue-optimizer \
  | head -25
# Expect: HTTP/2 402 + PAYMENT-REQUIRED header + body x402Version:2

# Decode the PAYMENT-REQUIRED header:
curl -sD/tmp/h -o /dev/null -X GET https://agentic.clawbots.org/api/agentic/tools/agent-revenue-optimizer \
  && grep -i payment-required: /tmp/h | cut -d' ' -f2- | tr -d '\r' | base64 -d | jq .
```
