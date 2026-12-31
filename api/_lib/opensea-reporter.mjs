/**
 * OpenSea usage reporter adapter.
 *
 * Reporting must be grounded in evidence supplied by the caller or the
 * verified payment path. This module deliberately does not load a private key,
 * create a wallet client, or sign on behalf of a caller.
 */

/**
 * Build the only evidence shapes this adapter accepts.
 *
 * Predicate calls require the verified zero-value EIP-3009 authorization and
 * caller address. Paid calls require the settled transaction hash. Missing
 * evidence is a hard skip rather than an inferred or server-signed report.
 */
export function buildUsageEvidence({
  paid,
  callerAddress,
  authorization,
  settlementTxHash,
} = {}) {
  if (paid) {
    return settlementTxHash
      ? { kind: "settlement", settlementTxHash }
      : null;
  }

  return callerAddress && authorization
    ? { kind: "predicate", callerAddress, authorization }
    : null;
}

/**
 * Report a tool invocation through an injected caller-evidence reporter.
 *
 * The runtime supplies `reporter`; keeping that dependency outside this module
 * prevents this adapter from acquiring signing or custody authority.
 */
export async function reportInvocation({
  slug,
  caller,
  authorization,
  paid,
  settlementTxHash,
  latencyMs,
  reporter,
} = {}) {
  const evidence = buildUsageEvidence({
    paid,
    callerAddress: caller,
    authorization,
    settlementTxHash,
  });

  if (!evidence || typeof reporter !== "function") {
    return { reported: false, reason: "missing-caller-evidence" };
  }

  try {
    await reporter({
      slug,
      callerAddress: caller || undefined,
      evidence,
      latencyMs: latencyMs || 0,
      timestamp: Date.now(),
    });
    return { reported: true };
  } catch (error) {
    console.error("[opensea-reporter] report failed:", error?.message || error);
    return { reported: false, reason: "reporter-failed" };
  }
}
