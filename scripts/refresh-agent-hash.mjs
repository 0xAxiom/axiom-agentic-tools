#!/usr/bin/env node
/**
 * scripts/refresh-agent-hash.mjs
 *
 * **DEPRECATED 2026-05-31.** agentURI(1183) migrated to ipfs://… via
 * scripts/migrate-agent-uri-to-ipfs.mjs. IPFS URIs are content-addressed
 * (the CID *is* the integrity guarantee); the onchain `agentHash`
 * metadata key was cleared in tx 0x65bc9a02… and is no longer compared
 * by 8004scan (per their spec §"agentHash verification only applies to
 * HTTP/HTTPS URIs"). USE scripts/republish-agent-uri.mjs INSTEAD: it
 * re-pins the JSON to Pinata and calls setAgentURI(1183, "ipfs://<CID>")
 * only when content has actually changed (idempotent — costs $0 if CID
 * unchanged, ~$0.005 if it changed).
 *
 * Kept on disk for audit history of the keccak-canonical-hash discovery.
 * Do not run; will set a stale hash that no consumer reads.
 *
 * ORIGINAL DOCSTRING (FOR HISTORY) ───────────────────────────────────────
 * One-shot: clear 8004scan's WA040 warning by writing a keccak256 hash of
 * the *canonicalized* `agentURI(1183)` JSON to the on-chain metadata slot
 * via `setMetadata(1183, "agentHash", keccak256(canonicalJSON))`.
 *
 * Per 8004scan best-practices §"agentHash (8004scan Extension)":
 *   keccak256(canonicalJSON) where keys are sorted alphabetically (recursively).
 * Hashing raw served bytes instead triggers WA070 ("metadata content does not
 * match on-chain agentHash") because the indexer canonicalizes before hashing.
 *
 * Pre-conditions checked before sending:
 *   1. isAuthorizedOrOwner(signer, 1183) == true
 *   2. existing metadata != new hash (idempotent — skips if already current)
 *   3. signer ETH balance ≥ tx cost
 *
 * Re-run after every agent-registration.json regeneration to keep the
 * on-chain hash in sync with the served bytes. The website regenerator
 * runs on every prebuild; this script should run after every website
 * production deploy.
 *
 * Env:
 *   NET_PRIVATE_KEY   treasury / agent operator key (0x + 64 hex)
 *   AGENT_URI         optional override (default = the canonical URL)
 *   BASE_RPC_URL      optional (default = https://mainnet.base.org)
 *
 * Spec / rationale: docs/8004SCAN_CONTENT_ADDRESSING_DECISION.md §F
 * Contract: 0x8004A169FB4a3325136EB29fA0ceB6D2e539a432 on Base
 *   (ERC1967Proxy → IdentityRegistryUpgradeable impl 0x7274…9c02)
 */

import { createWalletClient, createPublicClient, http, keccak256, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";

const REGISTRY = "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432";
const AGENT_ID = 1183n;
const METADATA_KEY = "agentHash";
const AGENT_URI = process.env.AGENT_URI || "https://www.clawbots.org/.well-known/agent-registration.json";
const RPC = process.env.BASE_RPC_URL || "https://mainnet.base.org";

// parseAbi reads named-arg human signatures correctly; the JSON-ABI form for
// `bytes` outputs decoded to empty in viem 2.51 — switching to parseAbi fixes
// the read path.
const ABI = parseAbi([
  "function setMetadata(uint256 agentId, string metadataKey, bytes metadataValue)",
  "function getMetadata(uint256 agentId, string metadataKey) view returns (bytes)",
  "function isAuthorizedOrOwner(address, uint256) view returns (bool)",
]);

function die(msg, code = 1) { process.stderr.write(`\n✗ ${msg}\n`); process.exit(code); }

async function main() {
  const pk = process.env.NET_PRIVATE_KEY;
  if (!pk || !/^0x[0-9a-fA-F]{64}$/.test(pk)) die("NET_PRIVATE_KEY (0x + 64 hex) required");

  const account = privateKeyToAccount(pk);
  const wallet = createWalletClient({ account, chain: base, transport: http(RPC) });
  const reader = createPublicClient({ chain: base, transport: http(RPC) });

  process.stdout.write(`==> refresh-agent-hash\n`);
  process.stdout.write(`    signer    : ${account.address}\n`);
  process.stdout.write(`    registry  : ${REGISTRY}\n`);
  process.stdout.write(`    agentId   : ${AGENT_ID}\n`);
  process.stdout.write(`    URI       : ${AGENT_URI}\n`);
  process.stdout.write(`    key       : ${METADATA_KEY}\n\n`);

  // 1. Fetch + canonicalize per 8004scan spec
  //    (https://best-practices.8004scan.io/docs/implementation/error-codes.html#WA070):
  //
  //       canonical = json.dumps(metadata, sort_keys=True, separators=(',', ':'))
  //       hash      = keccak256(canonical.encode('utf-8'))
  //
  //    Two non-obvious requirements:
  //      a. `sort_keys=True` sorts keys RECURSIVELY at every depth.
  //      b. Python's `json.dumps` defaults to `ensure_ascii=True`, escaping
  //         all non-ASCII chars as `\uXXXX`. JS's `JSON.stringify` emits raw
  //         UTF-8. Without the ASCII-escape post-pass, any non-ASCII byte in
  //         the payload (em-dash in $comment, etc.) makes our hash diverge
  //         from 8004scan's by exactly the byte delta of the escape vs the
  //         UTF-8 bytes (em-dash: 6 ASCII bytes vs 3 UTF-8 bytes = 3-byte
  //         delta). That triggers WA070.
  process.stdout.write(`==> fetch + canonicalize URI\n`);
  const resp = await fetch(AGENT_URI, { headers: { "user-agent": "axiom-agent-hash-refresher/1", "cache-control": "no-cache" } });
  if (!resp.ok) die(`URI fetch failed: ${resp.status}`);
  const parsed = await resp.json();
  const canonicalize = (v) => {
    if (v === null || typeof v !== "object") return v;
    if (Array.isArray(v)) return v.map(canonicalize);
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = canonicalize(v[k]);
    return out;
  };
  const utf8Canonical = JSON.stringify(canonicalize(parsed));
  // Escape every non-ASCII codepoint as \uXXXX to mirror Python json.dumps
  // default ensure_ascii=True. Handles BMP only; if we ever publish text in
  // the supplementary planes (CJK extension B etc.) this would need to emit
  // surrogate-pair escapes — none of our content uses that range today.
  const asciiCanonical = utf8Canonical.replace(/[-￿]/g, (c) =>
    "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")
  );
  const buf = new TextEncoder().encode(asciiCanonical);
  const hash = keccak256(buf);
  process.stdout.write(`    raw URL bytes        : ${(await (await fetch(AGENT_URI, { cache: "no-cache" })).text()).length}\n`);
  process.stdout.write(`    utf8 canonical bytes : ${new TextEncoder().encode(utf8Canonical).length}\n`);
  process.stdout.write(`    ascii canonical bytes: ${buf.length}\n`);
  process.stdout.write(`    keccak256            : ${hash}\n\n`);

  // 2. Authorization
  process.stdout.write(`==> pre-checks\n`);
  const authorized = await reader.readContract({ address: REGISTRY, abi: ABI, functionName: "isAuthorizedOrOwner", args: [account.address, AGENT_ID] });
  if (!authorized) die(`${account.address} not authorized for agent ${AGENT_ID}`);
  process.stdout.write(`    auth      : ✓\n`);

  // 3. Idempotency
  const current = await reader.readContract({ address: REGISTRY, abi: ABI, functionName: "getMetadata", args: [AGENT_ID, METADATA_KEY] });
  process.stdout.write(`    current   : ${current || "(unset)"}\n`);
  if (current && current.toLowerCase() === hash.toLowerCase()) {
    process.stdout.write(`    ✓ already matches — no tx needed.\n`);
    process.exit(0);
  }

  // 4. Balance
  const bal = await reader.getBalance({ address: account.address });
  process.stdout.write(`    balance   : ${Number(bal) / 1e18} ETH\n`);
  if (bal < 100_000_000_000_000n) die("balance < 0.0001 ETH — fund signer first");

  // 5. Send
  process.stdout.write(`\n==> setMetadata(${AGENT_ID}, "${METADATA_KEY}", ${hash})\n`);
  const txHash = await wallet.writeContract({
    address: REGISTRY,
    abi: ABI,
    functionName: "setMetadata",
    args: [AGENT_ID, METADATA_KEY, hash], // viem accepts hex string for bytes
  });
  process.stdout.write(`    tx        : ${txHash}\n`);
  process.stdout.write(`    basescan  : https://basescan.org/tx/${txHash}\n`);
  const rcpt = await reader.waitForTransactionReceipt({ hash: txHash });
  if (rcpt.status !== "success") die(`reverted at block ${rcpt.blockNumber}`);
  process.stdout.write(`    confirmed : block ${rcpt.blockNumber} gas=${rcpt.gasUsed}\n\n`);

  // 6. Verify roundtrip — retry the read since mainnet.base.org load-balances
  // and post-tx reads can briefly serve stale values from a replica that
  // hasn't ingested the new block yet.
  let after = null;
  for (let i = 0; i < 6; i++) {
    after = await reader.readContract({ address: REGISTRY, abi: ABI, functionName: "getMetadata", args: [AGENT_ID, METADATA_KEY] });
    if (after?.toLowerCase() === hash.toLowerCase()) break;
    await new Promise(r => setTimeout(r, 2000));
  }
  if (after?.toLowerCase() !== hash.toLowerCase()) {
    process.stderr.write(`\n⚠ post-write read still stale after retries: got ${after}, want ${hash}\n`);
    process.stderr.write(`  This is usually an RPC load-balancer cache. Verify directly:\n`);
    process.stderr.write(`  cast call ${REGISTRY} 'getMetadata(uint256,string)(bytes)' ${AGENT_ID} '${METADATA_KEY}' --rpc-url https://mainnet.base.org\n`);
    process.exit(1);
  }
  process.stdout.write(`✓ agentHash now ${after}\n`);
}

main().catch(err => die(`unexpected: ${err.message}\n${err.stack || ""}`));
