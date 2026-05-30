# ROOT_CAUSE — x402 v1 vs v2 wire envelope

**Date:** 2026-05-30
**Status:** Production correct under current ecosystem constraints. Agentic
Market Seller Tools' v2 validator and CDP's v1-only facilitator are in real
conflict. **No fully-compliant hybrid is currently possible.** Recommendation:
stay on v1 until CDP /supported lists v2. Document, do not change.

## TL;DR

> **CDP only supports `x402Version: 1` for `network:"base"` today** (verified
> live via `/platform/v2/x402/supported`). x402-fetch generates payment
> payloads using whatever `x402Version` the server advertises in the 402 body.
> If we set `x402Version: 2`, CDP's `/verify` returns 400 Bad Request
> (schema rejection) and settlement fails. We must keep `x402Version: 1` on
> the wire even though the rest of the envelope follows the v2 shape (top-
> level `resource{}`, top-level `extensions.bazaar`, accept-level both
> `amount` and `maxAmountRequired`). Agentic Market Seller Tools sees the
> top-level `1` and flags v2 compliance — that warning is the cost of CDP
> compatibility. Switching would break revenue.

## 1. Production wire capture (live, 17:30 UTC)

Captured via raw `curl -X POST` to all 4 paid tool slugs at
`https://agentic.clawbots.org/api/agentic/tools/<slug>` with valid request
bodies.

| Field | `agent-revenue-optimizer` | `agent-token-strategy` | `multi-agent-workflow-designer` | `base-builder-grant-finder` |
|---|---|---|---|---|
| `x402Version` | `1` | `1` | `1`* | `1` |
| top-level `resource.url` | object ✓ | object ✓ | object ✓ | object ✓ |
| top-level `extensions.bazaar` | ✓ | ✓ | ✓ | ✓ |
| `accepts[0].amount` (v2) | `100000` | `150000` | `100000` | `50000` |
| `accepts[0].maxAmountRequired` (v1) | `100000` | `150000` | `100000` | `50000` |
| `accepts[0].resource` (v1 string) | URL string ✓ | URL string ✓ | URL string ✓ | URL string ✓ |
| `accepts[0].description` (v1) | string ✓ | string ✓ | string ✓ | string ✓ |
| `accepts[0].mimeType` (v1) | `application/json` | `application/json` | `application/json` | `application/json` |
| `PAYMENT-REQUIRED` header bytes | 9,040 | 12,412 | 10,056 | 7,668 |

*`multi-agent-workflow-designer` returned 400 on my stub input (validation
ran ahead of envelope build) — GET-probe path returned the same shape as
the other three.

## 2. Live system version research (2026-05-30)

| System | Probe | What I observed |
|---|---|---|
| **CDP `/supported` (base)** | `useFacilitator({createFacilitatorConfig(...)})`.supported() | **`{network:"base", scheme:"exact", x402Version: 1}` only.** No v2 entry for base anywhere in the kinds array. |
| **CDP `/verify` (v1 stub payload)** | Live verify call with a syntactically valid v1 paymentPayload + v1 paymentRequirements | Returns `self_send_not_allowed` (business-rule rejection — schema accepted). |
| **CDP `/verify` (v2 stub payload)** | Live verify call with a v2 paymentPayload + v2 paymentRequirements | Returns **400 Bad Request** (schema rejection — CDP does not understand v2). |
| **CDP `/verify` (real-world)** | First-settle ran 2026-05-30 (tx `0x773b07533e…`) with v1 envelope | ✓ verify passes, settle succeeds. |
| **coinbase/x402 spec** | `specs/x402-specification-v2.md` | Defines `x402Version: 2` envelope shape. **Silent on facilitator compatibility timeline.** |
| **coinbase/x402 spec** | `specs/extensions/bazaar.md` | Shows v2 envelopes in examples. **Does not define hybrid mode.** |
| **x402 Foundation v2 spec** | `github.com/x402-foundation/x402/main/specs/x402-specification-v2.md` | "x402Version: 2 must be sent". Status: aspirational (target date `2025-12-9`). No mandatory adoption date. No facilitator obligations stated. |
| **Agentic Market Seller Tools** | reported by user 2026-05-30 | Validator expects `x402Version: 2` strict; warns on `1`. |
| **`x402-fetch@1.2.0`** (latest) | source `node_modules/x402-fetch/dist/esm/index.mjs:22` | `const { x402Version, accepts } = await response.json();` — reads version from server response, generates matching-version payload. Handles both v1 and v2. |
| **`x402` (`x402-python`) `2.12.0`** (latest pip) | `pypi.org/project/x402/2.12.0/` | Homepage now `github.com/x402-foundation/x402` (foundation not Coinbase). Schema location 404s on direct fetch; likely refactored. Treats version as caller-provided. |
| **`@coinbase/x402@2.1.0`** (latest npm) | `node_modules/@coinbase/x402/dist/esm/index.mjs` | Provides only `createFacilitatorConfig` + `createAuthHeader`. Does not constrain `x402Version`. |
| **`x402@1.2.0`** (server SDK on npm) | `node_modules/x402/dist/esm/...` | `useFacilitator` is version-agnostic; relays whatever payload + requirements you hand it. |

## 3. Compatibility matrix

| System          | Expected `x402Version`               | Evidence |
|---|---|---|
| **CDP facilitator** | **`1`** | `/supported` (Base) returns only `x402Version: 1`. Verify with v2 → 400. Verify with v1 → schema-accepted. |
| **CDP Bazaar discovery indexer** | **`1` (de facto)** | Indexes the merchant after a `/settle` succeeds — CDP's settle only accepts v1 payloads on Base, so Bazaar-indexed merchants are v1 in practice. |
| **Agentic Market Seller Tools** | **`2` (strict)** | Per user-reported validator output 2026-05-30: "expected: x402Version = 2 / actual: x402Version = 1". |
| **x402 Foundation spec** | **`2` (aspirational, target `2025-12-9`)** | foundation v2 spec; silent on facilitator compatibility timeline. |
| **`x402-fetch` (npm `1.2.0`)** | **Mirrors server's advertised version** | Reads `body.x402Version` and generates matching payload. v2-capable but v2-untested in our flow. |
| **`x402` (pip `2.12.0`)** | **Mirrors caller-supplied version** | No fixed enforcement at construction; schemas defer to inputs. |
| **`@coinbase/x402` (npm `2.1.0`)** | **Version-agnostic** | Auth + facilitator wiring only; the version comes from the caller. |
| **`x402` server SDK (npm `1.2.0`)** | **Version-agnostic** | `useFacilitator` passes through; version is on caller. |

## 4. Why we emit `x402Version: 1`

`x402-fetch` reads `body.x402Version` from the server's 402 response and
generates a matching-version `paymentPayload`. CDP's `/verify` rejects v2
payloads with 400 Bad Request. Therefore:

- **If we set `x402Version: 2`** → x402-fetch generates v2 paymentPayload →
  CDP returns 400 → no settlement → no revenue → no CDP Bazaar indexing.
- **If we set `x402Version: 1`** → x402-fetch generates v1 paymentPayload →
  CDP processes → settlement lands → Bazaar indexes. (Confirmed by first
  settle on 2026-05-30, tx `0x773b07533e…`.)

The cost of choosing v1: Agentic Market Seller Tools flags one v2-compliance
warning. The cost of choosing v2: zero settlements, zero revenue.

## 5. Is there a "compliant hybrid"?

**No.** Three approaches were considered and rejected:

| Approach | Outcome |
|---|---|
| Top-level `x402Version: 2`, accept-level v1 fields ("client picks") | x402-fetch reads only top-level → generates v2 → CDP 400 |
| Discovery envelope (GET) v2, settlement envelope (POST) v1 | x402-fetch reads version on first response (which is the discovery envelope) → uses it for the settlement attempt → same v2 → CDP 400 |
| Two `accepts[]` entries, one v1 and one v2 | x402-fetch's `paymentRequirementsSelector` picks ONE entry, top-level `x402Version` still single-valued — version conflict not resolved by multiple accepts |

There is no hybrid envelope shape that satisfies both Seller Tools' strict v2
check and CDP's v1-only `/verify` simultaneously.

What the **current** envelope does (and the best available compromise):

- Top-level `x402Version: 1` — so x402-fetch / CDP path works
- Top-level `resource{url, description, mimeType}` — v2 shape, satisfies any
  v2 validator that doesn't strict-check the version field
- Top-level `extensions.bazaar` — v2 location, satisfies Bazaar indexer
- Accept-level `amount` (v2) AND `maxAmountRequired` (v1) — both names
  present
- Accept-level `resource: <string>` + `description` + `mimeType` — v1 fields
  so v1 clients (x402-fetch) don't break
- Accept-level NO `extensions.bazaar` — moved to top-level, prevents
  envelope blowing past Node's 16 KiB header limit

This is the maximum overlap possible between the two specs given the
current ecosystem state.

## 6. Recommendation: long-term solution

| Path | Effort | When viable | Recommendation |
|---|---|---|---|
| **A. Wait for CDP v2** | none | when `/platform/v2/x402/supported` lists `{network:"base", x402Version: 2}` | **Recommended.** Set up a daily watcher (see Discovery Watch §CDP /supported) to detect the change automatically. |
| **B. Switch to a different facilitator** | medium | now if needed for testing only | x402.org public facilitator might accept v2. But it does NOT index to Coinbase Bazaar, so production revenue would lose indexing. Test-only. |
| **C. File compliance request with Agentic Market** | low | now | Ask Seller Tools to accept v1 envelopes that carry v2-shape fields as "v2-compatible-pending-facilitator-support". |
| **D. Implement feature-flagged v2 mode** | medium | now, behind `X402_VERSION=2` env var | Lets us flip to v2 the moment CDP supports it without a code change. |

## 7. What we did NOT change

Per Tyler's directive ("Do not change versions until compatibility is
proven"), this audit produced no envelope changes. Production stays on
the hybrid v1+v2 envelope advertising `x402Version: 1`. Bazaar discovery
spec compliance was already raised to canonical in v0.1.15 (separate
`info.input.bodyType`/`body` fix).

## 8. Open follow-up actions (not blockers)

1. Add a **daily cron** to query CDP `/supported` and alert if/when `base` +
   `x402Version: 2` appears. This is exactly the discovery-watch use case
   Tyler described in the next directive.
2. Add an `X402_VERSION` env-var override path in `api/_lib/x402.mjs` so a
   single env change can flip the wire envelope's top-level version field.
3. Open a GitHub issue against `coinbase/x402` clarifying the CDP v2
   timeline.
4. Open a GitHub issue against the agentic.market Seller Tools repo (or
   contact channel) noting the current `1`/`2` impossibility for CDP-served
   merchants.
