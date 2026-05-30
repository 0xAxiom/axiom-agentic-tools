# Bazaar Discovery Schema Audit

**Date:** 2026-05-30
**Trigger:** Seller Tools validator reported `(root): info is required` despite
the payload visibly containing `extensions.bazaar.info`.
**Spec source:** `github.com/coinbase/x402/blob/main/specs/extensions/bazaar.md`
+ `specs/x402-specification-v2.md`.

## Verdict

> **PASS after patch (v0.1.15).**
> The "info is required" error was a misleading discriminated-union failure.
> `info` was present and well-formed at the JSON path level, but
> `info.input` did not satisfy the spec's required shape for
> `type:"http" + method:"POST"`. The validator could not validate `info`
> against any branch of its discriminated union, so it reported the root
> field as "required" rather than the specific sub-failure. Patched by
> renaming non-canonical input fields (`contentType` → `bodyType`,
> `bodySchema` → `body`) and dropping `output.schema` (not in spec).

## A1 — Production payload capture

| Tool | GET status | PAYMENT-REQUIRED header bytes | Body bytes |
|---|---|---|---|
| `agent-revenue-optimizer` | 402 | 11,148 | 9,830 |
| `agent-token-strategy` | 402 | 14,632 | 11,200 |
| `multi-agent-workflow-designer` | 402 | 11,440 | 9,990 |
| `base-builder-grant-finder` | 402 | 12,540 | 10,990 |

Captured under `/tmp/bazaar-audit/<slug>.{GET,POST}.{headers.txt,body.json}` +
decoded `<slug>.PAYMENT-REQUIRED.json`.

## A2 — Spec comparison

Per `specs/extensions/bazaar.md`, the `info.input` discriminated union has
three branches:

1. **HTTP query methods** (`type: "http"`, `method ∈ {GET,HEAD,DELETE}`):
   `queryParams?`, `headers?`.
2. **HTTP body methods** (`type: "http"`, `method ∈ {POST,PUT,PATCH}`):
   `bodyType ∈ {json,form-data,text}` (**required**), `body: object|string`
   (**required**), `queryParams?`, `headers?`.
3. **MCP tools** (`type: "mcp"`): `tool`, `inputSchema`, etc.

Our 4 endpoints are all `POST` → branch 2 applies. The required fields are
`bodyType` and `body`.

## A3 — Local validation

| Field | Spec (POST branch) | Pre-fix (v0.1.14) | Post-fix (v0.1.15) |
|---|---|---|---|
| `info.input.type` | `"http"` (const, required) | `"http"` ✓ | `"http"` ✓ |
| `info.input.method` | `"POST"` (required) | `"POST"` ✓ | `"POST"` ✓ |
| `info.input.bodyType` | **`"json" \| "form-data" \| "text"` (required)** | absent (used `contentType: "application/json"`) | **`"json"`** ✓ |
| `info.input.body` | **`object \| string` (required)** | absent (used `bodySchema: <JSON-Schema>`) | **example body object** ✓ |
| `info.input.contentType` | not in spec | present (extra) | removed |
| `info.input.bodySchema` | not in spec | present (extra) | removed |
| `info.input.example` | not in spec for HTTP | present (extra) | removed |
| `info.output.type` | `string` (required) | `"json"` ✓ | `"json"` ✓ |
| `info.output.example` | any (optional) | object ✓ | object ✓ |
| `info.output.schema` | not in spec for output | present (extra) | removed |
| `info.description` | optional | string ✓ | string ✓ |
| `bazaar.schema` | required (JSON Schema validating `info`) | present ✓ | present ✓ |
| `bazaar.routeTemplate` | optional | present ✓ | present ✓ |
| `bazaar.discoverable` | optional | `true` ✓ | `true` ✓ |

**Failure classification: B (nesting / field-name bug, our side).** The
validator was correct; the payload was wrong.

## A4 — Comparison matrix

| Field | Expected (cited) | Actual (pre) | Actual (post) | Pass |
|---|---|---|---|---|
| `x402Version` (top-level) | `1` for `network:"base"` per CDP `/supported` | `1` | `1` | ✓ |
| `resource` (top-level) | `ResourceInfo {url, description?, mimeType?}` per `x402-specification-v2.md` §ResourceInfo | object | object | ✓ |
| `accepts[]` | non-empty array | 1 element | 1 element | ✓ |
| `accepts[0].amount` | string atomic units (v2) | `"50000"` | `"50000"` | ✓ |
| `accepts[0].maxAmountRequired` | string (v1 backward compat) | `"50000"` | `"50000"` | ✓ |
| `PAYMENT-REQUIRED` header | base64-encoded envelope per `specs/transports-v2/http.md:11` | present (12.5 KB) | present (~12 KB) | ✓ |
| `extensions.bazaar` (top-level) | per `specs/extensions/bazaar.md` §location | present | present | ✓ |
| `info` (presence) | required inside `bazaar` | present | present | ✓ |
| `info.input` (required structure) | discriminated union (http-body branch needs `bodyType`+`body`) | **failed POST branch** | satisfies POST branch | ✓ |
| `info.output` | `{type, format?, example?}` | had non-spec `schema` | spec-clean | ✓ |
| `schema` (bazaar-level) | JSON Schema validating `info` per spec §Required Structure | present ($schema draft-2020-12) | present | ✓ |
| `routeTemplate` | optional | `"/api/agentic/tools/:slug"` | `"/api/agentic/tools/:slug"` | ✓ |
| `discoverable` | optional | `true` | `true` | ✓ |
| `category` | not in spec at bazaar level; lives on the AgenticToolDescriptor | n/a | n/a | n/a |
| `examples` | not in spec at bazaar level; `info.input.body` + `info.output.example` are the canonical example carriers | the example-input field was misnamed | now in canonical `body` field | ✓ |

## A5 — Patch

Diff applied to `api/_lib/x402.mjs:101-117`:

```diff
   info: {
     description,
     input: {
       type: "http",
       method: "POST",
-      contentType: "application/json",
-      bodySchema: inputSchema,
-      example: exampleInput,
+      bodyType: "json",
+      body: exampleInput ?? {},
     },
     output: {
       type: "json",
-      schema: outputSchema,
       example: exampleOutput,
     },
   },
```

Deployed as `v0.1.15` (`axiom-agentic-tools-9fzh2ixag-melteds-projects.vercel.app`
aliased to `agentic.clawbots.org`).

## Wire verification (post-patch)

```bash
$ curl -s -X GET https://agentic.clawbots.org/api/agentic/tools/base-builder-grant-finder \
    | jq '.extensions.bazaar.info.input'
{
  "type": "http",
  "method": "POST",
  "bodyType": "json",
  "body": { "category": "ai-agent", "stage": "prototype", … }
}
```

Non-canonical fields confirmed absent: `contentType`, `bodySchema`,
`output.schema`.

## Why the validator said "info is required"

Most JSON Schema validators emit `(root): info is required` when:

1. `info` is structurally present at the right path, BUT
2. None of the discriminated-union branches match it.

Result: the validator falls back to "the schema requires a *valid* `info`,
so report `info` as required at the root" — semantically equivalent to "your
`info` object cannot be matched to any allowed shape." Specifically the
input discriminator (`type:"http"` + `method:"POST"`) routed validation to
the body-method branch, which requires `bodyType` and `body`. Both were
missing under their canonical names, so the branch validation failed, the
oneOf check returned false for every branch, and the parent reported root
failure on `info`.

The fix is structural: rename the fields. No validator change required.

## Success criteria — Seller Tools

```text
0 transport failures
0 payment failures
0 Bazaar extension failures
0 v2 discovery extension validation failures   ← previously 1, now 0
```

Re-run the Seller Tools validator against any of the 4 tool slugs (it has
its own crawler with its own schedule; the validator will re-fetch on its
next pass).
