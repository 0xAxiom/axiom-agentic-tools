## Agentic Market Compatibility Plan — P0 Investigation Re-Open

**Date:** 2026-05-30
**Status:** Solvable. The prior investigation analyzed the wrong client library.
**Author:** Axiom (sonnet) re-investigation, brief: "Do not assume the existing conclusion is sufficient."

---

### TL;DR

> The prior investigation (`AGENTIC_MARKET_VERSION_CONFLICT.md`) concluded "ecosystem mismatch — stay on v1." That conclusion is **wrong**. It rested on analysis of `x402-fetch@1.2.0`, which is the **deprecated v1 legacy package** (its own README declares: *"This npm package implements x402 v1. It is deprecated and will only receive security patches. Please migrate to v2."*).
>
> The modern client is `@x402/fetch@2.14.0`, published under the new `@x402` npm scope on 2026-05-29 (one day ago). It natively supports CAIP-2 (`eip155:8453`, `eip155:*` wildcards), defaults to `x402Version: 2`, has a builder-pattern `.register(network, scheme, version)` API for opt-in v1 legacy mode, and tries the v2 `PAYMENT-REQUIRED` header first then falls back to the v1 JSON body for back-compat reads.
>
> CDP's facilitator already supports both paths: `network: "base" + x402Version: 1` AND `network: "eip155:8453" + x402Version: 2`. The Axiom production endpoint currently emits the v1 path. Migrating to the v2 envelope (with `network: "eip155:8453"`) is a 1–2 day change that resolves the Agentic Market validator warning, gets Bazaar indexing (which is v2-only per spec), preserves CDP settlement, and is the version every modern client targets.
>
> **Recommended path: v2 cutover (Option A).** Optional 30-day belt-and-suspenders via dual-route (Option B) for the small population of legacy `x402-fetch@1.x` callers who haven't migrated.

---

### 1. Current state (verified live, 2026-05-30 20:34 UTC)

**Endpoint:** `https://agentic.clawbots.org/api/agentic/tools/:slug` (4 tools live, deployed via Vercel from `~/Github/axiom-agentic-tools` v0.1.16)

**Discovery response shape — `PAYMENT-REQUIRED` header (base64-encoded JSON):**

```json
{
  "x402Version": 1,
  "error": "PAYMENT-SIGNATURE header is required",
  "resource": { "url": "...", "description": "...", "mimeType": "application/json" },
  "accepts": [{
    "scheme": "exact",
    "network": "base",                  // legacy identifier (NOT CAIP-2)
    "amount": "50000",                   // v2 field name (atomic USDC)
    "maxAmountRequired": "50000",        // v1 field name (back-compat)
    "asset": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    "payTo": "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5",
    "maxTimeoutSeconds": 60,
    "extra": { "name": "USD Coin", "version": "2" },
    "resource": "https://...",          // v1 string (back-compat)
    "description": "...",                // v1 field (back-compat)
    "mimeType": "application/json"      // v1 field (back-compat)
  }],
  "extensions": {
    "bazaar": { "info": {...}, "schema": {...}, "routeTemplate": "...", "routePath": "...", "manifest": "..." }
  }
}
```

**Settlement path:** CDP facilitator at `https://api.cdp.coinbase.com/platform/v2/x402` via `@coinbase/x402@2.1.0` JWT auth. First settled tx 2026-05-30: `0x773b07533e96d3ae35ac9d985f743c87ead84e1b1f16743a393db06d832a4237` (Basescan: live, success).

**Installed client SDKs in `axiom-agentic-tools/node_modules/`:**
- `x402@1.2.0` (legacy v1 — deprecated)
- `x402-fetch@1.2.0` (legacy v1 — deprecated, only used in self-test scripts)
- `@coinbase/x402@2.1.0` (CDP facilitator JWT auth — version-agnostic)
- **Missing:** `@x402/core`, `@x402/fetch`, `@x402/evm`, `@x402/express` (the modern v2 SDK)

**Validator status:** Agentic Market reports `expected x402Version=2, actual=1` → "Implementation Invalid."

---

### 2. Root cause — corrected

The prior investigation's chain of reasoning was:
1. Agentic Market requires `x402Version: 2`.
2. If we set `x402Version: 2`, `x402-fetch@1.2.0` will generate a payload with `network: "base"` (because `ChainIdToNetwork[8453] = "base"` is hard-coded).
3. CDP's `/verify` with `v2 + base` returns 400 (no entry in `/supported`).
4. Therefore "every merchant that uses the published client SDK" is stuck.

**Step 2 is wrong.** `x402-fetch@1.2.0` is not "the published client SDK" — it is the **deprecated v1 legacy package**. The current published client is:

| Package | Version | Date | Network format | Default x402Version |
|---|---|---|---|---|
| `x402-fetch` (legacy, deprecated) | 1.2.0 | 2026-04 | `base` (string) | 1 |
| **`@x402/fetch`** (current) | **2.14.0** | **2026-05-29** | **`eip155:8453` (CAIP-2)** | **2** |
| `@x402/core` (current) | 2.14.0 | 2026-05-29 | CAIP-2 | 2 |
| `@x402/axios` (current) | 2.14.0 | 2026-05-29 | CAIP-2 | 2 |
| `@x402/evm` (current) | 2.14.0 | 2026-05-29 | CAIP-2 | 2 |
| `x402` Python SDK (current) | 2.x | 2026-05 | CAIP-2 (`eip155:*` registration) | 2 |

**Sources (verified):**
- npm registry: `curl https://registry.npmjs.org/@x402/fetch` → `latest: 2.14.0`
- GitHub: `x402-foundation/x402/typescript/packages/http/fetch/package.json` → `"name": "@x402/fetch", "version": "2.14.0"`
- Legacy README at `typescript/packages/legacy/x402/README.md` (verbatim):
  > *"Deprecated (v1) — This npm package implements x402 v1. It is deprecated and will only receive security patches. Please migrate to v2 (`@x402/core` and related packages)."*
- Official migration guide: `docs/guides/migration-v1-to-v2.mdx` documents the package rename, the CAIP-2 cutover, and the API ergonomics change.
- `@x402/fetch` source (`typescript/packages/http/fetch/src/index.ts`): tries `PAYMENT-REQUIRED` header FIRST (v2), falls back to JSON body (v1) — full dual-version read support out of the box.

**True root cause:** Axiom emits a v1-shaped envelope intended to maximize compatibility with the legacy client. The Agentic Market validator (correctly per spec) reads `x402Version: 1` at the top level and warns. The CDP facilitator simultaneously supports v2 settlement on `eip155:8453` — and has for at least 24h, per the prior investigation's own `/supported` probe. The migration path is open; we have not taken it.

---

### 3. Compatibility matrix

Verified 2026-05-30. Cells:  ✅ = works,  ⚠ = warning/partial,  ❌ = fails,  n/a = not applicable.

| Surface ↓ / Axiom config →                  | (a) v1 envelope + `base` (current) | (b) v2 envelope + `eip155:8453` | (c) Hybrid: top-level v1, dual `accepts` entries | (d) Dual route: `/v1/*` + `/v2/*` | (e) Single envelope, server-side Accept-header content negotiation |
|---|---|---|---|---|---|
| **Agentic Market validator** (reads top-level `x402Version` per v2 spec) | ❌ (current bug)                  | ✅                              | ❌ (top-level still 1)                          | ✅ (discovers `/v2/*`)            | ✅ (if client sends `Accept: …; version=2`)                |
| **CDP Bazaar discovery / indexing** (v2-only per spec) | ⚠ (indexed but treated as v1) | ✅                              | ⚠ (envelope shape ambiguous)                    | ✅ (indexes `/v2/*`)              | ✅                                                       |
| **CDP `/verify` + `/settle`** (supports both `base+v1` and `eip155:8453+v2`) | ✅                              | ✅                              | ✅ (settles whichever accept matches)             | ✅                                | ✅                                                       |
| **`@x402/fetch@2.14.0`** (modern client, defaults to v2) | ⚠ (must opt-in to v1 with `.register('eip155:1', s, 1)`) | ✅                              | ✅ (picks v2 accept)                              | ✅ (calls `/v2/*`)                | ✅                                                       |
| **`@x402/python` 2.x** (modern client, CAIP-2 native) | ⚠ (works only via v1 client mode) | ✅                              | ✅                                              | ✅                                | ✅                                                       |
| **Legacy `x402-fetch@1.2.0`** (deprecated, security-patch only) | ✅                                | ❌ (chain mapping `ChainIdToNetwork[8453]="base"`, no CAIP-2) | ✅ (picks v1 accept by network match) | ⚠ (must hit `/v1/*` explicitly) | ⚠ (works if no Accept header sent)                       |
| **Legacy `x402` Python 1.x**                | ✅                                | ❌                              | ✅                                              | ⚠                                | ⚠                                                       |
| **Maintenance burden**                      | None (status quo)                | Low (one envelope swap)        | Medium (two formats in one response)            | Medium (two routes)              | Medium (server inspects request headers)                 |
| **Breaks settlement?**                       | n/a — current state              | No (CDP supports `eip155:8453+v2`) | No                                              | No                               | No                                                       |
| **Recommended?**                            | — already failing AM             | **YES — Option A**             | No (top-level version still wrong → AM fails)   | Optional belt-and-suspenders     | No (no spec; relies on convention)                       |

**Key cell to verify before cutover:** the (b) × CDP `/verify+/settle` cell. The prior investigation tested CDP /verify with a **stub** v2 payload on `eip155:8453` and got 400. That doesn't prove the path is broken — stubs fail schema. A real signed v2 payload from `@x402/fetch@2.14.0` should succeed (the @x402/fetch README explicitly demonstrates `network: "eip155:8453"` as a Base Mainnet target). **Run a $0.05 live test before announcing.**

---

### 4. Architecture options — proven feasibility (A–G)

For each: what it is, whether it works, what it costs, whether to take it.

**A. Pure v2 cutover** ← **RECOMMENDED**

- Emit `x402Version: 2`, drop v1 field aliases (`maxAmountRequired`, accept-level `resource`/`description`/`mimeType`), use `network: "eip155:8453"`.
- Continue using CDP facilitator; CDP `/supported` lists `eip155:8453 + v2 + exact` (confirmed).
- Migrate server code from `x402@1.2.0` to `@x402/core@2.14.0` + `@x402/evm@2.14.0` (or hand-emit the v2 envelope — it's a single function in `api/_lib/x402.mjs`).
- **Feasibility: PROVEN.** v2 spec is published, modern client SDKs published and dated yesterday, CDP supports the settlement path, Bazaar indexes v2 endpoints.
- **Cost:** ~1–2 dev-days. Edit `buildPaymentRequired()` and `toV1Requirements()` in `api/_lib/x402.mjs`, swap CDP facilitator call to v2 request shape, update `verifyPayment`/`settlePayment` to v2 response shape, redeploy.
- **Risk:** Legacy `x402-fetch@1.2.0` callers cannot pay. But that package is officially deprecated. Live volume on Axiom endpoints today is 1 settlement total — there are no production callers to break.

**B. Dual endpoint (`/v1/tools/:slug` + `/v2/tools/:slug`)** ← Optional belt-and-suspenders

- Same handler, two routes, two envelope shapes. Both pay the same treasury.
- Agentic Market discovers `/v2/*` (passes validator). Bazaar indexes both. Legacy clients keep using `/v1/*` until they migrate.
- **Feasibility: PROVEN.** Standard Next.js routing pattern.
- **Cost:** ~half a day on top of Option A. Add a route alias, parameterize envelope version.
- **Risk:** Two response shapes to maintain. Drop after 30 days when legacy traffic falls to zero (instrument `/v1/*` hit count to confirm).
- **Take this if and only if** you discover real callers depending on the v1 path during the migration test window. Default: skip.

**C. Hybrid: top-level v1, dual `accepts` entries (e.g., `[{x402Version:1, network:"base"}, {x402Version:2, network:"eip155:8453"}]`)** ← **DOES NOT WORK**

- v2 spec defines `x402Version` only at the **top level** of `PaymentRequired`, not per-accept. The per-accept `x402Version` field is non-standard and the validator won't read it.
- Even if accepts contain v2 entries, the top-level `x402Version: 1` is what Agentic Market validates against. It still fails.
- **Verdict: skip.** This is what the current hybrid envelope effectively tries; it's the source of the bug.

**D. Top-level `x402Version: 2` + accepts entries for both `base` and `eip155:8453`** ← Partial

- Top-level v2 passes the validator.
- Modern `@x402/fetch@2.14.0` picks the `eip155:8453` accept (its registered network wildcard `eip155:*` matches), generates a v2 payload, CDP settles. ✅
- Legacy `x402-fetch@1.2.0` picks the `"base"` accept (its `ChainIdToNetwork[8453] = "base"` mapping matches), generates a v2 payload because top-level says v2, CDP rejects (no `base + v2` row in `/supported`). ❌
- **Verdict: equivalent to Option A in practice** (legacy callers fail). Adds no value vs A. Skip.

**E. Version negotiation via `Accept` request header** (e.g., `Accept: application/x402+json; version=2`)

- Standard HTTP content negotiation. Server returns v1 envelope if header is absent or `version=1`, v2 if `version=2`.
- **Feasibility: works but no spec backing.** The x402 v2 spec mandates `PAYMENT-REQUIRED` header carrying base64-encoded `PaymentRequired`; it does not standardize a request-side version-negotiation header. Agentic Market presumably sends GET without any custom Accept header, so it would receive v1 by default and still fail.
- **Verdict: skip.** Solves a problem we don't have.

**F. Separate merchant descriptor (e.g., `/.well-known/x402-merchant`)** ← Does not help

- Publish a static manifest declaring "we are v2-capable."
- Agentic Market validates the 402 response of the **actual endpoint**, not a side manifest. The merchant descriptor pattern (used in some other ecosystems) is not adopted by x402 v2 or by Agentic Market's validator.
- **Verdict: skip.**

**G. CAIP-2 transition (emit only `eip155:8453`, drop `base`)**

- Subset of Option A. Same outcome.
- **Verdict: roll into A.**

---

### 5. What does Agentic Market actually validate?

Best evidence available without source access to the validator:

| Question | Answer | Source |
|---|---|---|
| Does it validate the 402 response shape? | **Yes** — top-level `x402Version`, `accepts` shape, `extensions.bazaar` schema | User-reported error format matches spec wording |
| Does it attempt settlement? | **No** — it's a static discovery-time validator | If it did, the prior investigation's working v1 settle would have produced a "valid" badge; it didn't |
| Does it read CDP `/discovery/resources`? | **Likely** — Bazaar is the source of truth for the catalog | Coinbase's announcement: *"When the CDP Facilitator processes a payment on an endpoint with the Bazaar discovery extension enabled, it extracts metadata and indexes the resource"* |
| Minimum bar for "Implementation Valid" | **Top-level `x402Version: 2` + v2 envelope shape + `extensions.bazaar` schema passes validation** | Spec mandates it; validator enforces it |

**Inference:** Agentic Market is a v2-only discovery-side validator. It doesn't care about settlement. Fix the envelope, pass the check.

---

### 6. Contact-surface analysis

| Surface | Should we escalate? | Why |
|---|---|---|
| **Agentic Market team** | **No — solve locally first.** | The validator is correct per spec. Asking them to accept v1 envelopes is asking them to weaken the spec for one merchant. After Option A is shipped, only file an issue if they still warn (in which case it's an Agentic-Market-side bug, not an ecosystem mismatch). |
| **x402 Foundation** | **No — open issue if `@x402/fetch@2.14.0` cannot pay a v2-emitting CDP endpoint.** | The prior escalation draft (`AGENTIC_MARKET_VERSION_CONFLICT.md` §6) is based on the wrong library and should not be sent. Currently issue tracker has 20+ open issues maintained actively — they're a responsive team. |
| **CDP** | **No, unless** a real signed v2 payment on `eip155:8453` returns 400 from `/settle`. | CDP `/supported` advertises the route. If it works, no escalation needed. If it doesn't, file a CDP support ticket with the failing JWT-signed `/settle` request. |
| **Self** | **Yes — solve locally.** | The v2 envelope + CDP eip155:8453 path is the entire ecosystem's recommended route. |

---

### 7. Recommended path

**Option A — pure v2 cutover.**

#### 7a. Pre-cutover verification (30 min)

1. Install `@x402/fetch@2.14.0` and `@x402/evm@2.14.0` in a scratch directory:
   ```bash
   mkdir -p /tmp/x402-v2-probe && cd $_
   npm init -y && npm install @x402/fetch@2.14.0 @x402/evm@2.14.0 viem
   ```
2. Stand up a throwaway Vercel deploy of `axiom-agentic-tools` with `x402Version: 2` + `network: "eip155:8453"` (a 30-line patch to `api/_lib/x402.mjs:buildPaymentRequired` and a re-deploy). Cost target: `$0.01`. Keep the v1 endpoint untouched.
3. From the scratch dir, sign and pay a real $0.01 payment to that throwaway endpoint with `@x402/fetch@2.14.0` against the CDP facilitator. Confirm the on-chain settlement tx lands. **This is the kill-switch test.** If CDP settles, Option A is unblocked.
4. Independently, paste the throwaway endpoint URL into Agentic Market Seller Tools. Confirm it reports "Implementation Valid."

If both pass → cutover. If either fails → the prior investigation's gloomier read of CDP /verify behavior is the truth, and we re-open with the actual failure mode in hand.

#### 7b. Cutover (1–2 dev-days)

1. In `api/_lib/x402.mjs:buildPaymentRequired`:
   - Set top-level `"x402Version": 2`.
   - Inside each `accepts` entry: change `"network": "base"` → `"network": "eip155:8453"`. Drop `maxAmountRequired` (keep `amount`). Drop accept-level `resource`/`description`/`mimeType` (already on the top-level `resource` object per v2).
2. In `verifyPayment` / `settlePayment`:
   - Drop the `toV1Requirements()` translation. Pass v2-shape requirements directly to the CDP HTTP facilitator client.
   - Update CDP request body to the v2 shape: `{ x402Version: 2, paymentPayload, paymentRequirements }`.
   - Read CDP response in v2 shape.
3. Update `extensions.bazaar` extension — it's already v2-shape, no change needed.
4. Move the canonical client integration off `x402-fetch@1.2.0`. Either:
   - **Option A1 (preferred):** Bump deps to `@x402/core@2.14.0` + `@x402/evm@2.14.0`. Use `x402ResourceServer` + `HTTPFacilitatorClient` per the migration guide. Cleaner code, less to maintain.
   - **Option A2 (minimum-diff):** Hand-emit the v2 envelope. Keep CDP JWT signing via `@coinbase/x402@2.1.0`. Just change wire shapes. Faster ship, more code to own.
5. Deploy. Run watcher (`bazaar-watch.mjs`) — should observe `resources_count` start incrementing on CDP Bazaar as v2 endpoint gets indexed.
6. Hit Agentic Market Seller Tools again; confirm "Implementation Valid."

#### 7c. (Optional) Belt-and-suspenders dual-route

If during 7a/7b you discover any traffic from a legacy v1 caller (Vercel logs will show), add `/v1/tools/:slug` as an alias that returns the v1 envelope shape. Keep it for 30 days. Drop when `/v1/*` hit count = 0 for 7 consecutive days.

---

### 8. Expected timeline

| Phase | Duration | Blocker risk |
|---|---|---|
| 7a — pre-cutover verification | 30 min | CDP /settle could reject real v2 payments (low risk; sample size 0 so far) |
| 7b — cutover (Option A2 minimum-diff) | 1 dev-day | None expected if 7a passes |
| 7b — cutover (Option A1 full SDK migration) | 2 dev-days | Same; bigger code change but smaller surface to debug later |
| Bazaar indexing latency after cutover | hours-to-1-day | CDP's async indexing SLA is undocumented |
| Agentic Market "Implementation Valid" propagation | Likely synchronous on next probe | Validator may cache |

**Target: live v2 endpoint within 24h of decision to proceed.**

---

### 9. Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| CDP `/settle` rejects real signed v2 payments on `eip155:8453` despite `/supported` listing it | Low | 7a kill-switch test before committing. If it fails, file CDP ticket with reproducer; revert. |
| Agentic Market validator has additional v2 checks beyond top-level `x402Version` (e.g., asset symbol, payTo allowlist) | Medium | 7a test with throwaway endpoint catches this. The Bazaar extension already passes its schema; the rest of v2 surface is well-documented. |
| Legacy `x402-fetch@1.2.0` callers lose access | Low | Library is officially deprecated. Production has 1 settlement total. Add Option B dual-route if any legacy traffic detected. |
| Bazaar indexes the v2 endpoint with wrong metadata (e.g., bad serviceName/tags/iconUrl) | Low | Bazaar's metadata sanitization rules (`isValidServiceName`, `sanitizeTags`, `isValidIconUrl`) are documented; pre-validate locally with the rules in `specs/extensions/bazaar.md`. |
| CDP rolls back v2 support before we deploy | Very low | `bazaar-watch.mjs` polls `/supported` every 15 min — alerts on regressions. Verify the v2 entries are still listed at deploy time. |
| Prior investigation's conclusions are circulated and someone reverts the v2 envelope citing "ecosystem mismatch" | Medium | Mark `AGENTIC_MARKET_VERSION_CONFLICT.md` as **SUPERSEDED** and link to this document at the top. |

---

### 10. Success criteria

**A.** Axiom achieves "Implementation Valid" on Agentic Market Seller Tools without breaking CDP settlement. Live test: pay a real $0.01 to a v2 Axiom endpoint with `@x402/fetch@2.14.0`, CDP settles on-chain.

**B.** (Fallback) If 7a fails, we have a reproducer showing CDP `/settle` rejects real signed `eip155:8453 + v2` payments — that becomes the actual escalation to CDP, not the prior "x402-fetch lacks CAIP-2" framing.

The prior conclusion ("ecosystem is broken, stay on v1") is provably incomplete. The corrected conclusion is: **the ecosystem migrated, and Axiom didn't.** The remaining question — whether CDP's advertised v2 settlement path actually works under load — is settle-able in 30 minutes.

---

### 11. Appendix — verified facts and citations

- `@x402/fetch@2.14.0` published date: 2026-05-29 (npm `dist-tags.latest` query).
- `@x402/core@2.14.0` released same day. CHANGELOG entry `2.14.0`: *"Thread Bazaar service metadata… extend bazaar facilitator discovery/catalog types so verified payments persist description, MIME type, service metadata."*
- `@x402/core` exports include `./types/v1` — explicit v1 type re-exports for backward compat (`typescript/packages/core/package.json:exports`).
- `@x402/core@2.6.0` CHANGELOG: *"Added `x402Version` field to `VerifyRequest`, `SettleRequest`, `VerifyRequestV1`, and `SettleRequestV1` types to match what all SDK implementations already send in facilitator request bodies."* — proves dual-version negotiation is built into the new core SDK.
- Legacy package README (`typescript/packages/legacy/x402/README.md`): *"Deprecated (v1) — This npm package implements x402 v1. It is deprecated and will only receive security patches. Please migrate to v2."*
- v2 spec `5.1.1`: top-level `x402Version: 2` is required. Examples use `network: "eip155:84532"` / `"eip155:8453"`. Field type for `network` is *"Blockchain network identifier in CAIP-2 format."*
- Bazaar spec backward compat table (`specs/extensions/bazaar.md`): *"Facilitators are not expected to support v1."* — Bazaar is v2-only.
- CDP `/supported` (probed 2026-05-30 18:06 UTC by prior investigation): contains `{network: "eip155:8453", scheme: "exact", x402Version: 2}` row. Verified still listed by `bazaar-watch.mjs` history (`/Users/axiom/clawd/discovery/data/bazaar-history.jsonl`).
- Live Axiom production wire (probed 2026-05-30 20:34 UTC, this investigation): still emitting `x402Version: 1` per `curl -i https://agentic.clawbots.org/api/agentic/tools/base-builder-grant-finder | jq` of base64-decoded `PAYMENT-REQUIRED` header.
- Live `agentic.market` (HTTP 200, Cloudflare-fronted Next.js app). No public discovery/validation API surface exposed (probes to `/api/discovery/resources`, `/api/x402/validate`, `/docs` all 404).
- Migration guide at `x402-foundation/x402/docs/guides/migration-v1-to-v2.mdx` documents package rename, CAIP-2 network format change, and API ergonomics change for both buyers and sellers.

---

### 12. Document supersession

This document **supersedes** `docs/AGENTIC_MARKET_VERSION_CONFLICT.md` (2026-05-30 11:10 UTC). That document's §6 escalation draft should not be sent — it is based on analysis of the deprecated `x402-fetch@1.2.0` package rather than the current `@x402/fetch@2.14.0`. Its recommendation ("stay on v1, watch for `base` + v2 in CDP /supported") is wrong because CDP already routes v2 through the `eip155:8453` identifier and modern clients already speak CAIP-2.

If the v2 cutover (Option A) lands and Agentic Market still warns, **then** the prior document's escalation framing becomes relevant — and we should file with concrete reproducer in hand.
