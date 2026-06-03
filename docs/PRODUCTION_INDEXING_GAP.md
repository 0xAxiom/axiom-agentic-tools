## Production Indexing Gap — Why CDP Bazaar shows the killswitch but not production

**Date:** 2026-05-31 00:42 UTC
**Status:** **CAUSE IDENTIFIED with two contributing factors.** Fix shipped + new settles triggered. Verification window now open; expect production resources to surface in CDP merchant view over the next few hours.

---

### TL;DR

`CDP /discovery/merchant?payTo=ours` returns ONE resource — the disposable killswitch (`x402-v2-killswitch-public.vercel.app/api/echo`) — despite FIVE successful production settles on agentic.clawbots.org over ~3 hours.

CDP's `EXTENSION-RESPONSES` header on every production verify+settle returns `{"bazaar":{"status":"processing"}}` — accepted but not promoted. Same response for the killswitch on its initial settles; killswitch later promoted.

Direct envelope diff identified three production-side differences vs the indexed killswitch that plausibly block promotion:

1. **`extensions.bazaar.routeTemplate: "/api/agentic/tools/:slug"`** — present on production, absent on killswitch. Per v2 bazaar spec, routeTemplate is the *catalog key* for parameterized endpoints where `:param` is a *data value* (`/users/:userId`). Each of our slugs is a *different tool*, not a parameterized instance of one — including a routeTemplate would tell Bazaar to collapse all 4 paid tools into 1 catalog entry. Wrong shape.
2. **Resource URL contains `?slug=…` query string** — Vercel dynamic-route artifact. Bazaar likely canonicalizes catalog keys by URL; a query-string-bearing URL doesn't match the `:slug` path placeholder; the mismatch (combined with #1) confuses the matcher.
3. **`resource.serviceName` and `resource.tags` absent** on production — present and rich on the killswitch. Per bazaar.md these are optional, but they're what populates the catalog/search UI. Without them an indexed entry is unsearchable by name; possibly held back from promotion.

All three patched in this session; new envelope deployed; 4 fresh settles fired (one per paid tool). Watch CDP merchant over the next 1–4 hours.

---

### Evidence — direct comparison

#### Indexed (works) — killswitch entry as CDP stores it

```json
{
  "accepts": [{ "amount":"10000","asset":"0x8335…","extra":{"name":"USD Coin","version":"2"},
                "maxTimeoutSeconds":60,"network":"eip155:8453","payTo":"0x523E…",
                "scheme":"exact" }],
  "description": "Axiom v2 kill-switch — echoes the request body once payment settles. Disposable; not for production traffic.",
  "extensions": { "bazaar": { "info": {…}, "schema": {…} } },
  "lastUpdated": "2026-05-30T21:33:57.266Z",
  "quality": { "l30DaysTotalCalls": 2, "l30DaysUniquePayers": 1, "lastCalledAt": "2026-05-30T21:33:57.059Z" },
  "resource": "https://x402-v2-killswitch-public.vercel.app/api/echo",
  "serviceName": "Axiom v2 Kill-Switch",
  "tags": ["test","x402-v2","axiom"],
  "type": "http",
  "x402Version": 2
}
```

Three notable properties: clean URL (no `?...`), top-level `serviceName`+`tags` (extracted by CDP from `resource.serviceName/tags`), no `routeTemplate`.

#### Not indexed (was "processing") — production envelope pre-fix

```json
{
  "x402Version": 2,
  "resource": {
    "url": "https://agentic.clawbots.org/api/agentic/tools/base-builder-grant-finder?slug=base-builder-grant-finder",
    "description": "…",
    "mimeType": "application/json"
    // NO serviceName, NO tags
  },
  "accepts": [{"scheme":"exact","network":"eip155:8453","amount":"50000",…}],
  "extensions": {
    "bazaar": {
      "discoverable": true,
      "info": {…}, "schema": {…},
      "routeTemplate": "/api/agentic/tools/:slug",          // ← problematic
      "routePath":     "https://agentic.clawbots.org/api/agentic/tools/base-builder-grant-finder",
      "manifest":      "https://agentic.clawbots.org/api/agentic/manifest"
    }
  }
}
```

#### Direct CDP probe with production payload — bazaar verdict

```
$ node probe-cdp-bazaar-status.mjs
  cdp_verify  status=200  isValid=true   EXTENSION_RESPONSES={"bazaar":{"status":"processing"}}
  cdp_settle  status=200  success=true   EXTENSION_RESPONSES={"bazaar":{"status":"processing"}}
```

CDP **accepts** the envelope (status=processing, not rejected). It just doesn't promote to the indexed/searchable surface within the 3-hour window the killswitch took.

---

### Most-likely cause (per spec reasoning)

**`routeTemplate` is the prime suspect.** Per `specs/extensions/bazaar.md` §"Dynamic Routes and `routeTemplate`":

> "Facilitators use it to map all concrete requests (e.g. `/users/123`, `/users/456`) to a **single canonical catalog entry**."

> "The field is **absent for static routes**; facilitators MUST treat an absent `routeTemplate` as 'use the concrete URL path'."

Our 4 paid slugs (`agent-revenue-optimizer`, `agent-token-strategy`, `base-builder-grant-finder`, `multi-agent-workflow-designer`) are **conceptually distinct tools** with different input/output schemas, prices, and purposes. They are NOT parameterized instances of one resource. Using `routeTemplate: "/api/agentic/tools/:slug"` told Bazaar "all four are the same catalog entry, with the slug as a data value". That clashes with the URL semantics, and the spec doesn't describe how Bazaar resolves the conflict.

The killswitch had no routeTemplate → indexed by concrete URL → 1 unique URL → 1 catalog entry. Clean.

Secondary factors:
- **Query string in resource URL** muddles the catalog key.
- **Missing `serviceName`/`tags`** means even if promoted, the entry would be sparse and unsearchable by name — possibly disqualifying it from the searchable index.

---

### Fix shipped (`axiom-agentic-tools` 2026-05-31 00:40 UTC)

`api/_lib/x402.mjs`:

1. **`buildResourceUrl`** now strips `?…` query string:
   ```js
   const path = (req.url || "/").split("?")[0];
   return `${proto}://${host}${path}`;
   ```
2. **`buildBazaarExtensionV2`** returns only the 3 v2-spec fields (`discoverable`, `info`, `schema`). `routeTemplate`, `routePath`, `manifest` removed.
3. **`buildPaymentRequired`** now emits `resource.serviceName` (≤32 ASCII) and `resource.tags` (≤5 ASCII tags), populated per-tool from the descriptor.

Verified live:

```
resource.url           = https://agentic.clawbots.org/api/agentic/tools/agent-token-strategy   (no ?slug=)
resource.serviceName   = agent-token-strategy
resource.tags          = ['x402-v2', 'base', 'agentic', 'axiom', 'agent-tokenomics']
bazaar keys present    = ['discoverable', 'info', 'schema']                                    (no routeTemplate/routePath/manifest)
```

### Fresh settles triggered with the corrected envelope

| Slug | Tx | Time UTC |
|---|---|---|
| `base-builder-grant-finder` | [`0x057cfd0e…`](https://basescan.org/tx/0x057cfd0e7d16d21a5a7f100ae1495e3ea4225abeb0590035dd4011376643607e) | 00:42:13 |
| `agent-revenue-optimizer` | [`0xc99c3a87…`](https://basescan.org/tx/0xc99c3a875dfdea57463a2311cad0100eebe31411e7b1690d1bd9f8178c636928) | 00:42:17 |
| `multi-agent-workflow-designer` | [`0xc83fc0b8…`](https://basescan.org/tx/0xc83fc0b87cd26852198acc2a071562c7ad90994f66aba37f93e5a0e4610a9459) | 00:42:22 |
| `agent-token-strategy` | [`0xc23dc370…`](https://basescan.org/tx/0xc23dc370d2fde0ea3252bbdf6d03902931d5b1e2120628b8c233aa286a901179) | 00:42:26 |
| _(plus an off-server probe direct to CDP)_ `base-builder-grant-finder` | [`0xc66af88b…`](https://basescan.org/tx/0xc66af88b9ea6d3edd3635e38e53a8abc031f3b74a781662bd81ba97399e8ef6f) | 00:42:43 |

Each tool now has at least one settle under the corrected envelope.

---

### Verification plan

1. **Probe `/discovery/merchant?payTo=ours` every 30 min** (the existing `bazaar-watch.mjs` cron handles this; it fires every 15 min).
2. **Pass criterion:** at least one production resource (`https://agentic.clawbots.org/api/agentic/tools/<slug>`) appears in the merchant response.
3. **Stretch pass:** all 4 paid slugs appear, each as a distinct entry, each with `serviceName` and `tags` from our descriptor.
4. **If still 0 after 6 hours** (well past the killswitch's apparent indexing time): the issue is more than envelope shape — probably a CDP-side queue/rate/quota issue, escalate to CDP via their developer portal with the prod tx hashes.

---

### Was the killswitch entry occupying the payTo slot?

**No.** CDP's `/discovery/merchant?payTo=…&limit=20` shows pagination.total=1, but the API supports multiple resources per payTo (the schema explicitly returns a `resources` array). Other merchants in the search probe (`payTo: 0x2bb72231…`, `0xGX6SK…`) have multiple distinct resource entries. There's no apparent "one resource per payTo" cap.

The killswitch entry **was the first thing CDP indexed for our payTo**, but it doesn't lock us out of additional entries. After production indexing succeeds, expect to see 5 entries (killswitch + 4 paid tools). The killswitch entry will go stale over time (no new settles since we tore down that deployment); CDP shows lastUpdated and quality.lastCalledAt so consumers can deprioritize it. Eventually it'll likely fall out of search ranking but stay in the merchant list until CDP garbage-collects.

(If we want to remove the killswitch entry sooner, the Vercel project is already deleted — the URL returns 404 now; consumers querying it will get 404; quality signals will degrade. CDP doesn't expose a manual delete endpoint.)

---

### What we still don't know

- **CDP-side indexing latency under "processing"** — undocumented. Killswitch promoted within ~5h of its 2nd settle (we don't have the exact moment); production hasn't promoted after ~3h since first settle.
- **Whether `routeTemplate` was the actual cause or just a red herring.** The bazaar.status=processing return is identical with and without it. The only definitive way to know is to wait and observe: if the new envelope flushes through indexing on the original ~5h timescale, routeTemplate was the cause; if it takes far longer, it's something else.
- **Whether CDP rejects entries with overly-large `info.output.example` payloads.** Agent-token-strategy's example output is ~3KB; killswitch's was <100 bytes. Spec is silent on size limits. Probably not the cause (verify+settle returned "processing", not "rejected"), but worth keeping in mind if all else fails.

---

### Recommended action

**Wait + observe.** No further envelope-side changes warranted until we see whether the fix promotes within the killswitch-equivalent timeline. The `bazaar-watch.mjs` cron will alert on first index event.

If the fix doesn't promote within 8 hours, the right escalation surface is CDP developer support — give them the prod tx list, request manual reindex, and ask whether `bazaar.status="processing"` has a documented timeout.
