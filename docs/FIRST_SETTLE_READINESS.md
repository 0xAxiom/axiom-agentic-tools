# First-Settle Readiness Report

**Date:** 2026-05-30 (16:35 UTC)
**Target:** seed a real x402 settlement through the CDP facilitator against
`agentic.clawbots.org`, so Bazaar / agentic.market / 402index start indexing
all 5 tools.

## Verdict

> **READY EXCEPT FOR ONE BLOCKER: payer wallet must hold ≥0.06 USDC on Base.**

Every other prerequisite is satisfied. Once a funded wallet's private key is
exposed as `X402_PRIVATE_KEY`, the command below executes the settlement.

## Prerequisite checks

| # | Check | Status |
|---|---|---|
| 1 | `scripts/self-pay-first-settle.mjs` exists | ✓ |
| 2 | `viem`, `viem/accounts`, `viem/chains` installed | ✓ |
| 3 | `x402-fetch` installed | ✓ |
| 4 | Treasury wallet `0x523Eff3d…dde5` ETH balance ≥ 0.0005 ETH (for gas) | ✓ (`0.04548 ETH`) |
| 5 | Treasury wallet USDC.balanceOf ≥ 0.06 USDC | ✗ **`0.00 USDC`** |
| 6 | Target endpoint reachable + returns x402 v2 envelope | ✓ (`HTTP/2 402`, `PAYMENT-REQUIRED` 11,888 bytes, `amount: 50000` = $0.05) |
| 7 | CDP facilitator reachable | ✓ (`HTTP/2 401` on unauth GET — alive) |
| 8 | `agentURI(1183)` points at the JSON that lists this lane | ✓ (`agent-registration.json`, 26 services incl. canonical MCP) |
| 9 | Settlements ledger path writable | ✓ (`public/.well-known/agentic/settlements.json` will be created on first run) |

## The one blocker

**Payer wallet must hold ≥0.06 USDC.** The settlement signs an EIP-3009
`transferWithAuthorization(payer → payTo, value)` for $0.05 USDC. Even when
`payer == payTo` (self-pay), the USDC contract enforces a balance check
on the `from` side — the transfer reverts if balance is below `value`.
Net economic effect after the tx: **roughly zero** (USDC cycles back to
the same wallet; cost ≈ Base gas ≈ $0.001 + facilitator fee, if any).

Two paths to unblock — pick whichever is easier:

### Path A — fund treasury, then self-pay

1. From any wallet that holds USDC on Base, send **0.06 USDC** (or more) to
   `0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5`.
   *(via Coinbase, a Base-native wallet, Bridge from L1, etc.)*
2. Wait for confirmation (~2s).
3. Run the command in §"Exact command" below with the treasury's private key
   exported as `X402_PRIVATE_KEY`.
4. USDC routes back to treasury at settle time; net change ≈ 0.

### Path B — use any wallet that already holds USDC on Base

1. Pick any wallet that holds ≥0.06 USDC + a small ETH on Base.
   *(personal hot wallet, dedicated tool-test wallet, etc.)*
2. Export that wallet's private key as `X402_PRIVATE_KEY`.
3. Run the command below.
4. The settlement routes the $0.05 USDC payment **to the treasury** (which
   is hard-coded as `payTo` in `tools/<slug>/spec.mjs:20`); CDP indexes the
   treasury as the merchant. Treasury USDC balance goes up by $0.05.

## Exact command

Pick the target slug (default `base-builder-grant-finder` at $0.05 is the
cheapest paid tool). Then:

```bash
cd ~/Github/axiom-agentic-tools

# Path A — treasury key from a secret store. Replace the inner command
# with however your secret manager exposes the key (1Password, Bitwarden,
# Keychain with whatever entry name you use, plaintext file, etc.).
export X402_PRIVATE_KEY=$(security find-generic-password \
  -a "$USER" -s 'x402-private-key' -w)

# Optional overrides:
#   TARGET_SLUG=base-builder-grant-finder | agent-revenue-optimizer |
#               agent-token-strategy | multi-agent-workflow-designer
#   PUBLIC_BASE_URL=https://agentic.clawbots.org  (default)

node scripts/self-pay-first-settle.mjs
```

### One-liner (if your key is already in env)

```bash
TARGET_SLUG=base-builder-grant-finder \
  node scripts/self-pay-first-settle.mjs
```

## Expected output

```
==> self-pay first settle
    payer  : 0x<your wallet>
    target : https://agentic.clawbots.org/api/agentic/tools/base-builder-grant-finder
    input  : {"category":"ai-agent","stage":"prototype","has_live_base_contract":true,"max_results":5}
    status : 200
    settle : ✓ success
    tx     : 0x<base tx hash>
    payer  : 0x<your wallet>
    network: base
    basescan: https://basescan.org/tx/0x<base tx hash>
    ledger : public/.well-known/agentic/settlements.json (1 entries)

==> tool response (200 OK):
{ <grant-finder JSON output, ~1200 chars> }

✓ first paid settle complete. CDP Bazaar should index agentic.clawbots.org within ~6h.
  Verify: curl -s 'https://api.cdp.coinbase.com/platform/v2/x402/discovery/merchant?payTo=0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5' | jq '.pagination.total'
```

## Verify the settlement landed

```bash
# 1. Basescan — confirm the transfer event
open "https://basescan.org/tx/<TX_HASH>"

# 2. Settlements ledger updated
jq . public/.well-known/agentic/settlements.json | tail -20

# 3. CDP Bazaar indexer poll (resolves within ~6h of the settle)
curl -s 'https://api.cdp.coinbase.com/platform/v2/x402/discovery/merchant?payTo=0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5' \
  | jq '{total: .pagination.total, first_resource: .resources[0].resource, last_settle: .resources[0].lastSettlementAt}'

# 4. agentic.market crawler — within ~24h
curl -s 'https://agentic.market/api/discover?domain=agentic.clawbots.org'
```

## Failure modes worth knowing about

| Symptom | Likely cause | Fix |
|---|---|---|
| Script exits "`X402_PRIVATE_KEY not set`" | env var missing | export from secret store |
| Script exits "`X402_PRIVATE_KEY must be 0x + 64 hex characters`" | bad key format | check whether the secret store added a newline or `0x` is missing |
| Script exits "`fetch failed`" with no status | network / DNS / TLS to agentic.clawbots.org | rerun; retry from a different network |
| Status `400 bad_input` | tool input schema rejected the body (none of the 4 tool inputs in `TOOL_INPUTS` should hit this) | inspect `body.fieldErrors`; if a spec changed, sync `TOOL_INPUTS` |
| Status `402` came back instead of `200` | `x402-fetch` couldn't sign or facilitator rejected verify | check `X402_FACILITATOR_URL` (default CDP), check wallet has the USDC balance for the value in the 402 envelope |
| Status `200` but no `X-PAYMENT-RESPONSE` header | server completed without settling — should not happen with v0.1.6 | open a security issue with the request ID; do not retry from the same nonce |
| `transferWithAuthorization` reverted with `ERC20: transfer amount exceeds balance` | wallet under-funded | top up — the script's `≥0.06 USDC` requirement is the floor |

## What changes after this lands

1. **CDP indexer** sees `payTo=0x523Eff…dde5` on a real on-chain settle event
   and crawls the merchant's `/.well-known/agentic/openapi.json` (which is
   how Bazaar surfaces tools).
2. **agentic.market**'s crawler ranks merchants by `lastSettlementAt`;
   this bumps us out of the cold-start "no settles" bucket.
3. **402index.io** picks up the merchant within the same crawl window.
4. **The local ledger** `public/.well-known/agentic/settlements.json`
   becomes the source of truth for the `agentic.health.recent_settlements`
   field (already wired through `api/agentic/health.mjs`).

## After the settle, two manual follow-ups

1. **Re-deploy** `agentic.clawbots.org` so the new
   `public/.well-known/agentic/settlements.json` ships to production.
   `cd ~/Github/axiom-agentic-tools && vercel build --prod && vercel deploy --prebuilt --prod --archive=tgz`
2. **Commit** the ledger entry on `origin/main` so it's reproducible:
   `git add public/.well-known/agentic/settlements.json && git commit -m "ledger: first settle <tx hash>" && git push`
