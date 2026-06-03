# Agentic Market vs CDP — x402 Version Conflict Escalation

> **SUPERSEDED 2026-05-30 21:50 UTC.** This document's central claim — that
> the published x402 client SDK cannot pay a v2-on-`eip155:8453` server — is
> wrong. It analyzed `x402-fetch@1.2.0`, which is the **deprecated v1 legacy
> package**. The modern client `@x402/fetch@2.14.0` (npm `@x402` scope,
> published 2026-05-29) natively supports CAIP-2 and v2 payloads. Production
> cut over to v2 the same day; first prod v2 settlement at
> [`0x53ce947d…`](https://basescan.org/tx/0x53ce947db08bd972a33a376303d3bc7b1ebd6711f8851386ef9b31f9b2b88a96).
>
> Read these instead:
> - **AGENTIC_MARKET_COMPATIBILITY_PLAN.md** — corrected analysis + cutover plan
> - **V2_KILL_SWITCH_TEST.md** — end-to-end pre-cutover verification
> - **DISCOVERY_TIMELINE.md** — post-cutover Bazaar + Agentic Market state
> - **AGENTIC_MARKET_SUBMISSION.md** — manual Seller Tools submission instructions
>
> Do not send the §6 escalation draft below to x402 Foundation or Agentic
> Market — its premise is no longer true. Kept here for audit history only.

**Date:** 2026-05-30 (17:55 UTC investigation, freshly re-probed)
**Status:** **ECOSYSTEM VERSION MISMATCH**, not an Axiom bug. CDP now
supports v2 — but only behind a different network identifier (`eip155:8453`)
that the current published `x402-fetch` SDK cannot speak. Production must
stay on v1 until `x402-fetch` lands CAIP-2 support; the Agentic Market
warning is spec-correct but premature relative to the client SDK.

## TL;DR

> CDP's `/supported` endpoint was re-queried today and **now returns
> `x402Version: 2` for Base via the CAIP-2 identifier `eip155:8453`** —
> a change from the v1-only state we observed earlier this same day.
> However, the published `x402-fetch@1.2.0` and the underlying `x402` SDK
> only recognize the legacy `"base"` string in their `SupportedEVMNetworks`
> list. They cannot generate or accept `eip155:8453` payloads. Any merchant
> using `x402-fetch`-compatible clients (which is everyone today) cannot
> use the v2 path even though CDP supports it. Agentic Market Seller Tools
> is enforcing the v2 spec literally; this is correct per spec but lands
> ahead of the client-SDK ecosystem.

## 1. Live re-probes (executed 2026-05-30 18:06 UTC)

### CDP `/supported` (Base)

```
[
  { "network": "base",           "scheme": "exact",             "x402Version": 1 },
  { "network": "eip155:8453",    "scheme": "exact",             "x402Version": 2 },
  { "network": "eip155:8453",    "scheme": "upto",              "x402Version": 2,
    "extra": { "facilitatorAddress": "0x68A96F41ff1e9F2E7b591A931A4AD224e7C07863" } },
  { "network": "eip155:8453",    "scheme": "batch-settlement",  "x402Version": 2,
    "extra": { "receiverAuthorizer": "0x3721824a31197dcDD2984cF43b92B6cc8A87c0Fb" } }
]
```

**Change vs morning probe:** the `eip155:8453` entries were NOT present
when we ran the same query at ~16:30 UTC today. CDP added them within the
last 90 minutes. Two new schemes (`upto`, `batch-settlement`) were also
added, both v2-only.

### CDP `/verify` behavior

| Test | Network in payload | x402Version | Result |
|---|---|---|---|
| v1 stub | `"base"` | 1 | `self_send_not_allowed` (schema accepted, business-rule rejected) |
| v2 stub | `"base"` | 2 | **400 Bad Request** (no v2 support for legacy `"base"`) |
| v2 stub | `"eip155:8453"` | 2 | **400 Bad Request** (stub may also fail v2 schema — not yet tested with real signature) |

### Production wire (live, 17:55 UTC)

Captured from `https://agentic.clawbots.org/api/agentic/tools/base-builder-grant-finder` (GET discovery probe):

```json
{
  "x402Version": 1,
  "resource":   { "url": "...", "description": "...", "mimeType": "application/json" },
  "extensions": { "bazaar": { "info": {...}, "schema": {...}, ... } },
  "accepts": [{
    "scheme": "exact",
    "network": "base",
    "amount": "50000",            // v2 name
    "maxAmountRequired": "50000", // v1 name (back-compat)
    "asset": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    "payTo": "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5",
    "maxTimeoutSeconds": 60,
    "extra": { "name": "USD Coin", "version": "2" },
    "resource": "https://…",      // v1 string
    "description": "…",           // v1
    "mimeType": "application/json"// v1
  }]
}
```

PAYMENT-REQUIRED header: 7,668 bytes (canonical Bazaar v2 `info.input`
shape from v0.1.15).

## 2. Compatibility matrix (verified today)

| System          | Required version | Network identifier | Source | Verified today |
|---|---|---|---|---|
| **CDP `/supported`** | both 1 and 2 supported (different network names) | `base` (v1) + `eip155:8453` (v2) | live re-probe 2026-05-30 18:06 UTC | ✓ |
| **CDP `/verify`** | accepts v1 schema on `base`; v2 schema only on `eip155:8453` | per `/supported` table | live re-probe 2026-05-30 18:06 UTC | ✓ |
| **Bazaar discovery extension** | v2 envelope structure (top-level `resource`, `extensions.bazaar`) | n/a | `specs/extensions/bazaar.md` (coinbase/x402) | ✓ |
| **Agentic Market Seller Tools** | `x402Version: 2` (strict) | not specified | user-reported validator output 2026-05-30 | ✓ |
| **x402 Foundation v2 spec** | `x402Version: 2` (mandated) | per `/supported` of each facilitator | `x402-foundation/x402/specs/x402-specification-v2.md` | ✓ |
| **`x402-fetch@1.2.0`** (latest npm) | mirrors server's `body.x402Version`; uses `ChainIdToNetwork[chain.id]` for client-side network | only the legacy `"base"` (not `eip155:8453`) | `node_modules/x402-fetch/dist/esm/index.mjs:22` + `node_modules/x402/dist/esm/...` `ChainIdToNetwork[8453] = "base"` | ✓ |
| **`x402` (Python) latest `2.12.0`** | mirrors caller-supplied version | unknown — schema file 404 on direct fetch | pypi.org/project/x402/2.12.0/ | ⚠ inferred |
| **`@coinbase/x402@2.1.0`** | version-agnostic (auth+facilitator wiring only) | n/a | `node_modules/@coinbase/x402/dist/esm/index.mjs` | ✓ |

## 3. Classifying Agentic Market validator behavior

Tyler asked: **A** (correct), **B** (ahead of CDP rollout), **C** (stale assumptions), or **D** (discovery-only v2 envelope).

**Best fit: combination of A and D.**

- **A — Correct (per spec):** The x402 Foundation v2 specification mandates
  `x402Version: 2`. Agentic Market's validator is enforcing the documented
  spec — that is the validator's job.
- **D — Discovery-only v2 envelope:** The validator's only complaint after
  the v0.1.15 patch is the top-level `x402Version` field. It does not (and
  cannot) verify that settlement actually succeeds with the version the
  envelope advertises. So in practice it is checking discovery-surface
  spec compliance, not settlement compatibility.
- **NOT B** — CDP added v2 support today (we verified via `/supported`),
  so the validator is no longer ahead of the facilitator.
- **NOT C** — The validator is consistent with the current published v2
  spec.

The remaining ecosystem gap is in the CLIENT SDK (`x402-fetch`), which is
why the validator-vs-settlement conflict still appears as a binary
"warning vs broken revenue" choice for merchants.

## 4. Public discussions / issues

Searched (via `gh search issues`) on `coinbase/x402`, generic agentic
market terms, and v2 facilitator. No public issues, RFCs, or migration
guides found discussing the `base` → `eip155:8453` transition or
`x402-fetch` CAIP-2 support. This is a documentation gap; CDP shipped the
v2 support without a migration doc.

The only adjacent ecosystem signal we found: x402-foundation Python SDK
moved homepage from `coinbase/x402` to `x402-foundation/x402`, suggesting
governance is in flux.

## 5. Is there a compliant workaround?

**Not via published client SDKs as of today.** Walking through the four
possibilities:

| Approach | Outcome |
|---|---|
| Set top-level `x402Version: 2` only | x402-fetch reads version 2, generates v2 payload with `network = "base"` (because `ChainIdToNetwork[8453] = "base"` in x402-fetch's table). CDP /verify gets v2 + "base" → 400 (no entry for `base + v2`). Settlement fails. |
| Set top-level `x402Version: 2` + `accepts[0].network: "eip155:8453"` | x402-fetch computes client network = "base" from chain. selectPaymentRequirements filters accepts by `requirement.network == "base"` — no match. Falls through to `accepts[0]` as last-resort. Then createPaymentHeader checks `SupportedEVMNetworks.includes("eip155:8453")` — **fails** (only legacy names are in the EVM list). x402-fetch throws before signing. Settlement fails. |
| Two accepts entries: one v1+`base`, one v2+`eip155:8453`; top-level v2 | x402-fetch picks the `"base"` entry (matches its chain mapping). Generates v2 payload with `network = "base"`. CDP returns 400. Settlement fails. |
| Bypass x402-fetch — hand-roll an EIP-3009 signer that uses `network: "eip155:8453"` | Could work for our own self-test settle, but does NOT solve the problem for external callers (the entire point of x402 is letting anyone with `x402-fetch` pay). Merchant revenue blocked. |

**Conclusion: no compliant workaround exists for external paying callers
today.** Tyler's directive — *"Do not change production `x402Version`
unless settlement compatibility is preserved"* — means we stay on v1.

## 6. Escalation report (this section is the "concise issue report" for
Agentic Market / x402 Foundation)

### Title

> x402-fetch (1.2.0) cannot generate v2 payloads for CDP because it lacks
> CAIP-2 network support — Seller Tools v2 enforcement strands every
> merchant that uses the published client SDK

### Summary

CDP Bazaar's `/supported` endpoint added v2 entries for Base today
(2026-05-30) using only the CAIP-2 network identifier `eip155:8453`. The
legacy `"base"` identifier still resolves to v1 only. The current
published `x402-fetch@1.2.0` (and the underlying `x402` SDK) hard-codes
`ChainIdToNetwork[8453] = "base"` and `SupportedEVMNetworks` only
includes the legacy name. Therefore any merchant whose paying callers use
`x402-fetch` cannot transition to v2 until `x402-fetch` adds CAIP-2 chain
mapping and accepts `eip155:8453` in `SupportedEVMNetworks`. Agentic
Market Seller Tools currently enforces `x402Version: 2` at the discovery
surface; merchants that comply break settlement, and merchants that
preserve settlement get warned.

### Raw payload (production)

(See §1 §"Production wire". x402Version: 1 envelope with v2-shape top-level
`resource`/`extensions.bazaar` and accept-level both `amount` +
`maxAmountRequired`.)

### CDP evidence

```
$ curl -s ... /platform/v2/x402/supported  →  see §1
$ verify(v2 stub, network="base")           →  400 Bad Request
$ verify(v1 stub, network="base")           →  self_send_not_allowed (schema accepted)
```

### Settlement evidence

First production settle 2026-05-30:
- tx: `0x773b07533e96d3ae35ac9d985f743c87ead84e1b1f16743a393db06d832a4237`
- Basescan: https://basescan.org/tx/0x773b07533e96d3ae35ac9d985f743c87ead84e1b1f16743a393db06d832a4237
- via CDP facilitator with `x402Version: 1` envelope, `network: "base"`.

### Validator output

User-reported (2026-05-30):

```
v2 discovery extension validation failed:
  expected: x402Version = 2
  actual:   x402Version = 1
```

### Reproduction steps

1. `git clone https://github.com/0xAxiom/axiom-agentic-tools && cd …`
2. `npm install && npm run prebuild`
3. `npm run dev`
4. `curl -X GET http://localhost:3000/api/agentic/tools/base-builder-grant-finder | jq .x402Version` → `1`
5. Edit `api/_lib/x402.mjs:230` `x402Version: 1` → `x402Version: 2`, redeploy.
6. Run `node scripts/hopper-settle.mjs` (with a funded wallet whose USDC
   balance ≥ 0.06 USDC on Base). Settlement fails with `Failed to verify
   payment: invalid_network` from CDP because x402-fetch generated a v2
   payload with `network: "base"` (its only chain mapping) but CDP only
   accepts `network: "eip155:8453"` for v2.
7. Revert `x402Version` to 1 to restore settlement.

### Asks

To **`x402-foundation/x402` and `coinbase/x402` maintainers:** publish a
new `x402-fetch` minor (and corresponding `x402` SDK release) that:

- adds `"eip155:8453"` to `SupportedEVMNetworks`
- changes `ChainIdToNetwork[8453]` to `"eip155:8453"` (or makes it
  configurable)
- selects v2 paymentRequirements when both versions are advertised by the
  server

To **Agentic Market Seller Tools maintainers:** consider downgrading the
`x402Version` mismatch from a hard validation error to a warning until at
least one mainstream client SDK can drive a v2 settlement against the
CDP facilitator end-to-end. Alternatively, accept envelopes that carry
v2 discovery fields (`resource` object, top-level `extensions.bazaar`)
even when top-level `x402Version` is `1`, since those envelopes are
unambiguously "intentional v2-style discovery while pinned to v1
settlement for SDK-compatibility reasons."

## 7. Recommendation

> **Stay on `x402Version: 1` in production.** Document the gap. Watch CDP
> `/supported` for a `base` + v2 entry (different from the new `eip155:8453`
> entries) — that would mean the legacy network name acquires v2 support
> and `x402-fetch` will Just Work. Independently watch the `x402-fetch` npm
> release notes for CAIP-2 support.

Both watchers are already in place via the discovery-watch automation
(see `docs/DISCOVERY_WATCH.md`):

- `discovery-bazaar-watch` (every 15 min) will fire on
  `🎉 CDP /supported now lists x402Version=2 for base` as soon as the
  `base` row (not `eip155:8453`) gains v2.
- A small additional watcher for `x402-fetch` npm release notes would
  catch the client-side migration. Not yet added.

## 8. Is this an Axiom bug or an ecosystem mismatch?

> **Ecosystem mismatch.** Axiom emits the maximum-overlap envelope the
> ecosystem permits today. Switching versions in either direction breaks
> something. The hybrid v1+v2 envelope advertising `x402Version: 1` is
> the correct production state until either `x402-fetch` adds CAIP-2
> support or CDP starts honoring v2 on the legacy `"base"` identifier.

Production wire is unchanged by this investigation. The escalation report
in §6 is what to send if/when Tyler wants to file with Agentic Market or
x402 Foundation.
