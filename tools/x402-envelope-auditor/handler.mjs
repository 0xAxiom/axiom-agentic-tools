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
const SUPPORTED_SCHEME = "exact";
const NEAR_EXPIRY_MS = 60_000;

function parseMaybeJson(value) {
  if (value == null || typeof value !== "string") return value ?? null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try { return JSON.parse(trimmed); } catch {}

  const encodedCandidates = [trimmed];
  const dataUrlMatch = trimmed.match(/^data:[^,]*;base64,(.+)$/i);
  if (dataUrlMatch) encodedCandidates.unshift(dataUrlMatch[1]);

  for (const candidate of encodedCandidates) {
    try {
      const decoded = Buffer.from(candidate, "base64").toString("utf8");
      return JSON.parse(decoded);
    } catch {}
    try {
      const decoded = Buffer.from(candidate, "base64url").toString("utf8");
      return JSON.parse(decoded);
    } catch {}
  }
  return trimmed;
}

function parseHeaderChallenge(value) {
  const parsed = parseMaybeJson(value);
  const rawJson = typeof value === "string" && /^[\s]*[{[]/.test(value) && parsed && typeof parsed === "object";
  return { parsed, rawJson };
}

function headerEntries(headers) {
  if (!headers || typeof headers !== "object" || Array.isArray(headers)) return [];
  return Object.entries(headers).map(([k, v]) => [String(k).toLowerCase(), Array.isArray(v) ? v.join(",") : String(v)]);
}

function pickHeader(headers, name) {
  const target = String(name).toLowerCase();
  return headerEntries(headers).find(([header]) => header === target)?.[1] ?? null;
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
  ].filter(candidate => candidate && typeof candidate === "object");
  const integrityFields = ["registrationUrl", "signatureSchemes", "signatureInput", "signature", "contentDigest", "web-bot-auth", "agent-browser-auth", "tags"];
  const directFields = integrityFields.filter(field => Object.prototype.hasOwnProperty.call(value, field));
  const raw = candidates[0] ?? (directFields.length ? value : null);
  if (!raw) return null;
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
    fields: integrityFields.filter(field => Object.prototype.hasOwnProperty.call(raw, field) || Object.prototype.hasOwnProperty.call(value, field)),
    registrationUrl: raw.registrationUrl ?? value.registrationUrl ?? null,
    signatureSchemes: stringList(raw.signatureSchemes ?? value.signatureSchemes),
    tags: stringList(raw.tags ?? value.tags),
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
  };
}

function findResponseIntegrityInRequirements(requirements) {
  if (!Array.isArray(requirements)) return null;
  for (const requirement of requirements) {
    const found = findResponseIntegrityMetadata(requirement);
    if (found?.present) return found;
  }
  return null;
}

function collectCandidates(envelope, headers) {
  const sources = [];
  const parsedEnvelope = parseMaybeJson(envelope);
  const headerObjects = [];
  const rawJsonHeaderNames = [];

  for (const [name, value] of headerEntries(headers)) {
    // Only challenge-bearing response headers can define x402 requirements.
    // Request payment authorizations such as `x-payment` are deliberately ignored
    // so a caller cannot accidentally audit its own signed payment payload as if
    // it were a fresh 402 challenge.
    if (["payment-required", "x-payment-required", "x-402-payment-required"].includes(name)) {
      const challenge = parseHeaderChallenge(value);
      if (challenge.rawJson) rawJsonHeaderNames.push(name);
      headerObjects.push({ name, parsed: challenge.parsed });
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

  return { candidates, sources: [...new Set(sources)], parsedEnvelope, rawJsonHeaderNames };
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

function sumUsdc(values) {
  const amounts = values.filter(v => typeof v === "number" && Number.isFinite(v));
  if (amounts.length === 0) return null;
  return Number(amounts.reduce((sum, value) => sum + value, 0).toFixed(6));
}

function normalizeNetwork(value) {
  if (value == null || value === "") return null;
  const s = String(value).trim().toLowerCase();
  if (BASE_NETWORK_ALIASES.has(s)) return "eip155:8453";
  if (/^0x[0-9a-f]+$/.test(s)) return `eip155:${Number.parseInt(s, 16)}`;
  if (/^\d+$/.test(s)) return `eip155:${s}`;
  return s;
}

function parseTimeMs(value) {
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

function normalizeRequirement(req) {
  if (!req || typeof req !== "object" || Array.isArray(req)) return null;
  const rawAmount = req.maxAmountRequired ?? req.amount ?? req.maxAmount ?? req.price ?? null;
  const amountAliasMismatch = req.maxAmountRequired != null
    && req.amount != null
    && normalizeAtomicAmount(req.maxAmountRequired) != null
    && normalizeAtomicAmount(req.amount) != null
    && normalizeAtomicAmount(req.maxAmountRequired) !== normalizeAtomicAmount(req.amount);
  const network = normalizeNetwork(req.network ?? req.chain ?? req.chainId ?? req.chain_id ?? null);
  const asset = req.asset ?? req.token ?? null;
  const scheme = req.scheme ?? req.type ?? null;
  const expiresAt = req.expiresAt ?? req.expires_at ?? req.expiry ?? req.deadline ?? req.validUntil ?? req.extra?.expiresAt ?? req.extra?.expiry ?? null;
  const validAfter = req.validAfter ?? req.valid_after ?? req.notBefore ?? req.not_before ?? req.extra?.validAfter ?? req.extra?.valid_after ?? null;
  const nowMs = Date.now();
  const expiresAtMs = parseTimeMs(expiresAt);
  const validAfterMs = parseTimeMs(validAfter);
  return {
    scheme: scheme == null ? null : String(scheme),
    network,
    asset: asset == null ? null : String(asset),
    payTo: req.payTo ?? req.recipient ?? null,
    maxAmountRequired: rawAmount == null ? null : String(rawAmount),
    amount: req.amount == null ? null : String(req.amount),
    amountAliasMismatch,
    usdc: atomicUsdcToDecimal(rawAmount),
    resource: req.resource ?? null,
    description: req.description ?? null,
    expiresAt: expiresAt == null ? null : String(expiresAt),
    expiresAtMs,
    validAfter: validAfter == null ? null : String(validAfter),
    validAfterMs,
    expired: expiresAtMs == null ? null : expiresAtMs <= nowMs,
    notYetValid: validAfterMs == null ? null : validAfterMs > nowMs,
    invalidTimingWindow: expiresAtMs != null && validAfterMs != null && validAfterMs >= expiresAtMs,
    rawKeys: Object.keys(req).sort(),
  };
}

function unique(values) {
  return [...new Set(values.filter(v => v != null && v !== "").map(String))];
}

function normalizeAtomicAmount(value) {
  if (value == null) return null;
  const s = String(value).trim();
  if (!/^\d+$/.test(s)) return null;
  try {
    return BigInt(s).toString();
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

function signingBoundRequirementFields(req) {
  const expiresAt = req.expiresAt ?? req.expires_at ?? req.expiry ?? req.deadline ?? req.validUntil ?? req.extra?.expiresAt ?? req.extra?.expiry ?? null;
  const validAfter = req.validAfter ?? req.valid_after ?? req.notBefore ?? req.not_before ?? req.extra?.validAfter ?? req.extra?.valid_after ?? null;
  const amount = req.maxAmountRequired ?? req.amount ?? req.price ?? req.maxAmount ?? null;
  const receiverAuthorizer = req.receiverAuthorizer ?? req.receiver_authorizer ?? req.extra?.receiverAuthorizer ?? req.extra?.receiver_authorizer ?? null;
  return {
    scheme: req.scheme ?? null,
    network: normalizeNetwork(req.network ?? req.chain ?? req.chainId ?? req.chain_id ?? null),
    asset: req.asset == null ? null : String(req.asset).toLowerCase(),
    payTo: req.payTo == null ? null : String(req.payTo).toLowerCase(),
    maxAmountRequired: amount,
    resource: req.resource ?? null,
    receiverAuthorizer: receiverAuthorizer == null ? null : String(receiverAuthorizer).toLowerCase(),
    expiresAt,
    validAfter,
  };
}

function fingerprintRequirement(req) {
  return Buffer.from(canonicalJson(signingBoundRequirementFields(req))).toString("base64url");
}

function hashRequirement(req) {
  return createHash("sha256").update(canonicalJson(signingBoundRequirementFields(req))).digest("hex");
}

function challengeVersionFromPayload(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value.x402Version ?? value.version ?? value.x402?.version ?? null;
}

function challengeRequirementsFingerprint(value) {
  if (!value || typeof value !== "object") return null;
  if (Array.isArray(value)) return canonicalJson(value);
  if (Array.isArray(value.accepts)) return canonicalJson(value.accepts);
  if (Array.isArray(value.paymentRequirements)) return canonicalJson(value.paymentRequirements);
  if (Array.isArray(value.requirements)) return canonicalJson(value.requirements);
  if (Array.isArray(value.x402?.paymentRequirements)) return canonicalJson(value.x402.paymentRequirements);
  return null;
}

function resourceUrlFromResource(value) {
  if (value == null || value === "") return null;
  if (typeof value === "object" && !Array.isArray(value)) {
    const candidate = value.url ?? value.uri ?? value.href ?? null;
    return candidate == null ? null : String(candidate);
  }
  return String(value);
}

function resourceMethodFromResource(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const method = value.method ?? value.httpMethod ?? value.verb ?? null;
  return method == null ? null : String(method).trim().toUpperCase() || null;
}

function paymentChallengeConsistency(headers = {}, bodyPayload = null) {
  const headerPayloads = [
    ["payment-required", pickHeader(headers, "payment-required")],
    ["x-payment-required", pickHeader(headers, "x-payment-required")],
    ["x-402-payment-required", pickHeader(headers, "x-402-payment-required")],
  ].filter(([, value]) => value);
  const headerNames = headerPayloads.map(([name]) => name);
  const parsed = headerPayloads.map(([name, value]) => ({ name, parsed: parseMaybeJson(value) }));
  const fingerprints = new Set(parsed.map(({ parsed: value }) => challengeRequirementsFingerprint(value)).filter(Boolean));
  const bodyFingerprint = challengeRequirementsFingerprint(bodyPayload);
  const versionHeader = pickHeader(headers, "x-402-version");
  const payloadVersions = unique(parsed.map(({ parsed: value }) => challengeVersionFromPayload(value)).concat([challengeVersionFromPayload(bodyPayload)]));
  const mismatches = [];
  if (fingerprints.size > 1) mismatches.push("payment challenge header mirrors disagree");
  if (versionHeader != null && String(versionHeader).trim() !== "2") mismatches.push("x-402-version header is not 2");
  if (bodyFingerprint && fingerprints.size > 0 && !fingerprints.has(bodyFingerprint)) mismatches.push("payment challenge body disagrees with header challenge");
  if (versionHeader != null && payloadVersions.some(version => String(version).trim() !== String(versionHeader).trim())) mismatches.push("payment challenge payload version disagrees with x-402-version header");
  if (payloadVersions.length > 1) mismatches.push("payment challenge payload versions disagree");
  return {
    headerNames,
    primaryHeaderPresent: headerNames.includes("payment-required"),
    legacyMirrorPresent: headerNames.includes("x-payment-required") || headerNames.includes("x-402-payment-required"),
    versionHeaderPresent: versionHeader != null,
    versionHeader: versionHeader == null ? null : String(versionHeader),
    payloadVersions,
    bodyMirrorPresent: Boolean(bodyFingerprint),
    parsedHeaderCount: parsed.filter(({ parsed: value }) => value && typeof value === "object").length,
    mismatches,
  };
}

function hostnameFromResource(value) {
  const resourceUrl = resourceUrlFromResource(value);
  if (resourceUrl == null || resourceUrl === "") return null;
  try {
    return new URL(resourceUrl).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function protocolFromResource(value) {
  const resourceUrl = resourceUrlFromResource(value);
  if (resourceUrl == null || resourceUrl === "") return null;
  try {
    return new URL(resourceUrl).protocol.toLowerCase();
  } catch {
    return null;
  }
}

function credentialsFromResource(value) {
  const resourceUrl = resourceUrlFromResource(value);
  if (resourceUrl == null || resourceUrl === "") return null;
  try {
    const url = new URL(resourceUrl);
    return Boolean(url.username || url.password);
  } catch {
    return null;
  }
}

function pathFromResource(value) {
  const resourceUrl = resourceUrlFromResource(value);
  if (resourceUrl == null || resourceUrl === "") return null;
  try {
    const url = new URL(resourceUrl);
    return `${url.pathname || "/"}${url.search || ""}`;
  } catch {
    return null;
  }
}

function normalizeExpectedResourceHost(value) {
  if (value == null || value === "") return null;
  const raw = String(value).trim().toLowerCase();
  if (!raw) return null;
  try {
    return new URL(raw.includes("://") ? raw : `https://${raw}`).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function normalizeExpectedResourcePath(value) {
  if (value == null || value === "") return null;
  const raw = String(value).trim();
  if (!raw) return null;
  try {
    const url = new URL(raw.includes("://") ? raw : `https://example.invalid${raw.startsWith("/") ? raw : `/${raw}`}`);
    return `${url.pathname || "/"}${url.search || ""}`;
  } catch {
    return null;
  }
}

function normalizeExpectedPayTo(value) {
  if (value == null || value === "") return null;
  const normalized = String(value).trim().toLowerCase();
  return /^0x[a-f0-9]{40}$/.test(normalized) ? normalized : null;
}

function normalizeReceiverAuthorizer(value) {
  if (value == null || value === "") return null;
  const normalized = String(value).trim().toLowerCase();
  return /^0x[a-f0-9]{40}$/.test(normalized) ? normalized : String(value).trim();
}

export async function handler({ input }) {
  const { envelope, headers = {}, expectedNetwork = "eip155:8453", expectedAsset = BASE_USDC, expectedResourceHost, expectedResourcePath, expectedPayTo, expectedReceiverAuthorizer, maxUsdc } = input || {};
  const hasHeaderEvidence = headers && typeof headers === "object" && !Array.isArray(headers) && Object.keys(headers).length > 0;
  if (envelope == null && !hasHeaderEvidence) throw new AgenticToolError("bad_input", "provide envelope or payment challenge headers");

  const { candidates, sources, parsedEnvelope, rawJsonHeaderNames } = collectCandidates(envelope, headers);
  const challengeConsistency = paymentChallengeConsistency(headers, parsedEnvelope);
  const rawRequirements = firstRequirementArray(candidates);
  const requirements = rawRequirements.map(normalizeRequirement).filter(Boolean);
  const responseIntegrity = findResponseIntegrityMetadata(parsedEnvelope) ?? findResponseIntegrityInRequirements(rawRequirements);
  const amounts = requirements.map(r => r.usdc).filter(v => typeof v === "number" && Number.isFinite(v));
  const networks = unique(requirements.map(r => r.network));
  const schemes = unique(requirements.map(r => r.scheme));
  const payTo = unique(requirements.map(r => r.payTo));
  const receiverAuthorizers = unique(rawRequirements.map(req => normalizeReceiverAuthorizer(req?.receiverAuthorizer ?? req?.receiver_authorizer ?? req?.extra?.receiverAuthorizer ?? req?.extra?.receiver_authorizer)));
  const resourceHosts = unique(requirements.map(r => hostnameFromResource(r.resource)));
  const resourcePaths = unique(requirements.map(r => pathFromResource(r.resource)));
  const resourceProtocols = unique(requirements.map(r => protocolFromResource(r.resource)));
  const resourceMethods = unique(requirements.map(r => resourceMethodFromResource(r.resource)));
  const resourceHostDrift = resourceHosts.length > 1;
  const resourcePathDrift = resourcePaths.length > 1;
  const resourceMethodDrift = resourceMethods.length > 1;
  const insecureResourceBindings = requirements.filter(r => r.resource && protocolFromResource(r.resource) !== "https:").length;
  const resourceCredentialBindings = requirements.filter(r => credentialsFromResource(r.resource) === true).length;
  const cheapestUsdc = amounts.length ? Math.min(...amounts) : null;
  const mostExpensiveUsdc = amounts.length ? Math.max(...amounts) : null;
  const totalQuotedUsdc = sumUsdc(requirements.map(r => r.usdc));

  const expectedNetworkNorm = normalizeNetwork(expectedNetwork) ?? "eip155:8453";
  const expectedAssetNorm = String(expectedAsset || BASE_USDC).toLowerCase();
  const expectedResourceHostNorm = normalizeExpectedResourceHost(expectedResourceHost);
  const expectedResourcePathNorm = normalizeExpectedResourcePath(expectedResourcePath);
  const expectedPayToNorm = normalizeExpectedPayTo(expectedPayTo);
  const expectedReceiverAuthorizerNorm = normalizeReceiverAuthorizer(expectedReceiverAuthorizer);
  const invalidExpectedReceiverAuthorizer = Boolean(expectedReceiverAuthorizer && (!expectedReceiverAuthorizerNorm || !/^0x[a-f0-9]{40}$/.test(expectedReceiverAuthorizerNorm)));
  const receiverAuthorizerPresent = receiverAuthorizers.length > 0;
  const receiverAuthorizerBound = !receiverAuthorizerPresent || Boolean(expectedReceiverAuthorizerNorm && !invalidExpectedReceiverAuthorizer);
  const invalidExpectedBinding = Boolean(expectedPayTo && !expectedPayToNorm) || Boolean(expectedResourceHost && !expectedResourceHostNorm) || Boolean(expectedResourcePath && !expectedResourcePathNorm) || invalidExpectedReceiverAuthorizer;
  const explicitSignerBindingComplete = Boolean(expectedPayToNorm && expectedResourceHostNorm && expectedResourcePathNorm);
  const networkAssetCompatibleRequirements = requirements.filter(r => {
    const networkOk = String(r.network || "").toLowerCase() === expectedNetworkNorm || BASE_NETWORK_ALIASES.has(String(r.network || "").toLowerCase());
    const assetOk = Boolean(r.asset) && String(r.asset).toLowerCase() === expectedAssetNorm;
    const schemeOk = String(r.scheme || "").toLowerCase() === SUPPORTED_SCHEME;
    const resourceHost = hostnameFromResource(r.resource);
    const resourcePath = pathFromResource(r.resource);
    const resourceProtocol = protocolFromResource(r.resource);
    const resourceProtocolOk = resourceProtocol === "https:";
    const resourceCredentialsOk = credentialsFromResource(r.resource) !== true;
    const resourceHostOk = Boolean(resourceHost) && (!expectedResourceHostNorm || resourceHost === expectedResourceHostNorm);
    const resourcePathOk = Boolean(resourcePath) && (!expectedResourcePathNorm || resourcePath === expectedResourcePathNorm);
    const payToOk = Boolean(r.payTo) && (!expectedPayToNorm || String(r.payTo).toLowerCase() === expectedPayToNorm);
    return networkOk && assetOk && schemeOk && payToOk && resourceProtocolOk && resourceCredentialsOk && resourceHostOk && resourcePathOk;
  });
  const compatibleRequirements = networkAssetCompatibleRequirements.filter(r => r.expired !== true && r.notYetValid !== true && r.invalidTimingWindow !== true && r.amountAliasMismatch !== true).sort((a, b) => {
    const aPrice = a.usdc == null ? Number.POSITIVE_INFINITY : a.usdc;
    const bPrice = b.usdc == null ? Number.POSITIVE_INFINITY : b.usdc;
    return aPrice - bPrice;
  });
  const cheapestCompatible = compatibleRequirements[0] || null;
  const nearExpiryCount = requirements.filter(r => r.expiresAtMs != null && r.expired === false && r.expiresAtMs - Date.now() <= NEAR_EXPIRY_MS).length;
  const cheapestCompatibleNearExpiry = Boolean(cheapestCompatible?.expiresAtMs != null && cheapestCompatible.expired === false && cheapestCompatible.expiresAtMs - Date.now() <= NEAR_EXPIRY_MS);
  const baseCompatible = networkAssetCompatibleRequirements.length > 0;
  const requirementFingerprints = requirements.map(fingerprintRequirement);
  const requirementHashesSha256 = requirements.map(hashRequirement);
  const responseIntegrityIncomplete = Boolean(responseIntegrity?.present)
    && (!responseIntegrity.registrationUrl || responseIntegrity.signatureSchemes.length === 0 || responseIntegrity.missingProofFields.length > 0);
  const receiverAuthorizerDrift = receiverAuthorizers.length > 1;
  const headerEvidencePresent = challengeConsistency.headerNames.length > 0;
  const nonV2PayloadVersionPresent = challengeConsistency.payloadVersions.some(version => String(version).trim() !== "2");
  const challengeIntegrityIncomplete = (headerEvidencePresent && (
    !challengeConsistency.primaryHeaderPresent
    || !challengeConsistency.legacyMirrorPresent
    || !challengeConsistency.versionHeaderPresent
    || challengeConsistency.mismatches.length > 0
  )) || nonV2PayloadVersionPresent || rawJsonHeaderNames.length > 0;

  const hasExplicitBudget = typeof maxUsdc === "number" && Number.isFinite(maxUsdc);
  const withinBudget = hasExplicitBudget
    ? cheapestCompatible?.usdc != null && cheapestCompatible.usdc <= maxUsdc
    : null;

  const warnings = [];
  if (requirements.length === 0) warnings.push("no payment requirements found");
  if (requirements.some(r => !r.scheme || String(r.scheme).toLowerCase() !== SUPPORTED_SCHEME)) warnings.push("one or more requirements use an unsupported x402 scheme");
  if (requirements.some(r => !r.maxAmountRequired)) warnings.push("one or more requirements have no maxAmountRequired");
  if (requirements.some(r => r.amountAliasMismatch === true)) warnings.push("one or more requirements disagree between maxAmountRequired and amount; do not sign until the atomic amount is unambiguous");
  if (requirements.some(r => r.usdc == null)) warnings.push("one or more requirements could not be converted from atomic USDC");
  if (requirements.some(r => !r.asset)) warnings.push("one or more requirements omit payment asset");
  if (!baseCompatible) warnings.push("no requirement matches expected Base USDC network/asset");
  if (withinBudget === false) warnings.push("cheapest requirement exceeds maxUsdc budget");
  if (payTo.length === 0 && requirements.length > 0) warnings.push("requirements omit payTo recipient");
  if (payTo.length > 1) warnings.push("multiple payTo recipients present; caller must choose one explicit recipient before signing");
  if (receiverAuthorizerDrift) warnings.push("multiple receiverAuthorizer values present; caller must choose one explicit receiver authorizer before signing");
  if (receiverAuthorizerPresent && !expectedReceiverAuthorizerNorm) warnings.push("receiverAuthorizer is present; expectedReceiverAuthorizer is required before any allow decision");
  if (invalidExpectedReceiverAuthorizer) warnings.push("expectedReceiverAuthorizer must be a 20-byte EVM address");
  if (expectedReceiverAuthorizerNorm && receiverAuthorizers.some(authorizer => authorizer && authorizer !== expectedReceiverAuthorizerNorm)) warnings.push("one or more receiverAuthorizer values differ from expectedReceiverAuthorizer");
  if (expectedPayTo && !expectedPayToNorm) warnings.push("expectedPayTo must be a 20-byte EVM address");
  if (expectedPayToNorm && requirements.some(r => r.payTo && String(r.payTo).toLowerCase() !== expectedPayToNorm)) warnings.push("one or more requirement payTo recipients differ from expectedPayTo");
  if (requirements.some(r => !r.resource)) warnings.push("one or more requirements omit resource binding");
  if (requirements.some(r => r.resource && hostnameFromResource(r.resource) == null)) warnings.push("one or more requirement resource URLs could not be parsed");
  if (insecureResourceBindings > 0) warnings.push("one or more requirement resource bindings are not HTTPS; do not sign payment for non-HTTPS resources");
  if (resourceCredentialBindings > 0) warnings.push("one or more requirement resource bindings contain URL credentials; do not sign payment for userinfo-bearing resources");
  if (resourceHostDrift) warnings.push("multiple resource hosts present; caller must choose one explicit endpoint host before signing");
  if (resourcePathDrift) warnings.push("multiple resource paths present; caller must choose one explicit endpoint path before signing");
  if (resourceMethodDrift) warnings.push("multiple resource methods present; caller must bind the intended HTTP method before signing");
  if (expectedResourceHost && !expectedResourceHostNorm) warnings.push("expectedResourceHost could not be parsed");
  if (expectedResourceHostNorm && requirements.some(r => hostnameFromResource(r.resource) && hostnameFromResource(r.resource) !== expectedResourceHostNorm)) warnings.push("one or more requirement resource hosts differ from expectedResourceHost");
  if (expectedResourcePath && !expectedResourcePathNorm) warnings.push("expectedResourcePath could not be parsed");
  if (expectedResourcePathNorm && requirements.some(r => pathFromResource(r.resource) && pathFromResource(r.resource) !== expectedResourcePathNorm)) warnings.push("one or more requirement resource paths differ from expectedResourcePath");
  if (invalidExpectedBinding) warnings.push("invalid expectedPayTo, expectedResourceHost, or expectedResourcePath prevents an allow decision");
  if (!explicitSignerBindingComplete) warnings.push("expectedPayTo, expectedResourceHost, and expectedResourcePath are required before any allow decision");
  if (requirements.some(r => r.expired === true)) warnings.push("one or more requirements are expired");
  if (nearExpiryCount > 0) warnings.push("one or more requirements expire within 60 seconds");
  if (requirements.some(r => r.expired === null && r.expiresAt != null)) warnings.push("one or more requirement expiry values could not be parsed");
  if (requirements.some(r => r.notYetValid === true)) warnings.push("one or more requirements are not valid yet");
  if (requirements.some(r => r.notYetValid === null && r.validAfter != null)) warnings.push("one or more requirement validAfter values could not be parsed");
  if (requirements.some(r => r.invalidTimingWindow === true)) warnings.push("one or more requirements have validAfter greater than or equal to expiresAt");
  if (!hasExplicitBudget) warnings.push("maxUsdc budget is required before any allow decision");
  if (responseIntegrity?.present) warnings.push("response-integrity metadata advertised; preserve and validate it before trusting a signed payment response");
  if (responseIntegrity?.present && !responseIntegrity.registrationUrl) warnings.push("response-integrity metadata omits registrationUrl");
  if (responseIntegrity?.present && responseIntegrity.signatureSchemes.length === 0) warnings.push("response-integrity metadata omits signatureSchemes");
  if (responseIntegrity?.present && (!responseIntegrity.hasSignatureInput || !responseIntegrity.hasSignature || !responseIntegrity.hasContentDigest)) warnings.push("response-integrity metadata omits one or more HTTP Message Signatures proof fields");
  if (responseIntegrityIncomplete) warnings.push("response-integrity metadata must be complete before any allow decision");
  if (challengeConsistency.headerNames.length > 0 && !challengeConsistency.primaryHeaderPresent) warnings.push("x402 header evidence omits header-native payment-required challenge");
  if (rawJsonHeaderNames.length > 0) warnings.push("one or more x402 challenge headers are raw JSON; x402 v2 HTTP transport expects base64 JSON header values");
  if (challengeConsistency.headerNames.length > 0 && !challengeConsistency.legacyMirrorPresent) warnings.push("x402 header evidence omits legacy x-payment-required mirror");
  if (challengeConsistency.headerNames.length > 0 && !challengeConsistency.versionHeaderPresent) warnings.push("x402 header evidence omits x-402-version header");
  if (nonV2PayloadVersionPresent) warnings.push("payment challenge payload version is not x402 v2");
  warnings.push(...challengeConsistency.mismatches);

  let decision = "deny";
  if (baseCompatible && withinBudget === true && cheapestCompatible?.usdc != null) decision = "allow";
  else if (baseCompatible) decision = "review";
  if (decision === "allow" && payTo.length > 1) decision = "review";
  if (decision === "allow" && receiverAuthorizerDrift) decision = "review";
  if (decision === "allow" && !receiverAuthorizerBound) decision = "review";
  if (decision === "allow" && expectedReceiverAuthorizerNorm && receiverAuthorizers.some(authorizer => authorizer && authorizer !== expectedReceiverAuthorizerNorm)) decision = "review";
  if (decision === "allow" && resourceHostDrift) decision = "review";
  if (decision === "allow" && resourcePathDrift) decision = "review";
  if (decision === "allow" && resourceMethodDrift) decision = "review";
  if (decision === "allow" && invalidExpectedBinding) decision = "review";
  if (decision === "allow" && !explicitSignerBindingComplete) decision = "review";
  if (decision === "allow" && responseIntegrityIncomplete) decision = "review";
  if (decision === "allow" && challengeIntegrityIncomplete) decision = "review";
  if (decision === "allow" && cheapestCompatibleNearExpiry) decision = "review";

  return {
    ok: decision === "allow",
    decision,
    requirementCount: requirements.length,
    networks,
    schemes,
    payTo,
    cheapestUsdc,
    mostExpensiveUsdc,
    totalQuotedUsdc,
    cheapestCompatible,
    baseCompatible,
    withinBudget,
    requirements,
    warnings,
    signerSafety: {
      signerCalled: false,
      paymentSubmitted: false,
      beforeSigningVerdict: decision,
      mayInvokeSigner: decision === "allow",
      noSignerCalledOnDenyOrReview: decision !== "allow",
      boundary: "x402-envelope-auditor normalizes caller-provided envelopes only; callers must rebind scheme, network, asset, payTo, resource, amount, and timing before any external signing path",
    },
    evidence: {
      sources,
      headerNames: headerEntries(headers).map(([name]) => name),
      rawJsonHeaderNames,
      parsedJson: typeof parsedEnvelope === "object" && parsedEnvelope !== null,
      expectedPayTo: expectedPayToNorm,
      expectedReceiverAuthorizer: expectedReceiverAuthorizerNorm,
      expectedResourceHost: expectedResourceHostNorm,
      expectedResourcePath: expectedResourcePathNorm,
      explicitSignerBindingComplete,
      receiverAuthorizers,
      receiverAuthorizerBound,
      receiverAuthorizerDrift,
      resourceHosts,
      resourcePaths,
      resourceMethods,
      resourceProtocols,
      insecureResourceBindings,
      resourceCredentialBindings,
      resourceHostDrift,
      resourcePathDrift,
      resourceMethodDrift,
      nearExpiryCount,
      totalQuotedUsdc,
      cheapestCompatibleNearExpiry,
      invalidTimingWindowCount: requirements.filter(r => r.invalidTimingWindow === true).length,
      responseIntegrityIncomplete,
      challengeIntegrityIncomplete,
      requirementFingerprints,
      requirementHashesSha256,
      requirementFingerprintAlgorithm: "canonical-json signing-bound-fields + sha256",
      responseIntegrity: responseIntegrity ?? { present: false },
      challengeConsistency,
    },
  };
}

export default handler;
