# Content-Addressing Decision — agentURI for agent 1183

**Date:** 2026-05-30
**Best-practices source:**
- `https://best-practices.8004scan.io/docs/01-agent-metadata-standard.md` §Content-addressing
- `https://best-practices.8004scan.io/docs/extensions/data-uri-compression.html`
- `https://best-practices.8004scan.io/docs/extensions/04-attachment-pattern-standard.html`

## Verdict

> **Keep HTTPS for now.** Add `agentHash` (option F1) as a small follow-up to
> close `WA040`. Do **not** migrate to IPFS/Arweave/data-URI.

## Options evaluated

### A. HTTPS only (current)

```
URIUpdated: https://www.clawbots.org/.well-known/agent-registration.json
```

| Trait | Value |
|---|---|
| Immutability | NONE — content can change at any time |
| Gas | minimal (one-shot `setAgentURI`) |
| Update flexibility | instant (deploy JSON, indexer re-crawls) |
| Operational cost | none beyond Vercel deploys |
| WA040 warning | YES |
| Indexer trust signal | none beyond TLS |

### B. IPFS (content-addressed)

```
URIUpdated: ipfs://bafy...
```

| Trait | Value |
|---|---|
| Immutability | strong (CID = content hash) |
| Gas | one-shot `setAgentURI` per JSON change |
| Update flexibility | every change requires re-upload + on-chain tx |
| Operational cost | IPFS pinning service ($), upload step in CI, retry on pin failure |
| WA040 warning | NO |
| Indexer trust signal | strong |

### C. Dual-publish (HTTPS canonical + IPFS snapshot)

| Trait | Value |
|---|---|
| Immutability | strong for the snapshot pointer |
| Gas | one-shot per snapshot |
| Update flexibility | HTTPS instant, IPFS only on snapshot release |
| Operational cost | both A + B costs |
| WA040 | resolved if `agentURI` is the IPFS one |

### D. Data URI compression

```
URIUpdated: data:application/json+gzip;base64,...
```

| Trait | Value |
|---|---|
| Immutability | guaranteed (stored fully on-chain) |
| Gas | high (~70k–340k per update) |
| Size limit | spec recommends ≤24 KB compressed |
| Our payload | ~3 KB compressed → fits |
| Operational cost | needs a gzip + base64 step at update time |
| WA040 | NO |
| Indexer trust signal | strongest |

### E. Attachment pattern

```json
"attachments": [
  { "url": "ipfs://...", "type": "application/json", "purpose": "tool-catalog", "hash": "0x..." }
]
```

Useful for OUR Tool Pass tool catalog if it grew large. Right now the 18
slugs fit comfortably in `capabilities.toolPass.tools`. Not blocking.

### F. HTTPS + `agentHash` (recommended)

```
URIUpdated: https://www.clawbots.org/.well-known/agent-registration.json
setMetadata(1183, "agentHash", keccak256(canonicalJSON))
```

| Trait | Value |
|---|---|
| Immutability | indirect: indexer can verify the fetched JSON matches the on-chain hash |
| Gas | one-shot per JSON change (regen hash, call setMetadata) |
| Update flexibility | preserves HTTPS update speed |
| Operational cost | one extra tx per content change (~42 k gas, ~$0.001) |
| WA040 | mitigated — indexer can mark profile as "hash-verified" |
| Indexer trust signal | medium-strong, equivalent to IPFS for any indexer that checks hashes |

## Cost / benefit summary

| Path | One-time effort | Per-change effort | Mitigates WA040? | Recommendation |
|---|---|---|---|---|
| A (status quo) | none | none | no | continue if `agentHash` not feasible |
| B (IPFS) | wire up pin service | re-upload + re-pin + setAgentURI | yes | **No** — operational tax outweighs benefit for an active-update profile |
| C (dual-publish) | IPFS infra + dual-write | one extra path | yes | only if we hit institutional buyers who need on-chain proofs |
| D (data URI gzip) | gzip pipeline | re-encode + high-gas tx | yes | **No** — high gas on every change is wrong tradeoff for cron-updated JSON |
| E (attachments) | not blocking | n/a | partially | only if Tool Pass catalog grows past ~50 tools |
| F (HTTPS + agentHash) | 1 script | 1 extra tx | yes (effective) | **Recommended next step** — cheap, preserves flexibility |

## Implementation sketch for F (future PR)

```js
// scripts/refresh-agent-hash.mjs (would be added)
import { keccak256, toHex, parseAbi, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";

const REG_URL = "https://www.clawbots.org/.well-known/agent-registration.json";
const json = await (await fetch(REG_URL)).json();
const canonical = JSON.stringify(json, Object.keys(json).sort());
const hash = keccak256(toHex(canonical));

const wallet = createWalletClient({
  account: privateKeyToAccount(process.env.NET_PRIVATE_KEY),
  chain: base, transport: http(),
});
await wallet.writeContract({
  address: "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432",
  abi: parseAbi(["function setMetadata(uint256, string, string)"]),
  functionName: "setMetadata",
  args: [1183n, "agentHash", hash],
});
```

The IdentityRegistryUpgradeable proxy exposes `setMetadata(uint256, string, string)`
(unverified on Basescan but the v1.x spec lists it as the canonical setter for
`agentHash`). If the impl does not have it, the fallback is to add a separate
`setAgentHash` write or live with WA040.

## Why we are not doing B/D today

- The JSON is regenerated by the website prebuild on every deploy, and by
  several cron jobs in `~/.openclaw/cron/jobs.json`. Each change would
  require IPFS upload + on-chain tx → slow + brittle.
- A failed IPFS pin or RPC error during cron would stale the indexer view.
- Gas economics on Base make D plausible from a cost angle, but the storage-
  per-write of a ~3 KB blob is wasteful when HTTPS works.

## Open follow-up

`docs/FINAL_DISCOVERY_VERIFICATION.md` records `agentHash` as a low-severity,
non-blocking item to land after the current refocus has been validated by
8004scan's next crawl.
