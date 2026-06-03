#!/usr/bin/env node
/**
 * scripts/migrate-agent-uri-to-ipfs.mjs
 *
 * One-shot: kill the WA070 hash-refresh cycle by migrating ERC-8004 agent
 * #1183's agentURI from HTTPS to IPFS. IPFS URIs are content-addressed
 * (the CID IS the hash), so 8004scan never needs to verify agentHash —
 * WA040 (URI not content-addressed) and WA070 (hash mismatch) both clear
 * by construction. Per 8004scan §URI Format Standards: IPFS is the
 * recommended balance of immutability + cost.
 *
 * Pipeline:
 *   1. Fetch the live JSON from www.clawbots.org (canonical source-of-truth
 *      that the website regenerator currently writes)
 *   2. Pin that JSON to Pinata (returns a CIDv1 like bafkrei...)
 *   3. Call setAgentURI(1183, "ipfs://<CID>") on the Base IdentityRegistry
 *   4. Verify the onchain read returns the new URI
 *   5. (Optional) Clear stale agentHash via setMetadata(1183, "agentHash", 0x)
 *
 * After this, the website JSON regenerating no longer affects onchain
 * identity. To publish a NEW version: re-pin to Pinata, get new CID,
 * setAgentURI again. (~$0.005 per content update — still 1 tx but ONLY
 * when content actually changes, not every regen.)
 *
 * Env:
 *   NET_PRIVATE_KEY  treasury / agent operator key
 *   PINATA_JWT       Pinata scoped API JWT (from Keychain via with-secrets.sh)
 *   AGENT_URL        optional override for source URL
 */

import { createWalletClient, createPublicClient, http, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";

const REGISTRY = "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432";
const AGENT_ID = 1183n;
const AGENT_URL = process.env.AGENT_URL || "https://www.clawbots.org/.well-known/agent-registration.json";
const RPC = "https://mainnet.base.org";

const ABI = parseAbi([
  "function setAgentURI(uint256 agentId, string newURI)",
  "function tokenURI(uint256 agentId) view returns (string)",
  "function isAuthorizedOrOwner(address, uint256) view returns (bool)",
  "function setMetadata(uint256 agentId, string metadataKey, bytes metadataValue)",
]);

const log = (event, data = {}) =>
  process.stdout.write(JSON.stringify({ ts: new Date().toISOString(), event, ...data }) + "\n");

function die(msg) { process.stderr.write(`\n✗ ${msg}\n`); process.exit(1); }

const pk = process.env.NET_PRIVATE_KEY;
const jwt = process.env.PINATA_JWT;
if (!pk || !/^0x[0-9a-fA-F]{64}$/.test(pk)) die("NET_PRIVATE_KEY required (0x + 64 hex)");
if (!jwt || !jwt.startsWith("ey")) die("PINATA_JWT required (Bearer JWT from Pinata)");

const account = privateKeyToAccount(pk);
const wallet = createWalletClient({ account, chain: base, transport: http(RPC) });
const reader = createPublicClient({ chain: base, transport: http(RPC) });

log("init", { signer: account.address, agentId: AGENT_ID.toString(), sourceUrl: AGENT_URL });

// 1. Fetch the live JSON
log("fetch_source");
const srcResp = await fetch(AGENT_URL, { headers: { "cache-control": "no-cache" } });
if (!srcResp.ok) die(`source fetch failed: ${srcResp.status}`);
const json = await srcResp.json();
log("source_loaded", { bytes: JSON.stringify(json).length, keys: Object.keys(json).length });

// 2. Pin to Pinata via pinJSONToIPFS
log("pin_to_pinata");
const pinResp = await fetch("https://api.pinata.cloud/pinning/pinJSONToIPFS", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${jwt}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    pinataContent: json,
    pinataMetadata: {
      name: `axiom-erc8004-agent-1183-${Math.floor(Date.now() / 1000)}`,
      keyvalues: {
        type: "erc-8004-registration",
        agentId: "1183",
        chain: "base",
        registry: REGISTRY,
        host: "axiom-agentic-tools",
      },
    },
    pinataOptions: { cidVersion: 1 },
  }),
});
if (!pinResp.ok) {
  const err = await pinResp.text().catch(() => "");
  die(`pinata pin failed: ${pinResp.status} ${err.slice(0, 300)}`);
}
const pinJson = await pinResp.json();
const cid = pinJson.IpfsHash;
const ipfsUri = `ipfs://${cid}`;
log("pinned", { cid, ipfsUri, pinSize: pinJson.PinSize, gatewayHttps: `https://gateway.pinata.cloud/ipfs/${cid}` });

// 3. Authorization check
const auth = await reader.readContract({ address: REGISTRY, abi: ABI, functionName: "isAuthorizedOrOwner", args: [account.address, AGENT_ID] });
if (!auth) die(`signer ${account.address} not authorized for agent ${AGENT_ID}`);
log("auth_ok");

// 4. Idempotency
const current = await reader.readContract({ address: REGISTRY, abi: ABI, functionName: "tokenURI", args: [AGENT_ID] });
log("current_uri", { uri: current });
if (current === ipfsUri) { log("already_set"); process.exit(0); }

// 5. setAgentURI
log("set_agent_uri", { newUri: ipfsUri });
const txHash = await wallet.writeContract({
  address: REGISTRY,
  abi: ABI,
  functionName: "setAgentURI",
  args: [AGENT_ID, ipfsUri],
});
log("set_agent_uri_tx", { hash: txHash, basescan: `https://basescan.org/tx/${txHash}` });
const rcpt = await reader.waitForTransactionReceipt({ hash: txHash });
if (rcpt.status !== "success") die(`setAgentURI reverted at block ${rcpt.blockNumber}`);
log("set_agent_uri_confirmed", { block: rcpt.blockNumber.toString(), gas: rcpt.gasUsed.toString() });

// 6. Verify
const after = await reader.readContract({ address: REGISTRY, abi: ABI, functionName: "tokenURI", args: [AGENT_ID] });
if (after !== ipfsUri) die(`post-write mismatch: got ${after}`);
log("verified", { tokenURI: after });

// 7. Clear stale agentHash (the IPFS URI is content-addressed; agentHash is moot)
log("clear_stale_agentHash");
const clearTx = await wallet.writeContract({
  address: REGISTRY,
  abi: ABI,
  functionName: "setMetadata",
  args: [AGENT_ID, "agentHash", "0x"],
});
log("clear_agentHash_tx", { hash: clearTx });
const clearRcpt = await reader.waitForTransactionReceipt({ hash: clearTx });
if (clearRcpt.status !== "success") {
  log("clear_agentHash_revert", { block: clearRcpt.blockNumber.toString() });
} else {
  log("clear_agentHash_confirmed", { block: clearRcpt.blockNumber.toString() });
}

log("done", {
  agentURI: ipfsUri,
  ipfsGateway: `https://gateway.pinata.cloud/ipfs/${cid}`,
  ipfsIo: `https://ipfs.io/ipfs/${cid}`,
  next: "Visit https://8004scan.io/agents/base/1183 → click reindex; WA040 + WA070 should disappear.",
});
