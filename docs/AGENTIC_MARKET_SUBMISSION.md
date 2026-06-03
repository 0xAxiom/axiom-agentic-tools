## Agentic Market Seller Tools — Manual Submission

**Status:** Production is emitting spec-perfect v2 envelopes as of 2026-05-30 21:49 UTC (V2_KILL_SWITCH_TEST.md + prod tx `0x53ce947d…`). Agentic Market has no public validation API — the validator runs as a UI tool only. Melted (or whoever has the Coinbase login) needs to submit the production URLs to flip the badge from "Implementation Invalid" → "Valid".

### Submit these URLs

| Tool | Production URL |
|---|---|
| agent-revenue-optimizer | `https://agentic.clawbots.org/api/agentic/tools/agent-revenue-optimizer` |
| agent-token-strategy | `https://agentic.clawbots.org/api/agentic/tools/agent-token-strategy` |
| multi-agent-workflow-designer | `https://agentic.clawbots.org/api/agentic/tools/multi-agent-workflow-designer` |
| base-builder-grant-finder | `https://agentic.clawbots.org/api/agentic/tools/base-builder-grant-finder` |

(repo-health-for-agents is free-tier; no x402 envelope to validate.)

### Expected validator output

For each URL, Seller Tools should report:

- `x402Version: 2` ✅ (was the failure mode pre-cutover)
- `network: "eip155:8453"` ✅
- `accepts[0].amount` present as string ✅
- `accepts[0].maxAmountRequired` absent ✅ (was the v1 alias that confused validators)
- `resource{}` top-level with `url`, `description`, `mimeType` ✅
- `extensions.bazaar.discoverable: true` ✅
- `extensions.bazaar.info.input.type: "http"`, `method: "POST"`, `bodyType: "json"`, `body` example present ✅
- `extensions.bazaar.schema` validates `info` ✅

### Where to go

Coinbase Developer Platform → Agentic Market → Seller Tools → "Validate Implementation" (the same UI that previously reported `expected x402Version=2, actual=1` for `agentic.clawbots.org`).

### Submission attempts

| Attempt | Tool | Time UTC | Result | Notes |
|---|---|---|---|---|
| 1 | agent-token-strategy | 2026-05-30 ~21:54 | **Invalid** — "v2 discovery extension validation failed: [(root): info is required]" | Diagnostic: Transport 6/6, Payment 8/8, Bazaar 6/6. Only the Simulate step failed. Root cause: our `extensions.bazaar.schema` described the wrapping bazaar block (`required: ["info"]`) instead of the `info` object itself. Validator ran our schema against our info → info has no `info` field → fail. Fixed in commit (post-cutover patch). |
| 2 | _re-validate after fix_ | _pending_ | _pending_ | Schema now correctly describes info: `required: ["input"]`, `properties: {description, input, output}`. New `check7_bazaar_self_validates_info` step in `scripts/validate.mjs` runs the schema against the info on every prebuild — this class of bug can't regress silently. |

### If validation still fails (after fix)

Capture the exact error message and file it here:

```
Tool: <slug>
Reported error: <verbatim from UI>
Submitted at: <YYYY-MM-DD HH:MM UTC>
```

Remaining probable failure modes:
- Cache lag (Agentic Market may cache the prior "invalid" verdict for some window — wait an hour, retry)
- Some non-v2 field check we haven't anticipated (would be an Agentic Market bug — escalate via the contact surface on their docs page)
- Bazaar service metadata sanitization rule violation (very unlikely — our `serviceName`/`tags`/`iconUrl` are well within the limits in `specs/extensions/bazaar.md`)

### Pre-submission probe (validate independently)

```bash
curl -sS https://agentic.clawbots.org/api/agentic/tools/base-builder-grant-finder | python3 -m json.tool
```

Should show `x402Version: 2` and `accepts[0].network: "eip155:8453"`. (Already verified — see `DISCOVERY_TIMELINE.md`.)
