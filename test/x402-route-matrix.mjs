#!/usr/bin/env node
/**
 * Focused x402 conformance check for the advertised route matrix.
 *
 * The Foundation separates scheme and network support. Every paid tool must
 * advertise a pair emitted by this module, and production must not silently
 * select the public x402.org facilitator.
 */

import {
  DEFAULT_FACILITATOR_URL,
  buildPaymentRequirements,
  isSupportedPaymentPair,
  normalizeNetwork,
  validateFacilitatorConfig,
  validatePaymentConfig,
  validatePaymentPolicy,
  validatePaymentRequirements,
  verifyPayment,
  settlePayment,
  buildPaymentCapabilitySummary,
  isSupportedFacilitatorMode,
} from "../api/_lib/x402.mjs";
import { list as registryList } from "../api/_lib/registry.mjs";

const failures = [];
function assert(condition, message) {
  if (!condition) failures.push(message);
}

const specs = await registryList();
for (const spec of specs) {
  if (spec.priceUsd === 0) continue;
  const advertisedScheme = spec.x402?.scheme || "exact";
  const advertisedNetwork = normalizeNetwork(spec.x402?.network || "eip155:8453");
  const advertisedFacilitatorMode = spec.x402?.facilitatorMode;
  assert(
    isSupportedPaymentPair(advertisedScheme, advertisedNetwork),
    `${spec.slug}: unsupported advertised pair ${advertisedScheme}|${advertisedNetwork}`,
  );
  assert(
    isSupportedFacilitatorMode(advertisedFacilitatorMode),
    `${spec.slug}: paid route must declare facilitatorMode cdp or self-hosted`,
  );
  assert(
    advertisedFacilitatorMode === "cdp",
    `${spec.slug}: unsupported facilitator mode ${advertisedFacilitatorMode}`,
  );

  const emitted = buildPaymentRequirements({}, { priceUsd: String(spec.priceUsd) });
  assert(emitted.scheme === advertisedScheme, `${spec.slug}: emitted scheme ${emitted.scheme} != advertised ${advertisedScheme}`);
  assert(emitted.network === advertisedNetwork, `${spec.slug}: emitted network ${emitted.network} != advertised ${advertisedNetwork}`);
  assert(isSupportedPaymentPair(emitted.scheme, emitted.network), `${spec.slug}: emitted pair is not explicitly supported`);
}

const defaultProduction = validateFacilitatorConfig({ facilitatorUrl: DEFAULT_FACILITATOR_URL, nodeEnv: "production" });
assert(defaultProduction.ok, `default production facilitator rejected: ${defaultProduction.reason}`);
const publicProduction = validateFacilitatorConfig({ facilitatorUrl: "https://x402.org/facilitator", nodeEnv: "production" });
assert(!publicProduction.ok && publicProduction.reason === "production_public_facilitator", "public facilitator must fail closed in production");
const validPolicy = validatePaymentPolicy({
  scheme: "exact",
  network: "base",
  facilitatorUrl: DEFAULT_FACILITATOR_URL,
  nodeEnv: "production",
});
assert(validPolicy.ok && validPolicy.network === "eip155:8453", "supported pair plus safe facilitator must pass the shared payment policy gate");
const unsafePolicy = validatePaymentPolicy({
  scheme: "exact",
  network: "eip155:8453",
  facilitatorUrl: "https://x402.org/facilitator",
  nodeEnv: "production",
});
assert(!unsafePolicy.ok && unsafePolicy.reason === "production_public_facilitator", "unsafe production facilitator must fail the shared payment policy gate");
const unsupportedPolicy = validatePaymentPolicy({
  scheme: "upto",
  network: "eip155:8453",
  facilitatorUrl: DEFAULT_FACILITATOR_URL,
  nodeEnv: "production",
});
assert(!unsupportedPolicy.ok && unsupportedPolicy.reason === "unsupported_payment_pair", "unsupported scheme/network pair must fail the shared payment policy gate");
const validPayment = validatePaymentConfig({ payTo: "0xef2cc7d15d3421629f93ffa39727f14179f31c75", network: "base" });
assert(validPayment.ok && validPayment.network === "eip155:8453", "Base alias must normalize to the supported v2 network");
const invalidRecipient = validatePaymentConfig({ payTo: "0xdeadbeef", network: "eip155:8453" });
assert(!invalidRecipient.ok && invalidRecipient.reason === "invalid_payTo", "malformed payTo must fail closed");
const zeroRecipient = validatePaymentConfig({ payTo: "0x0000000000000000000000000000000000000000", network: "eip155:8453" });
assert(!zeroRecipient.ok && zeroRecipient.reason === "zero_payTo", "zero payTo must fail closed");
const invalidPair = validatePaymentConfig({ scheme: "upto", network: "eip155:8453", payTo: "0xef2cc7d15d3421629f93ffa39727f14179f31c75" });
assert(!invalidPair.ok && invalidPair.reason === "unsupported_payment_pair", "unsupported scheme/network pairs must fail closed");
const validRequirements = validatePaymentRequirements({
  scheme: "exact",
  network: "eip155:8453",
  amount: "10000",
  asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  payTo: "0xef2cc7d15d3421629f93ffa39727f14179f31c75",
});
assert(validRequirements.ok, "explicit amount, recipient, asset, and supported pair must pass");
const missingAmount = validatePaymentRequirements({
  scheme: "exact",
  network: "eip155:8453",
  asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  payTo: "0xef2cc7d15d3421629f93ffa39727f14179f31c75",
});
assert(!missingAmount.ok && missingAmount.reason === "invalid_amount", "missing amount must fail closed");
const wrongAsset = validatePaymentRequirements({
  scheme: "exact",
  network: "eip155:8453",
  amount: "10000",
  asset: "0x0000000000000000000000000000000000000001",
  payTo: "0xef2cc7d15d3421629f93ffa39727f14179f31c75",
});
assert(!wrongAsset.ok && wrongAsset.reason === "unsupported_asset", "unexpected asset must fail closed");
const invalidRequirements = { ...validRequirements, amount: undefined };
const verifyRejected = await verifyPayment(invalidRequirements, "not-base64");
assert(!verifyRejected.isValid && verifyRejected.reason === "invalid_amount", "verify must reject invalid requirements before facilitator work");
const settleRejected = await settlePayment(invalidRequirements, "not-base64");
assert(!settleRejected.success && settleRejected.reason === "invalid_amount", "settle must reject invalid requirements before facilitator work");

const capabilitySummary = buildPaymentCapabilitySummary({
  facilitatorUrl: DEFAULT_FACILITATOR_URL,
  nodeEnv: "production",
});
assert(capabilitySummary.supportedPairs.includes("exact|eip155:8453"), "capability summary must expose the supported payment pair");
assert(capabilitySummary.facilitator.mode === "cdp", "capability summary must identify the CDP facilitator mode");
assert(capabilitySummary.productionSafe === true, "capability summary must report a safe production configuration");

if (failures.length) {
  process.stderr.write(`x402 route matrix failed (${failures.length}):\n${failures.map(f => `- ${f}`).join("\n")}\n`);
  process.exit(1);
}

process.stdout.write(`x402 route matrix passed: ${specs.filter(s => s.priceUsd !== 0).length} paid routes; exact|eip155:8453 explicitly supported; production facilitator gate passed\n`);
