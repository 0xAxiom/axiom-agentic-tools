# 8004scan On-chain State — Agent 1183 (Base)

**Date:** 2026-05-30 (read window 16:30–17:00 UTC)
**Network:** Base mainnet (chainId `8453`).
**Agent ID:** `1183` (`0x49f` hex).

## Contract

| Field | Value |
|---|---|
| Proxy address (the IdentityRegistry) | `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` |
| Proxy pattern | EIP-1967 (storage slot `0x360894a1...382bbc`) |
| Implementation address (current) | `0x7274e874ca62410a93bd8bf61c69d8045e399c02` |
| Contract `name()` | `"AgentIdentity"` |
| ABI source | inferred via probing (Basescan API V1 deprecated; V2 endpoint needs `chainid` + API key — not available locally) |
| Spec | ERC-8004 IdentityRegistryUpgradeable (v1.x metadata, v2.0 feedback) |

## Ownership / authorization

| Read | Value |
|---|---|
| `ownerOf(1183)` | `0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5` (Axiom treasury) |
| `isAuthorizedOrOwner(0x523E…dde5, 1183)` | `true` ✓ |

Treasury **is** authorized to update agent 1183's metadata. Confirmed via
viem `readContract` calls; the corresponding receipt for the most recent
`setAgentURI` tx (`0x3d9261458186c02d1d1c1447962fab1545619ae6d628f5e0467eb8f31f91f0af`)
shows the `from` address is `0x523Eff…dde5` and the tx succeeded.

## Read methods we probed

| Method | Selector | Result for 1183 |
|---|---|---|
| `tokenURI(uint256)` | `0xc87b56dd` | `http://localhost:4000/api/v1/agents/33b76974-ec14-4304-b9b2-0c211b0884f1/metadata` (vestigial mint URL — DO NOT USE) |
| `agentURI(uint256)` | `0x78396cb3` | **reverts** (function not exposed on this implementation) |
| `getMetadata(uint256, string)` ("agentURI") | derived | empty string |
| `metadata(uint256, string)` ("agentURI") | derived | reverts |
| `getMetadataKeys(uint256)` | derived | reverts (function absent) |
| `agentInfo(uint256)` | derived | reverts (function absent) |
| `agentHash(uint256)` | derived | RPC RPC error (likely absent) |
| `agentWallet(uint256)` | derived | RPC error (likely absent on this impl) |
| `ownerOf(uint256)` | `0x6352211e` | treasury ✓ |
| `isAuthorizedOrOwner(address, uint256)` | derived | `true` ✓ |
| `name()` | `0x06fdde03` | `"AgentIdentity"` |

## Write methods used

| Method | Selector | Confirmed |
|---|---|---|
| `setAgentURI(uint256, string)` | `0x0af28bd3` | ✓ via 4byte directory + tx history match |

## How 8004scan actually reads metadata for this agent

Because the `agentURI`/`metadata` getters do not return the canonical URL,
the indexer cannot be relying on read-call discovery. The path that works
is **event-log indexing**:

```
event URIUpdated(uint256 indexed agentId, address indexed updater, string uri)
topic[0] = 0x3a2c7fffc2cba7582c690e3b82c453ea02a308326a98a3ad7576c606336409fb
```

This event is emitted on every `setAgentURI` call. 8004scan's indexer
subscribes to the registry contract, captures the URI from event data,
and uses it as the agent's metadata URL.

### Latest `URIUpdated` events for agent 1183

| Block | Tx | URI |
|---|---|---|
| 46596416 | `0x70d8065e3d44935535c769bc716c93b9dc4672ee8b7642f130a4d98d378911f1` | `https://www.clawbots.org/.well-known/agent-registration.json` (initial set) |
| latest | `0x3d9261458186c02d1d1c1447962fab1545619ae6d628f5e0467eb8f31f91f0af` | `https://www.clawbots.org/.well-known/agent-registration.json` (refresh ping, 2026-05-30) |

## Slot vs surface distinction

| Surface | What it is | Source for 8004scan? |
|---|---|---|
| **agentURI** | Conceptual: the canonical metadata URL for an agent | YES (read from `URIUpdated` events) |
| **tokenURI** | ERC721 standard URI — vestigial here, returns mint placeholder | NO (stale localhost) |
| **off-chain JSON metadata** | `https://www.clawbots.org/.well-known/agent-registration.json` | YES (fetched by indexer after event capture) |
| **8004scan indexed display** | Cached parsing of the off-chain JSON | downstream of both above |

## Exact update method needed

To refresh 8004scan after any off-chain JSON change:

```js
// viem
await wallet.writeContract({
  address: "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432",
  abi:     parseAbi(["function setAgentURI(uint256, string)"]),
  functionName: "setAgentURI",
  args:    [1183n, "https://www.clawbots.org/.well-known/agent-registration.json"],
});
```

Gas: ~42 k on Base (~$0.001 at current ETH price). Idempotent at the URL
level — the URL value can stay the same; only the new event log matters
for indexer refresh.

## What we did NOT touch (and why)

- `tokenURI(1183)` — still the localhost mint URL. Out of scope; 8004scan
  doesn't use it.
- `agentWallet` storage — `Wallet` service entry in the offchain JSON is
  the discoverability path; the v1.x spec reserves `setAgentWallet()` for
  this, but the impl on this proxy doesn't expose it. The CAIP-10 entry in
  `services[].Wallet` is the spec-compliant alternative.
- `agentHash` — not set. Optional mitigation for `WA040`. See
  `docs/8004SCAN_CONTENT_ADDRESSING_DECISION.md` for the cost/benefit;
  recommendation is to add it later, not now.

## Sources

- ERC-8004 IdentityRegistryUpgradeable (deployed `0x8004A169…`)
- 4byte directory selector lookup: `https://www.4byte.directory/api/v1/signatures/?hex_signature=0x0af28bd3`
- Best-practices guidance: `https://best-practices.8004scan.io/docs/01-agent-metadata-standard.md`
- Tx receipts on Basescan
