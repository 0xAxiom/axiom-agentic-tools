/**
 * x402-envelope-auditor handler
 *
 * Deterministic parser for x402 PaymentRequired envelopes. It does not pay,
 * sign, fetch, or follow URLs. It only normalizes caller-provided evidence so
 * an agent can decide whether a paid call is structurally safe.
 */

import { createHash } from "node:crypto";
import { AgenticToolError } from "../../api/_lib/errors.mjs";

const BASE_NETWORK_ALIASES = new Set(["base", "eip155:8453", "8453"]);
const BASE_USDC = "0x833589fcD6eDb6E08f4c7C32D4f71b54bdA02913".toLowerCase();
const NEAR_EXPIRY_MS = 60_000;

function parseMaybeJson(value) {
  if (value == null || typeof value !== "string") return value ?? null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try { return JSON.parse(trimmed); } catch {}
  try {
    const decoded = Buffer.from(trimmed, "base64").toString("utf8");
    return JSON.parse(decoded);
  } catch {}
  return trimmed;
}

function headerEntries(headers) {
  if (!headers || typeof headers !== "object" || Array.isArray(headers)) return [];
  return Object.entries(headers).map(([k, v]) => [String(k).toLowerCase(), Array.isArray(v) ? v.join(",") : String(v)]);
}

function stringList(value) {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  if (value == null) return [];
  return [String(value)].filter(Boolean);
}

function pickIntegrityField(raw, parent, ...names) {
  for (const name of names) {
    if (raw && Object.prototype.hasOwnProperty.call(raw, name)) return raw[name];
    if (parent && Object.prototype.hasOwnProperty.call(parent, name)) return parent[name];
  }
  return null;
}

function findResponseIntegrityMetadata(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidates = [
    value.responseIntegrity,
    value.response_integrity,
    value.responseIntegrityMetadata,
    value.response_integrity_metadata,
    value.extensions?.responseIntegrity,
    value.extensions?.["response-integrity"],
    value.extensions?.["http-message-signatures"],
    value.x402?.responseIntegrity,
    value.x402?.responseIntegrityMetadata,
    value.x402?.extensions?.["http-message-signatures"],
  ].filter(Boolean);
  const integrityFields = ["registrationUrl", "signatureSchemes", "signatureInput", "signature", "contentDigest", "web-bot-auth", "agent-browser-auth", "tags"];
  const directFields = integrityFields
    .filter(field => Object.prototype.hasOwnProperty.call(value, field));
  const raw = candidates[0] ?? (directFields.length ? value : null);
  if (!raw || typeof raw !== "object") return null;
  const fields = integrityFields
    .filter(field => Object.prototype.hasOwnProperty.call(raw, field) || Object.prototype.hasOwnProperty.call(value, field));
  const signatureSchemes = raw.signatureSchemes ?? value.signatureSchemes ?? null;
  const tags = raw.tags ?? value.tags ?? null;
  const signatureInput = pickIntegrityField(raw, value, "signatureInput", "signature-input");
  const signature = pickIntegrityField(raw, value, "signature");
  const contentDigest = pickIntegrityField(raw, value, "contentDigest", "content-digest");
  const webBotAuth = pickIntegrityField(raw, value, "web-bot-auth", "webBotAuth");
  const agentBrowserAuth = pickIntegrityField(raw, value, "agent-browser-auth", "agentBrowserAuth");
  const missingProofFields = [];
  if (!signatureInput) missingProofFields.push("signatureInput");
  if (!signature) missingProofFields.push("signature");
  if (!contentDigest) missingProofFields.push("contentDigest");
  return {
    present: true,
    standard: String(raw.standard ?? raw.type ?? raw.name ?? "HTTP Message Signatures"),
    fields,
    registrationUrl: raw.registrationUrl ?? value.registrationUrl ?? null,
    signatureSchemes: stringList(signatureSchemes),
    tags: stringList(tags),
    proof: {
      signatureInput: signatureInput == null ? null : String(signatureInput),
      signature: signature == null ? null : String(signature),
      contentDigest: contentDigest == null ? null : String(contentDigest),
    },
    webBotAuth: webBotAuth == null ? null : String(webBotAuth),
    agentBrowserAuth: agentBrowserAuth == null ? null : String(agentBrowserAuth),
    hasSignatureInput: Boolean(signatureInput),
    hasSignature: Boolean(signature),
    hasContentDigest: Boolean(contentDigest),
    hasWebBotAuth: Boolean(webBotAuth),
    hasAgentBrowserAuth: Boolean(agentBrowserAuth),
    missingProofFields,
    advisory: "preserve and validate advertised response-integrity metadata before trusting a signed payment response",
  };
}

function findResponseIntegrityInRequirements(requirements) {
  if (!Array.isArray(requirements)) return null;
  for (const requirement of requirements) {
    const found = findResponseIntegrityMetadata(requirement);
    if (found) return found;
  }
  return null;
}

function collectCandidates(envelope, headers) {
  const sources = [];
  const parsedEnvelope = parseMaybeJson(envelope);
  const headerObjects = [];
  const integrityCandidates = [findResponseIntegrityMetadata(parsedEnvelope)];

  for (const [name, value] of headerEntries(headers)) {
    if (["payment-required", "x-payment-required", "x-402-payment-required"].includes(name) || name.includes("payment")) {
      const parsed = parseMaybeJson(value);
      headerObjects.push({ name, parsed });
      integrityCandidates.push(findResponseIntegrityMetadata(parsed));
    }
  }

  const candidates = [];
  function add(label, value) {
    if (value == null) return;
    sources.push(label);
    candidates.push({ label, value });
  }

  add("envelope", parsedEnvelope);
  if (parsedEnvelope && typeof parsedEnvelope === "object") {
    add("envelope.accepts", parsedEnvelope.accepts);
    add("envelope.paymentRequirements", parsedEnvelope.paymentRequirements);
    add("envelope.requirements", parsedEnvelope.requirements);
    add("envelope.x402.paymentRequirements", parsedEnvelope.x402?.paymentRequirements);
  }
  for (const h of headerObjects) {
    add(`headers.${h.name}`, h.parsed);
    if (h.parsed && typeof h.parsed === "object") {
      add(`headers.${h.name}.accepts`, h.parsed.accepts);
      add(`headers.${h.name}.paymentRequirements`, h.parsed.paymentRequirements);
    }
  }

  const requirements = firstRequirementArray(candidates);
  integrityCandidates.push(findResponseIntegrityInRequirements(requirements));
  return { candidates, sources: [...new Set(sources)], parsedEnvelope, responseIntegrity: integrityCandidates.find(Boolean) ?? { present: false } };
}

function firstRequirementArray(candidates) {
  for (const c of candidates) {
    if (Array.isArray(c.value)) return c.value;
    if (c.value && typeof c.value === "object" && Array.isArray(c.value.accepts)) return c.value.accepts;
    if (c.value && typeof c.value === "object" && Array.isArray(c.value.paymentRequirements)) return c.value.paymentRequirements;
  }
  return [];
}

function atomicUsdcToDecimal(amount) {
  if (amount == null) return null;
  const s = String(amount);
  if (!/^\d+$/.test(s)) return null;
  try {
    return Number((Number(BigInt(s)) / 1_000_000).toFixed(6));
  } catch {
    return null;
  }
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

function quoteFingerprint(req) {
  const stable = {
    scheme: req.scheme ?? null,
    network: req.network ?? null,
    asset: req.asset ? String(req.asset).toLowerCase() : null,
    payTo: req.payTo ? String(req.payTo).toLowerCase() : null,
    maxAmountRequired: req.maxAmountRequired ?? null,
    resource: req.resource ?? null,
    expiresAt: req.expiresAt ?? null,
  };
  return `sha256:${createHash("sha256").update(canonicalJson(stable)).digest("hex")}`;
}

function parseExpiryMs(value) {
  if (value == null || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) return value > 10_000_000_000 ? value : value * 1000;
  const s = String(value).trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    if (Number.isFinite(n)) return n > 10_000_000_000 ? n : n * 1000;
  }
  const parsed = Date.parse(s);
  return Number.isFinite(parsed) ? parsed : null;
}

function hostnameFromResource(value) {
  if (value == null || value === "") return null;
  try {
    return new URL(String(value)).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function normalizeExpectedNetwork(value) {
  if (value == null || value === "") return null;
  const s = String(value).toLowerCase();
  return BASE_NETWORK_ALIASES.has(s) ? "eip155:8453" : s;
}

function normalizeRequirement(req) {
  if (!req || typeof req !== "object" || Array.isArray(req)) return null;
  const rawAmount = req.maxAmountRequired ?? req.amount ?? req.maxAmount ?? req.price ?? null;
  const network = req.network ?? req.chain ?? null;
  const asset = req.asset ?? req.token ?? null;
  const scheme = req.scheme ?? req.type ?? null;
  const expiresAt = req.expiresAt ?? req.expires_at ?? req.expiry ?? req.deadline ?? req.validUntil ?? req.extra?.expiresAt ?? req.extra?.expiry ?? null;
  const expiresAtMs = parseExpiryMs(expiresAt);
  const nowMs = Date.now();
  const normalized = {
    scheme: scheme == null ? null : String(scheme),
    network: network == null ? null : String(network),
    asset: asset == null ? null : String(asset),
    payTo: req.payTo ?? req.recipient ?? null,
    maxAmountRequired: rawAmount == null ? null : String(rawAmount),
    usdc: atomicUsdcToDecimal(rawAmount),
    resource: req.resource ?? null,
    resourceHost: hostnameFromResource(req.resource),
    description: req.description ?? null,
    expiresAt: expiresAt == null ? null : String(expiresAt),
    expiresAtMs,
    expired: expiresAtMs == null ? null : expiresAtMs <= nowMs,
    expiresInSeconds: expiresAtMs == null ? null : Math.floor((expiresAtMs - nowMs) / 1000),
    rawKeys: Object.keys(req).sort(),
  };
  return { ...normalized, quoteFingerprint: quoteFingerprint(normalized) };
}

function unique(values) {
  return [...new Set(values.filter(v => v != null && v !== "").map(String))];
}

function buildRecommendation({ decision, cheapestCompatible, withinBudget, maxUsdc, payTo, expectedPayTo, requirements, requireSingleRecipient, requireResourceBinding }) {
  const reasons = [];
  const resourceHosts = unique(requirements.map(r => r.resourceHost));
  const hasExplicitSpendCeiling = typeof maxUsdc === "number" && Number.isFinite(maxUsdc);
  if (requirements.length === 0) reasons.push("no x402 payment requirements were found");
  if (!cheapestCompatible) reasons.push("no compatible Base USDC requirement was found");
  if (!hasExplicitSpendCeiling) reasons.push("maxUsdc spend ceiling is required before approving payment preparation");
  if (withinBudget === false) reasons.push("cheapest compatible requirement exceeds the caller budget");
  if (payTo.length === 0 && requirements.length > 0) reasons.push("no payTo recipient was present");
  if (payTo.length > 1) reasons.push("multiple payTo recipients were present");
  if (requireSingleRecipient && payTo.length > 1) reasons.push("requireSingleRecipient blocked a mixed-recipient quote set");
  if (resourceHosts.length > 1) reasons.push("multiple resource hosts were present");
  if (requireResourceBinding && requirements.some(r => !r.resourceHost)) reasons.push("one or more requirements omit a parseable resource host");
  if (expectedPayTo && !payTo.some(p => p.toLowerCase() === expectedPayTo)) reasons.push("no payTo recipient matches expectedPayTo");
  if (requirements.some(r => r.expired === true)) reasons.push("one or more payment requirements are expired");
  if (requirements.some(r => r.expired === null && r.expiresAt != null)) reasons.push("one or more payment requirement expiry values could not be parsed");

  const nextStep = decision === "allow"
    ? "safe_to_prepare_payment_outside_this_tool"
    : decision === "review"
      ? "human_or_policy_review_before_payment"
      : "do_not_pay";

  return {
    nextStep,
    reason: reasons[0] || "cheapest compatible Base USDC quote is within policy budget",
    reasons,
    spendCeilingDeltaUsdc: typeof maxUsdc === "number" && Number.isFinite(maxUsdc) && cheapestCompatible?.usdc != null
      ? Number((maxUsdc - cheapestCompatible.usdc).toFixed(6))
      : null,
    recipientCount: payTo.length,
    selectedQuoteFingerprint: cheapestCompatible?.quoteFingerprint ?? null,
    requireSingleRecipient,
    requireResourceBinding,
  };
}

export async function handler({ input }) {
  const { envelope, headers = {}, expectedNetwork = "eip155:8453", expectedAsset = BASE_USDC, expectedPayTo, expectedResourceHost, expectedScheme = "exact", maxUsdc, requireSingleRecipient = true, requireResourceBinding = true } = input || {};
  if (envelope == null) throw new AgenticToolError("bad_input", "envelope is required");

  const { candidates, sources, parsedEnvelope, responseIntegrity } = collectCandidates(envelope, headers);
  const requirements = firstRequirementArray(candidates).map(normalizeRequirement).filter(Boolean);
  const amounts = requirements.map(r => r.usdc).filter(v => typeof v === "number" && Number.isFinite(v));
  const networks = unique(requirements.map(r => r.network));
  const schemes = unique(requirements.map(r => r.scheme));
  const payTo = unique(requirements.map(r => r.payTo));
  const resourceHosts = unique(requirements.map(r => r.resourceHost));
  const cheapestUsdc = amounts.length ? Math.min(...amounts) : null;
  const mostExpensiveUsdc = amounts.length ? Math.max(...amounts) : null;

  const expectedNetworkNorm = normalizeExpectedNetwork(expectedNetwork);
  const expectedAssetNorm = String(expectedAsset || BASE_USDC).toLowerCase();
  const expectedPayToNorm = expectedPayTo ? String(expectedPayTo).toLowerCase() : null;
  const expectedResourceHostNorm = expectedResourceHost ? String(expectedResourceHost).toLowerCase() : null;
  const expectedSchemeNorm = expectedScheme ? String(expectedScheme).toLowerCase() : null;
  const networkAssetCompatibleRequirements = requirements.filter(r => {
    const networkOk = normalizeExpectedNetwork(r.network) === expectedNetworkNorm;
    const assetOk = Boolean(r.asset) && String(r.asset).toLowerCase() === expectedAssetNorm;
    const schemeOk = !expectedSchemeNorm || String(r.scheme || "").toLowerCase() === expectedSchemeNorm;
    return networkOk && assetOk && schemeOk;
  });
  const mixedRecipientBlocked = requireSingleRecipient && payTo.length > 1;
  const mixedResourceHostBlocked = resourceHosts.length > 1;
  const compatibleRequirements = networkAssetCompatibleRequirements.filter(r => {
    const payToOk = !expectedPayToNorm || String(r.payTo || "").toLowerCase() === expectedPayToNorm;
    const resourceHostOk = !expectedResourceHostNorm || r.resourceHost === expectedResourceHostNorm;
    const resourceBindingOk = !requireResourceBinding || Boolean(r.resourceHost);
    return payToOk && resourceHostOk && resourceBindingOk && r.expired !== true && !mixedRecipientBlocked && !mixedResourceHostBlocked;
  }).sort((a, b) => {
    const aPrice = a.usdc == null ? Number.POSITIVE_INFINITY : a.usdc;
    const bPrice = b.usdc == null ? Number.POSITIVE_INFINITY : b.usdc;
    return aPrice - bPrice;
  });
  const cheapestCompatible = compatibleRequirements[0] || null;
  const baseCompatible = networkAssetCompatibleRequirements.length > 0;

  const withinBudget = typeof maxUsdc === "number" && Number.isFinite(maxUsdc) && cheapestCompatible?.usdc != null
    ? cheapestCompatible.usdc <= maxUsdc
    : null;

  const warnings = [];
  if (requirements.length === 0) warnings.push("no payment requirements found");
  if (requirements.some(r => !r.maxAmountRequired)) warnings.push("one or more requirements have no maxAmountRequired");
  if (requirements.some(r => r.usdc == null)) warnings.push("one or more requirements could not be converted from atomic USDC");
  if (requirements.some(r => !r.asset)) warnings.push("one or more requirements omit payment asset");
  if (withinBudget === null) warnings.push("maxUsdc spend ceiling is required before approving payment preparation");
  if (!baseCompatible) warnings.push("no requirement matches expected Base USDC network/asset/scheme");
  if (expectedSchemeNorm && requirements.some(r => String(r.scheme || "").toLowerCase() !== expectedSchemeNorm)) warnings.push("one or more requirements use an unexpected x402 scheme");
  if (expectedPayToNorm && !payTo.some(p => p.toLowerCase() === expectedPayToNorm)) warnings.push("no requirement matches expectedPayTo recipient");
  if (expectedResourceHostNorm && !requirements.some(r => r.resourceHost === expectedResourceHostNorm)) warnings.push("no requirement resource host matches expectedResourceHost");
  if (requirements.some(r => r.resource && r.resourceHost == null)) warnings.push("one or more requirement resource URLs could not be parsed");
  if (requireResourceBinding && requirements.some(r => !r.resourceHost)) warnings.push("one or more requirements omit a parseable resource host");
  if (mixedResourceHostBlocked) warnings.push("multiple resource hosts require review before selecting a quote");
  if (withinBudget === false) warnings.push("cheapest requirement exceeds maxUsdc budget");
  if (payTo.length === 0 && requirements.length > 0) warnings.push("requirements omit payTo recipient");
  if (mixedRecipientBlocked) warnings.push("multiple payTo recipients require review before selecting a quote");
  if (requirements.some(r => r.expired === true)) warnings.push("one or more requirements are expired");
  if (requirements.some(r => r.expired === null && r.expiresAt != null)) warnings.push("one or more requirement expiry values could not be parsed");
  if (requirements.some(r => r.expiresAtMs != null && r.expired === false && r.expiresAtMs - Date.now() <= NEAR_EXPIRY_MS)) warnings.push("one or more requirements expire within 60 seconds");
  if (responseIntegrity?.present) warnings.push("response-integrity metadata advertised; preserve and validate it before trusting a signed payment response");
  if (responseIntegrity?.present && !responseIntegrity.registrationUrl) warnings.push("response-integrity metadata omits registrationUrl");
  if (responseIntegrity?.present && responseIntegrity.signatureSchemes.length === 0) warnings.push("response-integrity metadata omits signatureSchemes");
  if (responseIntegrity?.present && (!responseIntegrity.hasSignatureInput || !responseIntegrity.hasSignature || !responseIntegrity.hasContentDigest)) warnings.push("response-integrity metadata omits one or more HTTP Message Signatures proof fields");

  let decision = "deny";
  if (compatibleRequirements.length > 0 && withinBudget === true && cheapestCompatible?.usdc != null && cheapestCompatible.expired !== true) decision = "allow";
  else if (compatibleRequirements.length > 0) decision = "review";

  const recommendation = buildRecommendation({ decision, cheapestCompatible, withinBudget, maxUsdc, payTo, expectedPayTo: expectedPayToNorm, requirements, requireSingleRecipient, requireResourceBinding });

  return {
    ok: decision === "allow",
    decision,
    recommendation,
    requirementCount: requirements.length,
    networks,
    schemes,
    payTo,
    cheapestUsdc,
    mostExpensiveUsdc,
    cheapestCompatible,
    baseCompatible,
    withinBudget,
    requirements,
    warnings,
    evidence: {
      sources,
      headerNames: headerEntries(headers).map(([name]) => name),
      parsedJson: typeof parsedEnvelope === "object" && parsedEnvelope !== null,
      expectedPayTo: expectedPayToNorm,
      expectedResourceHost: expectedResourceHostNorm,
      expectedScheme: expectedSchemeNorm,
      requireResourceBinding,
      resourceHosts,
      responseIntegrity,
    },
  };
}

export default handler;
