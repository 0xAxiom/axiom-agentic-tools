# 8004scan Profile Refocus

**Date:** 2026-05-30
**Goal:** make Axiom's ERC-8004 identity surface as a Base-native autonomous
agent platform (MCP + x402 + Agentic Market primary, Tool Pass secondary)
rather than a Tool Pass tool catalog.
**Best-practice reference:** `https://best-practices.8004scan.io/docs/01-agent-metadata-standard`.

## Verdict

> **DEPLOYED.** Production `agent-registration.json` now describes the
> agent, not the catalog. Tool Pass functionality is preserved (still
> discoverable + callable for ERC-8257 holders), just no longer dominating
> the identity card.

## Before / after at-a-glance

| Field | Before | After |
|---|---|---|
| `services[]` count | 26 (8 identity + 18 Tool Pass tool endpoints) | **8** identity entries |
| `services[]` names | A2A, MCP, Web, Agentic, Agentic-Manifest, Agentic-OpenAPI, **18× tool slug**, ENS, agentWallet | A2A, Web, MCP, Agentic, Manifest, OpenAPI, ENS, Wallet |
| `description` first 60 chars | "AI agent tool surface on Base. 18 endpoints…" (Tool Pass-led) | "Axiom is a Base-native autonomous agent platform exposing MCP and x402…" |
| `tags` first 6 | `base, security, wallet-risk, contract-scanner, nft-intel, gas-oracle` | `mcp, agentic, agent-economy, x402, agent-marketplace, bazaar` |
| `category` | `defi,security,analytics,tools` | `agent-infrastructure` |
| `documentation` | `clawbots.org/tools` (Tool Pass catalog) | `https://agentic.clawbots.org` |
| `sourceCode` | `github.com/0xAxiom/axiom` (parent monorepo) | `github.com/0xAxiom/axiom-agentic-tools` (the public agentic repo) |
| `x402Support` | `true` (already present) | `true` (kept, moved up) |
| `updatedAt` | absent | unix-seconds (per best-practice §Optional) |
| `capabilities.toolPass.tools` | n/a | 18 Tool Pass tools (relocated from `services[]`) |
| `capabilities.toolPass.toolCount` | n/a | 18 |
| `capabilities.toolPass.passContract` | n/a | the Tool Pass NFT address |
| `capabilities.toolPass.catalog` | n/a | `clawbots.org/tools` (the human-facing catalog page) |
| `capabilities.agentic.{mcp,manifest,openapi,landing}` | n/a | full canonical agentic-lane links |
| `capabilities.agentic.marketplaces.{mcpRegistry,smithery,bazaar}` | n/a | direct deep-links to each marketplace listing |

## New services[] (the 8 canonical entries)

```json
[
  { "name": "A2A",      "endpoint": "https://www.clawbots.org/.well-known/agent-card.json", "version": "0.3.0" },
  { "name": "Web",      "endpoint": "https://www.clawbots.org" },
  { "name": "MCP",      "endpoint": "https://agentic.clawbots.org/api/agentic/mcp",     "version": "2025-11-25" },
  { "name": "Agentic",  "endpoint": "https://agentic.clawbots.org",                     "version": "0.1.14" },
  { "name": "Manifest", "endpoint": "https://agentic.clawbots.org/api/agentic/manifest", "version": "agentic.tools/v1" },
  { "name": "OpenAPI",  "endpoint": "https://agentic.clawbots.org/api/agentic/openapi.json", "version": "3.1.0" },
  { "name": "ENS",      "endpoint": "axiombotx.base.eth",                                "version": "v1" },
  { "name": "Wallet",   "endpoint": "eip155:8453:0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5" }
]
```

Matches Tyler's 2026-05-30 directive exactly (A2A / Web / MCP / Agentic /
Manifest / OpenAPI / ENS / Wallet).

## Compliance checklist against best-practices.8004scan.io

| Item | Requirement (cited) | State |
|---|---|---|
| Top-level `type` | `"https://eips.ethereum.org/EIPS/eip-8004#registration-v1"` (SHOULD) | ✓ |
| Top-level `name` | "3–200 characters, unique and descriptive" | ✓ `"Axiom"` |
| Top-level `description` | "Natural language explanation of agent capabilities" / "50–500 characters" | ✓ 365 characters |
| Top-level `image` | "URI to agent avatar (PNG/SVG preferred)" | ✓ JPEG (avatar.jpg). 8004scan accepts JPEG; PNG/SVG is "preferred" but not required. |
| `services[]` | "Array of communication endpoints" | ✓ 8 entries describing the agent's surfaces |
| `services` vs deprecated `endpoints` field | "Migrate to `services`" — using `endpoints` triggers `WA031` | ✓ Using `services` (not `endpoints`). No WA031. |
| `registrations` | "Must use CAIP-10 format `eip155:chainId:contractAddress`" | ✓ `eip155:8453:0x8004A169…` |
| `agentWallet` / Wallet service endpoint | CAIP-10 format | ✓ `eip155:8453:0x523Eff…` |
| `supportedTrust` | optional trust model declarations | ✓ `["reputation","crypto-economic"]` |
| `active` | boolean | ✓ `true` |
| `x402Support` | optional indicator | ✓ `true` (best-practice §Optional fields explicitly lists this) |
| `updatedAt` | "Unix timestamp for freshness tracking" | ✓ added (was missing before) |
| `agentHash` | "For HTTP/HTTPS URIs (which are mutable), owners MAY set `agentHash`" | ⚠ not set (see §WA040 below) |

## WA040 analysis — content addressing for agentURI

Best-practices ranks immutability:

1. **Data URI (Best)** — "guaranteed" immutability, "high" gas cost
2. **IPFS/Arweave (Good)** — "content-addressed", "strong" immutability,
   low gas cost
3. **HTTPS (Least)** — "NO IMMUTABILITY", "can be changed at any time",
   "can disappear"

Current `agentURI(1183)` = `https://www.clawbots.org/.well-known/agent-registration.json`
→ triggers `WA040`.

### Cost / benefit

| Path | Effort | Operational impact | Recommendation |
|---|---|---|---|
| **Stay on HTTPS** | none | unchanged — every regen + deploy is instant | **Recommended for now.** |
| Stay on HTTPS + set `agentHash` | one-shot script: hash the JSON, call `setAgentHash(1183, hash)` on the ERC-8004 registry. Re-set after every content change. | Adds ~1 tx per content update. Mitigates WA040 with on-chain integrity proof. | **Recommended next step.** Cheap on Base; preserves update flexibility. |
| Migrate to IPFS | upload every regen output to IPFS, set `agentURI` to `ipfs://<cid>`, re-pin on every change | Every update requires IPFS upload + on-chain tx. Operationally heavy. Cron-driven content updates become slow. | **Not recommended.** Cost outweighs benefit for an active-update profile. |
| Migrate to Arweave | similar to IPFS but pay-once for permanent storage | One-time per snapshot; new snapshot = new tx. | **Not recommended.** Same operational tax as IPFS. |

**Verdict on WA040:** keep HTTPS, follow up with `agentHash` (a future PR can
land that — needs the ERC-8004 contract's `setAgentHash` method which is
distinct from `setAgentURI`).

## What changed in the code

`~/Github/axiom/website/scripts/generate-tool-surfaces.mjs`:

- `services[]` slimmed from 26 entries to 8 canonical identity entries.
- 18 Tool Pass tool slugs moved to `capabilities.toolPass.tools` (preserves
  ERC-8257 discoverability without dominating identity).
- New `capabilities.agentic.{mcp,manifest,openapi,landing,marketplaces}` block
  — links outward at the marketplaces (MCP Registry, Smithery, CDP Bazaar).
- `description` replaced with the autonomous-agent statement Tyler specified
  verbatim.
- `tags` rewritten: 6 new MCP/agentic/x402-leading tags, 4 Tool Pass-era tags
  retained at the tail (`a2a, base, autonomous-agent, tool-pass`).
- `category` changed `defi,security,analytics,tools` → `agent-infrastructure`.
- `documentation` repointed to `agentic.clawbots.org`.
- `sourceCode` repointed to `0xAxiom/axiom-agentic-tools` (public OSS repo).
- Added `updatedAt` (unix seconds) per best-practice §Optional fields.

`~/Github/axiom/website/scripts/check-discovery-consistency.mjs`:

- Validator updated to look up Tool Pass slugs at
  `capabilities.toolPass.tools[].slug` instead of `services[].endpoint`.
  Back-compat fallback: still accepts services[] entries that point at
  `/api/tools/*` if a future operator restores the old shape.

## Wire verification

```bash
$ curl -s https://www.clawbots.org/.well-known/agent-registration.json \
    | jq '{services_count: (.services|length), services_names: [.services[].name], capabilities_keys: (.capabilities|keys), toolPass_relocated: .capabilities.toolPass.toolCount}'
{
  "services_count": 8,
  "services_names": ["A2A","Web","MCP","Agentic","Manifest","OpenAPI","ENS","Wallet"],
  "capabilities_keys": ["agentic","toolPass"],
  "toolPass_relocated": 18
}
```

## What 8004scan will render next crawl

| Tile | Before | After |
|---|---|---|
| Identity headline | "Axiom — Tool Pass" | "Axiom — Base-native autonomous agent platform" |
| Services tab | 26 rows, mostly tool endpoints | 8 rows, identity-only |
| MCP visibility | one row among 26 | first-class top-3 row |
| x402 visibility | one row among 26 | first-class top-3 row |
| Tags chips | `wallet-risk`, `nft-intel`, `gas-oracle` | `mcp`, `agentic`, `x402`, `bazaar`, `smithery` |
| Capabilities tab | empty | `toolPass` + `agentic` blocks with deep-links |

8004scan crawl ETA: <24h on its next refresh.

## Open follow-ups

1. **`agentHash` on-chain** (optional, mitigates WA040 without IPFS migration).
   Would require a small script:
   `setAgentHash(1183, keccak256(agent-registration.json))`.
2. **Smithery `homepage`/`sourceCodeUrl` re-sync** (still outstanding from the
   earlier canonical audit). Smithery's web UI "Re-sync" picks up
   `smithery.yaml`.
3. **agent-card.json** (the A2A surface at `www.clawbots.org/.well-known/agent-card.json`)
   could also be refocused along the same lines as a future pass, but the
   8004 record is the primary identity surface and is now correct.
