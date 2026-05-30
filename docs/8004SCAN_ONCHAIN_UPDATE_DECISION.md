# On-chain Update Decision

**Date:** 2026-05-30
**Question:** does the 2026-05-30 metadata refocus require an on-chain
update?

## Verdict

> **Yes — execute a `setAgentURI` "refresh ping" with the same URL.**
> Executed at tx `0x3d9261458186c02d1d1c1447962fab1545619ae6d628f5e0467eb8f31f91f0af`.
> Gas: 41,617 (~$0.001).

## Reasoning

The metadata URL itself is unchanged
(`https://www.clawbots.org/.well-known/agent-registration.json`). Only the
content at that URL changed. The naive answer would be "no on-chain action
needed."

But on-chain probing of the IdentityRegistry implementation (`0x7274e874ca…`)
showed:

- `agentURI(uint256)` reverts (not exposed).
- `tokenURI(1183)` returns a vestigial localhost mint URL.
- `getMetadata(1183, "agentURI")` returns the empty string.

Therefore **8004scan cannot be reading the URL via a getter call.** It
indexes via the `URIUpdated(uint256 indexed agentId, address indexed updater, string uri)`
event emitted by `setAgentURI`. Without a fresh event, the indexer has no
trigger to re-crawl the off-chain JSON. The risk of skipping the on-chain
ping is that the 8004scan UI keeps rendering the pre-refocus payload until
its scheduled crawl (cadence unknown, possibly multi-day).

A fresh `setAgentURI` call:

- Emits a new `URIUpdated` event with the same URL.
- Forces the indexer to re-fetch the URL and re-parse.
- Costs ~$0.001 on Base.
- Is idempotent at the JSON-content level.

## Pre-flight checks performed

| Check | Result |
|---|---|
| Wallet authorized (`isAuthorizedOrOwner(treasury, 1183)`) | ✓ `true` |
| Treasury ETH balance ≥ tx cost | ✓ ~0.043 ETH on Base |
| Gas estimate | 41,990 |
| Target URL reachable (HTTP 200 + canonical content) | ✓ verified before sending |
| URL string length within encoding limits | ✓ 60 bytes |

## Execution

```js
await wallet.writeContract({
  address:      "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432",  // proxy
  abi:          parseAbi(["function setAgentURI(uint256, string)"]),
  functionName: "setAgentURI",
  args:         [1183n, "https://www.clawbots.org/.well-known/agent-registration.json"],
});
```

| Output | Value |
|---|---|
| Signer | `0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5` |
| To | `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` |
| Tx hash | `0x3d9261458186c02d1d1c1447962fab1545619ae6d628f5e0467eb8f31f91f0af` |
| Status | success (`0x1`) |
| Gas used | 41,617 |
| `URIUpdated` event emitted | ✓ |
| Basescan | https://basescan.org/tx/0x3d9261458186c02d1d1c1447962fab1545619ae6d628f5e0467eb8f31f91f0af |

## Wallet signing safety

- Treasury private key was read from macOS Keychain at runtime
  (`security find-generic-password`) and held only in `process.env`.
- Key never printed, never written to disk.
- Public signer address was logged for audit (`0x523Eff…dde5`).
- Tx hash was logged for audit (not a secret).
- Script exits non-zero on any RPC or simulation failure; no silent
  fallback.

## Future on-chain operations (deferred)

| Op | When |
|---|---|
| `setMetadata(1183, "agentHash", keccak256(...))` (mitigates WA040) | next pass after refocus has settled in 8004scan |
| Repeat `setAgentURI` refresh ping | next time the canonical JSON changes substantively |
| `setAgentWallet(...)` if/when contract exposes it | if a future implementation upgrade adds it; current proxy does not |
