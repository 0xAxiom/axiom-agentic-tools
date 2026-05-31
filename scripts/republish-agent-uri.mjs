#!/usr/bin/env node
/**
 * scripts/republish-agent-uri.mjs
 *
 * Idempotent re-publish: fetch the current source JSON, pin to Pinata,
 * compare the new CID against the onchain agentURI. If unchanged, skip.
 * If changed (substantive content delta), setAgentURI to the new ipfs:// URI.
 *
 * Run this AFTER any website deploy that meaningfully changes the
 * agent-registration.json. Pinata charges nothing to re-pin the same content
 * (CID is deterministic from bytes) and the setAgentURI tx is skipped when
 * the URI doesn't actually change. So running this on every deploy is safe
 * and costs ~$0 most of the time.
 *
 * Replaces the now-deprecated scripts/refresh-agent-hash.mjs: with an IPFS
 * URI, there's no agentHash to refresh — the CID IS the integrity guarantee.
 *
 * Env:
 *   NET_PRIVATE_KEY  treasury / agent operator key
 *   PINATA_JWT       Pinata scoped API JWT (loaded via with-secrets.sh)
 *   AGENT_URL        optional override; default = canonical clawbots URL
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
]);

const log = (event, data = {}) =>
  process.stdout.write(JSON.stringify({ ts: new Date().toISOString(), event, ...data }) + "\n");

function die(msg) { process.stderr.write(`\n✗ ${msg}\n`); process.exit(1); }

const pk = process.env.NET_PRIVATE_KEY;
const jwt = process.env.PINATA_JWT;
if (!pk || !/^0x[0-9a-fA-F]{64}$/.test(pk)) die("NET_PRIVATE_KEY required");
if (!jwt || !jwt.startsWith("ey")) die("PINATA_JWT required");

const account = privateKeyToAccount(pk);
const wallet = createWalletClient({ account, chain: base, transport: http(RPC) });
const reader = createPublicClient({ chain: base, transport: http(RPC) });

log("init", { signer: account.address, sourceUrl: AGENT_URL });

const srcResp = await fetch(AGENT_URL, { headers: { "cache-control": "no-cache" } });
if (!srcResp.ok) die(`source fetch failed: ${srcResp.status}`);
const json = await srcResp.json();

const pinResp = await fetch("https://api.pinata.cloud/pinning/pinJSONToIPFS", {
  method: "POST",
  headers: { Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
  body: JSON.stringify({
    pinataContent: json,
    pinataMetadata: {
      name: `axiom-erc8004-agent-1183-${Math.floor(Date.now() / 1000)}`,
      keyvalues: { type: "erc-8004-registration", agentId: "1183", chain: "base" },
    },
    pinataOptions: { cidVersion: 1 },
  }),
});
if (!pinResp.ok) die(`pinata pin failed: ${pinResp.status} ${(await pinResp.text()).slice(0,200)}`);
const { IpfsHash: cid } = await pinResp.json();
const newUri = `ipfs://${cid}`;
log("pinned", { cid });

const current = await reader.readContract({ address: REGISTRY, abi: ABI, functionName: "tokenURI", args: [AGENT_ID] });
log("current_uri", { uri: current });

if (current === newUri) {
  log("idempotent_skip", { reason: "content unchanged — same CID, no onchain update needed" });
  process.exit(0);
}

const auth = await reader.readContract({ address: REGISTRY, abi: ABI, functionName: "isAuthorizedOrOwner", args: [account.address, AGENT_ID] });
if (!auth) die(`signer ${account.address} not authorized for agent ${AGENT_ID}`);

log("set_agent_uri", { newUri });
const txHash = await wallet.writeContract({ address: REGISTRY, abi: ABI, functionName: "setAgentURI", args: [AGENT_ID, newUri] });
log("set_agent_uri_tx", { hash: txHash, basescan: `https://basescan.org/tx/${txHash}` });
const rcpt = await reader.waitForTransactionReceipt({ hash: txHash });
if (rcpt.status !== "success") die(`reverted block=${rcpt.blockNumber}`);
log("done", { agentURI: newUri, gas: rcpt.gasUsed.toString() });
