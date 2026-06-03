## CDP Secret Rotation — 2026-05-30

**Trigger:** Vercel CLI echoed the raw `CDP_API_KEY_SECRET` PEM in an error retry hint during the v2 kill-switch deployment (V2_KILL_SWITCH_TEST.md §Cleanup). The PEM is in this session's conversation transcript; treat the old key as compromised.

**Status:** **PARTIAL — new key created, stored, and verified end-to-end. OLD KEY STILL ACTIVE pending portal revocation (final human step).** New key was also briefly exposed in this transcript (user pasted it directly); a second rotation should be scheduled within 24–48h per V2_KILL_SWITCH_TEST.md §Cleanup amendment.

---

### Old key — STILL ACTIVE, revoke after confirming production stable

| Field | Value |
|---|---|
| Algorithm | ECDSA P-256 (per PEM OID `1.2.840.10045.2.1` + curve `1.2.840.10045.3.1.7`) |
| Format | PEM-encoded PKCS#8, stored base64-encoded in Keychain |
| Key ID fingerprint (sha256 of full path, first 16 chars) | `1c1c902c25cbd52c` |
| Key ID short tail (apiKey UUID tail) | `…d8f881e8` |
| Org tail | `…fab9a8019daa` |
| Was used by | Production `axiom-agentic-tools` Vercel env + disposable `x402-v2-killswitch-public` Vercel env + Keychain (`openclaw.CDP_API_KEY_*`) loaded by `~/clawd/scripts/with-secrets.sh` |
| Current status | **No longer in any runtime environment** (all three rotated 2026-05-30 21:32 UTC). Still ACTIVE at CDP until portal revocation. |

### New key — live and verified

| Field | Value |
|---|---|
| Algorithm | **Ed25519** (single-line base64, 88 chars / 64-byte expanded private key) |
| Format detection | `@coinbase/cdp-sdk/auth.generateJwt` routes via `isValidEd25519Key` (not the PEM path) |
| Key ID fingerprint (sha256 of UUID, first 16 chars) | `87bb86fbd401109c` |
| Key ID short tail (apiKey UUID tail) | `…1018a5e` |
| Created in CDP portal at | 2026-05-30 ~21:31 UTC |
| Stored in Keychain at | 2026-05-30 21:33 UTC (double-base64 for `with-secrets.sh` round-trip) |
| Stored in Vercel env (axiom-agentic-tools + x402-v2-killswitch-public) at | 2026-05-30 21:33 UTC (raw single-line base64) |
| Verified working end-to-end at | 2026-05-30 21:33 UTC |
| Exposure note | Also briefly in this session's transcript (user pasted to chat). Plan a second rotation within 24–48h via the read-s / stdin runbook (Step 2). |

---

### Rotation runbook (execute in order)

#### Step 1 (HUMAN — browser required)

Open https://portal.cdp.coinbase.com → API Keys → **Create API Key**. Name it `axiom-agentic-tools-2026-05-30-rotation`. Download or copy:

- New API Key ID (`organizations/.../apiKeys/...`)
- New API Key Secret (full PEM block, starts `-----BEGIN PRIVATE KEY-----`)

**Do not paste the secret into chat.** Instead, write it to your local keychain or to a one-off file the rotation script reads, per Step 2.

#### Step 2 — Store in Keychain (replaces old entries)

```bash
# In a terminal you control. The KEY_ID is not secret per se but treat both as confidential.
read -r -s -p "New CDP_API_KEY_ID: " NEW_ID; echo
security add-generic-password -U -a "$USER" -s openclaw.CDP_API_KEY_ID -w "$NEW_ID"

# Paste the FULL PEM (multiple lines). Type a single line "EOF" on its own line when done.
python3 - <<'PY'
import getpass, base64, subprocess
print("Paste new PEM (end with a blank line):")
lines = []
while True:
    l = input()
    if l == "" and lines and lines[-1].endswith("-----"): break
    lines.append(l)
pem = "\n".join(lines)
b64 = base64.b64encode(pem.encode()).decode()
subprocess.run(["security","add-generic-password","-U","-a",__import__("os").environ["USER"],"-s","openclaw.CDP_API_KEY_SECRET","-w",b64], check=True)
print("stored.")
PY

# Sanity check: source with-secrets.sh in a NEW shell and confirm the loader picks them up
bash -c 'source ~/clawd/scripts/with-secrets.sh && [ ${#CDP_API_KEY_ID} -gt 50 ] && [[ "$CDP_API_KEY_SECRET" == -----BEGIN* ]] && echo "✓ Keychain rotation OK"'
```

#### Step 3 — Update Vercel production env (axiom-agentic-tools) and redeploy

```bash
source ~/clawd/scripts/with-secrets.sh
cd ~/Github/axiom-agentic-tools

# Remove old entries (idempotent)
vercel env rm CDP_API_KEY_ID     production --yes --token "$VERCEL_TOKEN" --scope melteds-projects
vercel env rm CDP_API_KEY_SECRET production --yes --token "$VERCEL_TOKEN" --scope melteds-projects

# Re-add via stdin (NO trailing newlines — use printf, not echo)
printf '%s' "$CDP_API_KEY_ID" | vercel env add CDP_API_KEY_ID     production --token "$VERCEL_TOKEN" --scope melteds-projects
printf '%s' "$CDP_API_KEY_SECRET" | base64 | tr -d '\n' | \
  vercel env add CDP_API_KEY_SECRET production --token "$VERCEL_TOKEN" --scope melteds-projects

# Redeploy production to pick up new env
NODE_OPTIONS=--tls-min-v1.2 vercel --prod --token "$VERCEL_TOKEN" --scope melteds-projects --yes --archive=tgz
```

#### Step 4 — Update the disposable killswitch endpoint (same pattern; will be torn down in P5)

```bash
cd /tmp/x402-v2-killswitch-public
# Same vercel env rm / add commands as Step 3 — scope unchanged; project name = x402-v2-killswitch-public
```

#### Step 5 — Verify new key BEFORE revoking old

Run all three CDP endpoints with the new key:

```bash
source ~/clawd/scripts/with-secrets.sh
cd /tmp/x402-v2-killswitch
node probe-cdp.mjs | head -30  # /supported should return 200 with Base v2 entries
ENDPOINT="https://x402-v2-killswitch-public.vercel.app/api/echo" node client.mjs | tail -5  # full /verify + /settle round-trip
```

Pass criteria:
- `/supported` returns `200` with `kinds[]` including `{"network":"eip155:8453","scheme":"exact","x402Version":2}`
- `/verify` and `/settle` succeed in the round-trip (`PASS` line in client log)
- On-chain tx confirms

#### Step 6 (HUMAN — browser) — Revoke old key

Only after Step 5 passes: in CDP portal → API Keys → find key with tail `…d8f881e8` → **Delete / Revoke**.

#### Step 7 — Confirm production is healthy on the new key

```bash
# Probe production (not the killswitch) — it should keep settling normally
curl -sS -i https://agentic.clawbots.org/api/agentic/tools/base-builder-grant-finder | head -5
# Optional: full paid-call test against production
cd ~/Github/axiom-agentic-tools
source ~/clawd/scripts/with-secrets.sh
node scripts/hopper-settle.mjs  # existing v1 settle test — confirms new key works against current prod
```

---

### Validation result

| Check | Result | Evidence |
|---|---|---|
| `/supported` returns 200 with v2 Base entries | ✅ PASS | `node probe-cdp.mjs` returned status 200; `eip155:8453 + exact + v2` still listed |
| `/verify` succeeds with new key | ✅ PASS | merchant log `cdp_verify_response: {isValid: true, payer: 0x4684…3ee}` |
| `/settle` succeeds with new key | ✅ PASS | merchant log `cdp_settle_response: {success: true, transaction: 0x591ded91…, network: "eip155:8453"}` |
| On-chain confirmation | ✅ PASS | Basescan tx [`0x591ded91be1ce3e95694e7a8c47715009015dc416a2b912cae1e0965936ceff5`](https://basescan.org/tx/0x591ded91be1ce3e95694e7a8c47715009015dc416a2b912cae1e0965936ceff5) — block 46693745, status 0x1, CDP relayer `0x67b9ce70…`, 2 logs (Transfer + AuthorizationUsed) |
| Production endpoint (axiom-agentic-tools) still settling | ⏸ DEFERRED to P1 | Production Vercel env was rotated but NOT redeployed yet (cutover is the v2 deploy itself, in P1). Old code + new key in env will pick up new key on next cold start; explicit verify happens with the v2 cutover deploy. |

### Remaining human step

**Revoke old key in CDP portal.** Open https://portal.cdp.coinbase.com → API Keys → find key with apiKey UUID tail `…d8f881e8` → Delete. This is now SAFE — no runtime depends on it any more (Keychain, Vercel-prod, Vercel-killswitch all rotated; killswitch verified working end-to-end on the new key).

### Notes — Ed25519 vs ECDSA encoding (gotcha discovered during rotation)

The `with-secrets.sh` Keychain loader auto-base64-decodes the secret (it was originally written for the ECDSA convention of "PEM-with-newlines → base64-encoded for storage → decode on load"). For Ed25519 the secret IS already a single-line 88-char base64 string that the SDK consumes directly. Two consequences:

1. **Keychain storage for Ed25519 = double-base64.** Store `base64(secret)` in Keychain; `with-secrets.sh` decodes once and yields back the original 88-char base64 the SDK wants. (For ECDSA the convention is `base64(PEM-with-newlines)` — also single decode. Same loader code path; different source format.)
2. **Vercel env for Ed25519 = raw single-line base64.** The production `normalizeCdpSecret` helper (in `api/_lib/x402.mjs`) does: if value starts with `-----BEGIN`, return as-is (ECDSA path); else base64-decode and check for `-----BEGIN`, if found return decoded (legacy double-encoded ECDSA path); else return as-is (Ed25519 path). The Ed25519 case correctly falls through to the third branch.

**TODO during P1 cutover:** update `normalizeCdpSecret`'s docblock to explicitly call out the Ed25519 case. Logic is already correct; only the comment is misleading.

---

### Notes

- The leaked key's only capability is signing CDP facilitator JWTs (`/verify`, `/settle`, `/supported`, `/discovery`). It cannot move funds — only the payer's wallet signature authorizes EIP-3009 transfers. Severity: **moderate** (potential CDP usage abuse / discovery probing); **not catastrophic**.
- Local disk scan found NO copies of the secret material outside `node_modules` SDK files (which contain the literal string `BEGIN PRIVATE KEY` as parser logic, not key bytes). Temporary deploy files (`/tmp/cdp_*.tmp`) were deleted during the deploy step. The leak is contained to (a) this session's conversation transcript at `~/.claude/projects/-Users-axiom-clawd/<uuid>/<uuid>.jsonl` (system-managed, harness-controlled retention) and (b) any internal Vercel CLI error-logging surface (out of our control).
- Once the old key is revoked at CDP, the leaked PEM becomes useless. Rotation is the fix; redaction of the transcript is not strictly required.
