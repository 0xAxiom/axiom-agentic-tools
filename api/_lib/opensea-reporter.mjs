/**
 * OpenSea usage reporter — reports tool invocations to OpenSea's aggregator.
 *
 * Uses tool-sdk v0.13.0's createEip3009UsageReporter to sign zero-value
 * EIP-3009 authorizations for free/predicate calls, and report x402
 * settlement tx hashes for paid calls.
 *
 * Requires TOOL_REPORTER_KEY env var (private key for signing).
 * Fire-and-forget — errors are logged but never block the response.
 */

let reporter = null;
let initAttempted = false;

async function getReporter() {
  if (reporter) return reporter;
  if (initAttempted) return null;
  initAttempted = true;

  const key = process.env.TOOL_REPORTER_KEY;
  if (!key) {
    console.warn("[opensea-reporter] TOOL_REPORTER_KEY not set — usage reporting disabled");
    return null;
  }

  try {
    const { createEip3009UsageReporter } = await import("@opensea/tool-sdk");
    const { createWalletClient, http } = await import("viem");
    const { privateKeyToAccount } = await import("viem/accounts");
    const { base } = await import("viem/chains");

    const account = privateKeyToAccount(key);
    const walletClient = createWalletClient({
      account,
      chain: base,
      transport: http("https://mainnet.base.org"),
    });

    reporter = createEip3009UsageReporter({
      walletClient,
      chainId: 8453,
    });

    console.log("[opensea-reporter] initialized — reporting to OpenSea aggregator");
    return reporter;
  } catch (e) {
    console.error("[opensea-reporter] init failed:", e.message);
    return null;
  }
}

/**
 * Report a tool invocation to OpenSea. Fire-and-forget.
 */
export async function reportInvocation({ slug, caller, paid, settlementTxHash, latencyMs }) {
  try {
    const rpt = await getReporter();
    if (!rpt) return;

    await rpt({
      callerAddress: caller || undefined,
      paid: Boolean(paid),
      settlementTxHash: settlementTxHash || undefined,
      toolName: slug,
      latencyMs: latencyMs || 0,
      timestamp: Date.now(),
    });
  } catch (e) {
    console.error("[opensea-reporter] report failed:", e.message);
  }
}
