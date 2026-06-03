#!/usr/bin/env node
/**
 * scripts/self-pay-first-settle.mjs
 *
 * One-shot script to land the first paid x402 settle through CDP against
 * agentic.clawbots.org. Unblocks Bazaar / agentic.market / 402index indexing
 * for all 5 tools simultaneously.
 *
 * Requirements:
 *   1. X402_PRIVATE_KEY env var — 0x + 64 hex chars of a funded wallet.
 *      Hydrate from whatever secret store you use. Examples:
 *        export X402_PRIVATE_KEY=0x<64-hex-chars-of-funded-wallet>
 *        export X402_PRIVATE_KEY=$(cat ~/.x402-key)
 *        export X402_PRIVATE_KEY=$(op item get x402-wallet --fields private_key)
 *        export X402_PRIVATE_KEY=$(security find-generic-password \
 *                                   -a "$USER" -s 'x402-private-key' -w)
 *   2. The wallet must hold ≥0.06 USDC on Base + a small amount of ETH for
 *      gas (~0.0005 ETH covers many txs).
 *
 * What this script does (in order):
 *   1. Builds a viem WalletClient on Base from X402_PRIVATE_KEY.
 *   2. Wraps globalThis.fetch with x402-fetch's payment handler.
 *   3. POSTs example input to the chosen tool endpoint.
 *   4. x402-fetch automatically signs the EIP-3009 transferWithAuthorization
 *      against the 402 envelope and resends with X-PAYMENT.
 *   5. On 200 OK, decodes X-PAYMENT-RESPONSE to extract the settle tx hash.
 *   6. Appends the settlement to public/.well-known/agentic/settlements.json
 *      (append-only, capped to last 100 entries).
 *   7. Prints the Basescan URL for verification.
 *
 * Security:
 *   - Private key is read from env and never written to disk or stdout.
 *   - The wallet address is logged (public, on-chain anyway).
 *   - On any error the script exits non-zero with a clear cause message.
 */

import { createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { wrapFetchWithPayment, decodeXPaymentResponse } from "x402-fetch";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Agent, setGlobalDispatcher } from "undici";

// Some tools emit PAYMENT-REQUIRED headers up to ~24 KiB. Node fetch's
// default 16 KiB ceiling otherwise rejects them with "fetch failed".
setGlobalDispatcher(new Agent({ maxHeaderSize: 128 * 1024 }));

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");

const PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL || "https://agentic.clawbots.org";
const TARGET_SLUG = process.env.TARGET_SLUG || "base-builder-grant-finder";
const LEDGER_PATH = path.join(PROJECT_ROOT, "public/.well-known/agentic/settlements.json");
const LEDGER_CAP = 100;

const TOOL_INPUTS = {
  "base-builder-grant-finder": { category: "ai-agent", stage: "prototype", has_live_base_contract: true, max_results: 5 },
  "agent-revenue-optimizer":   { endpoint_url: "https://x402.org" },
  "agent-token-strategy":      { agent_name: "AxiomTest", symbol: "AXT", pattern: "minimal-erc20" },
  "multi-agent-workflow-designer": { goal: "Audit my x402 endpoint and design a token", budget_usd: 0.5, output_format: "shell-curl" },
};

function fail(msg, code = 1) {
  process.stderr.write(`\n✗ ${msg}\n`);
  process.exit(code);
}

async function main() {
  const pk = process.env.X402_PRIVATE_KEY;
  if (!pk) {
    fail("X402_PRIVATE_KEY not set. Set it from your wallet — see this script's header for the Keychain pattern.");
  }
  if (!/^0x[0-9a-fA-F]{64}$/.test(pk)) {
    fail("X402_PRIVATE_KEY must be 0x + 64 hex characters.");
  }

  const input = TOOL_INPUTS[TARGET_SLUG];
  if (!input) {
    fail(`Unknown TARGET_SLUG="${TARGET_SLUG}". Supported: ${Object.keys(TOOL_INPUTS).join(", ")}`);
  }

  const account = privateKeyToAccount(pk);
  const wallet = createWalletClient({ account, chain: base, transport: http() });
  const endpoint = `${PUBLIC_BASE_URL}/api/agentic/tools/${TARGET_SLUG}`;

  process.stdout.write(`==> self-pay first settle\n`);
  process.stdout.write(`    payer  : ${account.address}\n`);
  process.stdout.write(`    target : ${endpoint}\n`);
  process.stdout.write(`    input  : ${JSON.stringify(input)}\n`);

  // Wrap fetch. maxValue defaults to $0.10 (100_000 atomic USDC) — enough for
  // every tool in our catalog except agent-token-strategy ($0.15).
  const maxValue = BigInt(200_000); // $0.20 ceiling covers all 4 paid tools
  const fetchPay = wrapFetchWithPayment(globalThis.fetch, wallet, maxValue);

  let response;
  try {
    response = await fetchPay(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch (err) {
    fail(`fetch failed: ${err.message}`);
  }

  process.stdout.write(`    status : ${response.status}\n`);

  if (response.status !== 200) {
    let body = null;
    try { body = await response.text(); } catch { /* ignore */ }
    fail(`expected 200, got ${response.status}${body ? `: ${body.slice(0, 400)}` : ""}`);
  }

  const payResp = response.headers.get("x-payment-response");
  if (!payResp) {
    fail("response missing X-PAYMENT-RESPONSE header — settle did not occur");
  }

  let decoded;
  try {
    decoded = decodeXPaymentResponse(payResp);
  } catch (err) {
    fail(`could not decode X-PAYMENT-RESPONSE: ${err.message}`);
  }

  const txHash = decoded?.transaction || null;
  const payer = decoded?.payer || account.address;
  const network = decoded?.network || "base";

  process.stdout.write(`    settle : ${decoded.success ? "✓ success" : "✗ failed"}\n`);
  process.stdout.write(`    tx     : ${txHash || "(not returned)"}\n`);
  process.stdout.write(`    payer  : ${payer}\n`);
  process.stdout.write(`    network: ${network}\n`);
  if (txHash) {
    process.stdout.write(`    basescan: https://basescan.org/tx/${txHash}\n`);
  }

  // Append-only ledger.
  let ledger = [];
  if (existsSync(LEDGER_PATH)) {
    try {
      ledger = JSON.parse(readFileSync(LEDGER_PATH, "utf8"));
      if (!Array.isArray(ledger)) ledger = [];
    } catch { ledger = []; }
  }
  ledger.push({
    slug: TARGET_SLUG,
    tx: txHash,
    payer,
    network,
    success: !!decoded.success,
    ts: new Date().toISOString(),
  });
  if (ledger.length > LEDGER_CAP) ledger = ledger.slice(-LEDGER_CAP);

  if (!existsSync(path.dirname(LEDGER_PATH))) mkdirSync(path.dirname(LEDGER_PATH), { recursive: true });
  writeFileSync(LEDGER_PATH, JSON.stringify(ledger, null, 2) + "\n");
  process.stdout.write(`    ledger : ${LEDGER_PATH} (${ledger.length} entries)\n`);

  // Tool response body — small preview.
  const body = await response.json();
  process.stdout.write(`\n==> tool response (200 OK):\n`);
  process.stdout.write(JSON.stringify(body, null, 2).slice(0, 1200) + "\n");

  process.stdout.write(`\n✓ first paid settle complete. CDP Bazaar should index agentic.clawbots.org within ~6h.\n`);
  process.stdout.write(`  Verify: curl -s 'https://api.cdp.coinbase.com/platform/v2/x402/discovery/merchant?payTo=0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5' | jq '.pagination.total'\n`);
}

main().catch(err => fail(`unexpected error: ${err.message}\n${err.stack}`));
