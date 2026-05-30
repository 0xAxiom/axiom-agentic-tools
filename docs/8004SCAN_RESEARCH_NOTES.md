# 8004scan Best-Practices Research Notes

**Date:** 2026-05-30
**Source:** `https://best-practices.8004scan.io/docs/` (LLM-optimized `.md`
routes preferred where available).
**Scope of pages reviewed:**

- `00-CONVENTIONS.md`
- `01-agent-metadata-standard.md`
- `implementation/agent-metadata-parsing.md`
- `implementation/migration-v0-4-to-v1-0.html` (legacy `endpoints → services`)
- `implementation/migration-v1-to-v2.md`
- `extensions/data-uri-compression.html`
- `extensions/04-attachment-pattern-standard.html`

## 1. Current standard version

The metadata standard is at **v1.x** as of the Jan 2026 update. v2.0 of the
**feedback** standard (separate from metadata) is also active. The two
versions cover different facets:

- Metadata v1.x: agent-registration.json shape and parsing.
- Feedback v2.0: replaces fixed `score (uint8)` with `value (int128) + valueDecimals (uint8)`.

Migration v1 → v2 (feedback): mandatory contract function signature change
in `submitFeedback`. **No `setAgentURI` is required for v2 migration** —
v2 only updates the feedback signaling path, not agent metadata storage.

RFC 2119 keywords (`MUST / SHOULD / MAY / MUST NOT`) govern field
requirements throughout. Unknown fields **MUST NOT** be rejected; custom
extensions use reverse-domain notation: `x-<domain>-<fieldname>`.

## 2. Required metadata fields (SHOULD)

| Field | Spec text |
|---|---|
| `type` | `"https://eips.ethereum.org/EIPS/eip-8004#registration-v1"` |
| `name` | 3–200 chars, unique, descriptive |
| `description` | 50–500 chars; explain capabilities + interaction methods |
| `image` | https://, ipfs://, ar://, data: URI |
| `services` | array of service objects (see §3) |
| `registrations` | array linking offchain JSON to onchain NFT (CAIP-10) |

## 3. Services array shape

```json
{
  "name": "ServiceType",
  "endpoint": "url_or_identifier",
  "version": "protocol_version"
}
```

Reserved service types with semantic conventions:

| Service | Required fields | Notes |
|---|---|---|
| `MCP` | `endpoint`, `version` (`YYYY-MM-DD`) | optional `mcpTools`, `capabilities` arrays |
| `A2A` | `endpoint` (`/.well-known/agent-card.json`), `version` (typically `0.3.0`) | optional `a2aSkills` |
| `OASF` | `endpoint`, `version`, `skills`, `domains` | hierarchical taxonomy |
| `agentWallet` | `endpoint` (CAIP-10) | **reserved** — updated via `setAgentWallet()`, NOT `setMetadata()` |
| `ENS` | `endpoint` = ENS name, `version` = `"v1"` | |
| `DID` | `endpoint` = W3C DID identifier | |
| `Web` (v1.1) | URL | human-facing |
| `email` (v1.1) | mailto | human-facing |

**Field rename (Jan 2026 spec):** `endpoints` → `services`. Both are accepted
by parsers; `services` takes precedence; `endpoints` triggers `WA031`
warning. We use `services`.

## 4. Recommended optional fields (MAY)

| Field | Notes |
|---|---|
| `x402Support` | boolean. If `true`, SHOULD have an `agentWallet` service. |
| `active` | boolean (default false). `active:false` triggers `agent_not_active`. |
| `supportedTrust` | enum array. Valid: `"reputation"`, `"crypto-economic"`, `"tee-attestation"`, `"social-graph"`. |
| `updatedAt` | unix timestamp (freshness signal for indexers). |

We have all four set; `x402Support: true` and `updatedAt` were added in
the 2026-05-30 refocus.

## 5. Parsing behavior (`agent-metadata-parsing.md`)

Parser tries URI format in frequency order:

1. **`data:`** (36% of corpus) — fastest, no fetch
2. **`ipfs://`** (51%) — gateway fallback chain
3. **`http(s)://`** (22%) — timeout + redirect handling
4. **plain JSON fallback** — triggers `plain_json_without_uri_scheme` warning

**5-tier validation:**

1. Syntax — URI + JSON parse
2. Schema — required fields present (`type`, `name`, `description`, `image`)
3. Service — services valid + reachable
4. Semantic — CAIP formats, version strings
5. Status — `active: true` confirmed

Parse status outcomes: `"error"`, `"warning"`, `"success"`. Display:
red/yellow/blue badges. Population stats from the doc: "perfect: 58.1%,
success with warnings: 11.8%, total: 69.9%."

## 6. Content-addressing guidance (`01-agent-metadata-standard.md`)

Immutability priority (best → worst):

1. **Data URI** (`data:application/json;base64,...`) — onchain, **guaranteed
   immutability**, high gas (70k–340k).
2. **IPFS / Arweave** (`ipfs://CID`, `ar://TX_ID`) — content-addressed,
   **strong immutability**, low gas, requires pinning.
3. **HTTPS** — mutable, centralized, low gas, **NO immutability guarantees**.
   Triggers `WA040`.

**Mitigation for HTTPS:** the spec defines `agentHash` =
`keccak256(canonicalJSON)` with alphabetically sorted keys. Set via
`setMetadata(agentId, "agentHash", hash)`. Indexers verify HTTP content
matches owner-signed hash.

## 7. Data URI compression extension

For data URIs nearing the ERC-8004 storage limit (~24 KB), the extension
permits gzip-compressed base64:

```
data:application/json+gzip;base64,...
```

Compressed payload SHOULD include a `content-encoding` marker. Parsers
SHOULD attempt decompression before JSON parse. **Not relevant for our
current setup** — we serve from HTTPS.

## 8. Attachment pattern (`extensions/04-attachment-pattern-standard`)

For metadata that needs larger payloads (tool catalogs, capability lists,
schema bundles) without bloating the main JSON, the standard defines an
`attachments[]` array:

```json
"attachments": [
  { "url": "ipfs://...", "type": "application/json", "purpose": "tool-catalog", "hash": "0x..." }
]
```

This is the **canonical location for a large tool inventory** when the main
`services[]` should describe the agent (not enumerate endpoints). Our
2026-05-30 refocus uses `capabilities.toolPass.tools` for the 18 Tool Pass
entries; an alternative compliant shape would be `attachments[]` pointing
at a separate URL. Either is valid; `capabilities.*` is more compact for
modest catalogs.

## 9. Migration implications

| Migration | On-chain action required? |
|---|---|
| v0.4 → v1.0 metadata (`endpoints` → `services`) | No. Both names parsed. Update offchain JSON only. |
| v1.0 → v1.1 metadata (`web`, `email` service types) | No. Additive only. |
| v1.x → v2.0 **feedback** (`score` → `value`+`valueDecimals`) | Yes — but only affects feedback submission, not agent metadata. |
| Agent description / tags / services content change | No on-chain action **per spec**. But indexers may cache; re-emitting `URIUpdated` is a cheap way to nudge a re-crawl. |

## 10. Onchain update implications for Axiom

Findings from on-chain probing (see `docs/8004SCAN_ONCHAIN_STATE.md`):

- The `IdentityRegistry` contract at
  `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` is an **EIP-1967 proxy** with
  implementation `0x7274e874ca62410a93bd8bf61c69d8045e399c02`.
- `tokenURI(1183)` returns a vestigial localhost URL (mint-time placeholder).
- `agentURI(uint256)` getter **reverts** — the contract does not expose
  agentURI via that signature.
- `getMetadata(1183, "agentURI")` returns the empty string.
- **8004scan indexes via the `URIUpdated(uint256, address, string)` event**
  emitted by `setAgentURI`. Event topic
  `0x3a2c7fffc2cba7582c690e3b82c453ea02a308326a98a3ad7576c606336409fb`.
- The latest `URIUpdated` event for agent 1183 carries
  `https://www.clawbots.org/.well-known/agent-registration.json`.

Consequence: **to nudge 8004scan to re-crawl after an offchain JSON change,
re-emit `setAgentURI(1183, <same URL>)`.** Gas cost is ~42 k on Base
(~$0.001). The URL doesn't have to change; only a fresh event log matters.

## 11. Exact actions Axiom needs

| Item | Action | Status |
|---|---|---|
| Description (50–500 chars) | Rewrite to autonomous-agent statement | ✓ done (2026-05-30) |
| Services slimmed to identity | A2A/Web/MCP/Agentic/Manifest/OpenAPI/ENS/Wallet | ✓ done |
| Tool Pass relocated | Move to `capabilities.toolPass.tools` | ✓ done |
| Tags refocused | MCP/agentic/x402/bazaar/smithery led | ✓ done |
| `x402Support: true` | Add (was missing) | ✓ done |
| `updatedAt` | Add (was missing) | ✓ done |
| `agentWallet` service (CAIP-10) | Present as `Wallet` entry | ✓ done |
| `services.MCP.version` date format `YYYY-MM-DD` | `2025-11-25` ✓ | ✓ done |
| `agentHash` on-chain (mitigates WA040) | OPTIONAL — see §6 + content-addressing decision doc | open follow-up |
| Re-emit `URIUpdated` event to refresh 8004scan | one-shot `setAgentURI` call | ✓ done (tx `0x3d9261…`) |
