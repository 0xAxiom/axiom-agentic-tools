/**
 * x402-envelope-auditor handler
 *
 * Deterministic parser for x402 PaymentRequired envelopes. It does not pay,
 * sign, fetch, or follow URLs. It only normalizes caller-provided evidence so
 * an agent can decide whether a paid call is structurally safe.
 */

import { AgenticToolError } from "../../api/_lib/errors.mjs";

const BASE_NETWORK_ALIASES = new Set(["base", "eip155:8453", "8453"]);
const BASE_USDC = "0x833589fcD6eDb6E08f4c7C32D4f71b54bdA02913".toLowerCase();
const MAX_INPUT_BYTES = 512 * 1024;
const MAX_HEADER_COUNT = 64;
const MAX_HEADER_VALUE_BYTES = 64 * 1024;
const MAX_REQUIREMENTS = 64;

function normalizeNetwork(value) {
  if (value == null || value === "") return null;
  const normalized = String(value).trim().toLowerCase();
  if (BASE_NETWORK_ALIASES.has(normalized)) return "eip155:8453";
  if (/^0x[0-9a-f]+$/.test(normalized)) return `eip155:${Number.parseInt(normalized, 16)}`;
  if (/^\d+$/.test(normalized)) return `eip155:${normalized}`;
  return normalized;
}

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

function inputByteLength(value) {
  if (value == null) return 0;
  if (typeof value === "string") return Buffer.byteLength(value, "utf8");
  try { return Buffer.byteLength(JSON.stringify(value), "utf8"); } catch {
    throw new AgenticToolError("bad_input", "envelope or headers must be JSON-serializable");
  }
}

function assertBoundedInput(envelope, headers) {
  const entries = headerEntries(headers);
  const normalizedNames = new Set();
  for (const [name] of entries) {
    if (normalizedNames.has(name)) {
      throw new AgenticToolError("bad_input", `duplicate header names are not allowed after case normalization: ${name}`);
    }
    normalizedNames.add(name);
  }
  if (entries.length > MAX_HEADER_COUNT) {
    throw new AgenticToolError("bad_input", `headers exceed the ${MAX_HEADER_COUNT}-header limit`);
  }
  if (entries.some(([, value]) => Buffer.byteLength(value, "utf8") > MAX_HEADER_VALUE_BYTES)) {
    throw new AgenticToolError("bad_input", `a header value exceeds the ${MAX_HEADER_VALUE_BYTES}-byte limit`);
  }
  const totalBytes = inputByteLength(envelope) + entries.reduce((sum, [, value]) => sum + Buffer.byteLength(value, "utf8"), 0);
  if (totalBytes > MAX_INPUT_BYTES) {
    throw new AgenticToolError("bad_input", `envelope and headers exceed the ${MAX_INPUT_BYTES}-byte input limit`);
  }
}

function normalizePaymentFlow(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return "unknown";
  const reason = payload.errorReason ?? payload.reason ?? payload.error ?? payload.settlement?.errorReason ?? payload.settlement?.reason ?? payload.settlement?.error ?? null;
  const status = payload.status ?? payload.settlement?.status ?? null;
  const transaction = payload.transaction ?? payload.txHash ?? payload.tx_hash ?? payload.settlement?.transaction ?? payload.settlement?.txHash ?? payload.settlement?.tx_hash ?? null;
  const network = normalizeNetwork(payload.network ?? payload.settlement?.network);
  const pending = payload.pending === true || status === "settlement_pending" || reason === "settlement_pending";
  const hasCaip2Network = typeof network === "string" && /^[a-z0-9-]{3,8}:[a-zA-Z0-9-]{1,32}$/.test(network);
  if (pending && typeof transaction === "string" && transaction.length > 0 && hasCaip2Network) return "settlement_pending";
  if (payload.success === true || status === "settled") return "settled";
  if (reason || status || payload.success === false) return "failed";
  return "unknown";
}

function settlementEvidence(headers) {
  const row = headerEntries(headers).find(([name]) => name === "payment-response" || name === "x-payment-response");
  if (!row) return { present: false, parseable: false, paymentFlow: "unknown", transaction: null, network: null, reason: null };
  const payload = parseMaybeJson(row[1]);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { present: true, parseable: false, paymentFlow: "unknown", transaction: null, network: null, reason: null };
  }
  return {
    present: true,
    parseable: true,
    paymentFlow: normalizePaymentFlow(payload),
    transaction: payload.transaction ?? payload.txHash ?? payload.tx_hash ?? null,
    network: normalizeNetwork(payload.network ?? payload.settlement?.network),
    reason: payload.errorReason ?? payload.reason ?? payload.error ?? null,
  };
}

function headerEntries(headers) {
  if (!headers || typeof headers !== "object" || Array.isArray(headers)) return [];
  return Object.entries(headers).map(([k, v]) => [String(k).toLowerCase(), Array.isArray(v) ? v.join(",") : String(v)]);
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function canonicalRequirements(value) {
  if (Array.isArray(value)) return stableJson(value);
  if (value && typeof value === "object") {
    if (Array.isArray(value.accepts)) return stableJson(value.accepts);
    if (Array.isArray(value.paymentRequirements)) return stableJson(value.paymentRequirements);
    if (Array.isArray(value.requirements)) return stableJson(value.requirements);
  }
  return null;
}

function challengeVersion(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value.x402Version ?? value.version ?? value.x402?.version ?? null;
}

function findResponseIntegrityMetadata(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidates = [
    value.responseIntegrity,
    value.response_integrity,
    value.responseIntegrityMetadata,
    value.response_integrity_metadata,
    value.extensions?.responseIntegrity,
    value.extensions?.["http-message-signatures"],
  ].filter(Boolean);
  const direct = ["registrationUrl", "signatureSchemes", "signatureInput", "signature", "contentDigest"]
    .some(key => Object.prototype.hasOwnProperty.call(value, key));
  const raw = candidates[0] ?? (direct ? value : null);
  if (!raw || typeof raw !== "object") return null;
  const signatureInput = raw.signatureInput ?? raw["signature-input"] ?? value.signatureInput ?? value["signature-input"] ?? null;
  const signature = raw.signature ?? value.signature ?? null;
  const contentDigest = raw.contentDigest ?? raw["content-digest"] ?? value.contentDigest ?? value["content-digest"] ?? null;
  const signatureSchemes = raw.signatureSchemes ?? value.signatureSchemes ?? [];
  const missingProofFields = [];
  if (!signatureInput) missingProofFields.push("signatureInput");
  if (!signature) missingProofFields.push("signature");
  if (!contentDigest) missingProofFields.push("contentDigest");
  return {
    present: true,
    registrationUrl: raw.registrationUrl ?? value.registrationUrl ?? null,
    signatureSchemes: Array.isArray(signatureSchemes) ? signatureSchemes.map(String).filter(Boolean) : [String(signatureSchemes)].filter(Boolean),
    hasSignatureInput: Boolean(signatureInput),
    hasSignature: Boolean(signature),
    hasContentDigest: Boolean(contentDigest),
    missingProofFields,
  };
}

function responseIntegrityFromHeaders(headers) {
  const normalized = Object.fromEntries(headerEntries(headers));
  const parsed = parseMaybeJson(normalized["response-integrity"] ?? normalized["x-response-integrity"]);
  const direct = {};
  const registrationUrl = normalized["registration-url"] ?? normalized["response-integrity-registration-url"];
  const signatureSchemes = normalized["signature-schemes"]?.split(",").map(value => value.trim()).filter(Boolean);
  if (registrationUrl) direct.registrationUrl = registrationUrl;
  if (signatureSchemes?.length) direct.signatureSchemes = signatureSchemes;
  if (normalized["signature-input"]) direct["signature-input"] = normalized["signature-input"];
  if (normalized.signature) direct.signature = normalized.signature;
  if (normalized["content-digest"]) direct["content-digest"] = normalized["content-digest"];
  return findResponseIntegrityMetadata(parsed) ?? findResponseIntegrityMetadata(direct);
}

function challengeConsistency(headers, envelope) {
  const rows = headerEntries(headers)
    .filter(([name]) => ["payment-required", "x-payment-required", "x-402-payment-required"].includes(name))
    .map(([name, raw]) => ({ name, raw, parsed: parseMaybeJson(raw) }));
  const rawJsonHeaderNames = rows
    .filter(row => /^\s*[\[{]/.test(row.raw) && parseMaybeJson(row.raw) && typeof parseMaybeJson(row.raw) === "object")
    .map(row => row.name);
  const unparsedHeaderNames = rows
    .filter(row => typeof row.parsed === "string")
    .map(row => row.name);
  const fingerprints = rows.map(row => canonicalRequirements(row.parsed)).filter(Boolean);
  const bodyFingerprint = canonicalRequirements(envelope);
  const versions = [...rows.map(row => challengeVersion(row.parsed)), challengeVersion(envelope)]
    .filter(value => value != null && value !== "").map(String);
  const uniqueFingerprints = new Set(fingerprints);
  const uniqueVersions = new Set(versions);
  const mismatches = [];
  if (rawJsonHeaderNames.length) mismatches.push("payment challenge header is raw JSON; expected base64 JSON");
  if (unparsedHeaderNames.length) mismatches.push("payment challenge header is neither JSON nor valid base64 JSON");
  if (uniqueFingerprints.size > 1) mismatches.push("payment challenge header mirrors disagree");
  if (bodyFingerprint && uniqueFingerprints.size && !uniqueFingerprints.has(bodyFingerprint)) mismatches.push("payment challenge body disagrees with header challenge");
  if (uniqueVersions.size > 1) mismatches.push("payment challenge payload versions disagree");
  if (rows.length && versions.length && [...uniqueVersions].some(version => version !== "2")) mismatches.push("payment challenge payload version is not x402 v2");
  return {
    headerNames: rows.map(row => row.name),
    rawJsonHeaderNames,
    unparsedHeaderNames,
    payloadVersions: [...uniqueVersions],
    bodyMirrorPresent: Boolean(bodyFingerprint),
    consistent: mismatches.length === 0,
    mismatches,
  };
}

function collectCandidates(envelope, headers) {
  const sources = [];
  const parsedEnvelope = parseMaybeJson(envelope);
  const headerObjects = [];

  for (const [name, value] of headerEntries(headers)) {
    if (["payment-required", "x-payment-required", "x-402-payment-required"].includes(name) || name.includes("payment")) {
      headerObjects.push({ name, parsed: parseMaybeJson(value) });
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

  return { candidates, sources: [...new Set(sources)], parsedEnvelope };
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

function normalizeAtomicAmount(value) {
  if (value == null) return null;
  const text = String(value).trim();
  if (!/^\d+$/.test(text)) return null;
  try { return BigInt(text).toString(); } catch { return null; }
}

function normalizeExpectedResource(value) {
  if (value == null || value === "") return null;
  try { return new URL(String(value)).toString(); } catch { return String(value).trim(); }
}

function normalizeExpectedResourceMethod(value) {
  if (value == null || value === "") return null;
  const normalized = String(value).trim().toUpperCase();
  if (!["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"].includes(normalized)) {
    throw new AgenticToolError("bad_input", "expectedResourceMethod must be a standard HTTP method");
  }
  return normalized;
}

function normalizeExpectedPayTo(value) {
  if (value == null || value === "") return null;
  const normalized = String(value).trim().toLowerCase();
  if (!/^0x[a-f0-9]{40}$/.test(normalized)) {
    throw new AgenticToolError("bad_input", "expectedPayTo must be a 0x-prefixed EVM address");
  }
  return normalized;
}

function normalizeExpectedAsset(value) {
  if (value == null || value === "") return BASE_USDC;
  const normalized = String(value).trim().toLowerCase();
  if (!/^0x[a-f0-9]{40}$/.test(normalized)) {
    throw new AgenticToolError("bad_input", "expectedAsset must be a 0x-prefixed 20-byte EVM address");
  }
  return normalized;
}

function resourceBinding(value) {
  if (value == null || value === "") {
    return { url: null, host: null, protocol: null, port: null, path: null, method: null, parseable: false };
  }
  const rawUrl = value && typeof value === "object" && !Array.isArray(value)
    ? value.url ?? value.href
    : value;
  const method = value && typeof value === "object" && !Array.isArray(value)
    ? value.method ?? value.httpMethod ?? value.requestMethod ?? null
    : null;
  try {
    const url = new URL(String(rawUrl));
    return {
      url: url.toString(),
      host: url.hostname.toLowerCase(),
      protocol: url.protocol.toLowerCase(),
      port: url.port ? Number(url.port) : (url.protocol === "https:" ? 443 : url.protocol === "http:" ? 80 : null),
      path: `${url.pathname || "/"}${url.search || ""}`,
      method: method == null ? null : String(method).trim().toUpperCase(),
      credentials: Boolean(url.username || url.password),
      parseable: true,
    };
  } catch {
    return { url: rawUrl == null ? String(value) : String(rawUrl), host: null, protocol: null, port: null, path: null, method: method == null ? null : String(method).trim().toUpperCase(), credentials: false, parseable: false };
  }
}

function normalizeRequirement(req) {
  if (!req || typeof req !== "object" || Array.isArray(req)) return null;
  const maxAmountRequired = req.maxAmountRequired ?? req.maxAmount ?? req.price ?? null;
  const amount = req.amount ?? null;
  const rawAmount = maxAmountRequired ?? amount;
  const normalizedMax = normalizeAtomicAmount(maxAmountRequired);
  const normalizedAmount = normalizeAtomicAmount(amount);
  const amountAliasMismatch = normalizedMax != null && normalizedAmount != null && normalizedMax !== normalizedAmount;
  const network = req.network ?? req.chain ?? null;
  const asset = req.asset ?? req.token ?? null;
  const scheme = req.scheme ?? req.type ?? null;
  const resource = resourceBinding(req.resource);
  const method = req.method ?? req.httpMethod ?? req.requestMethod ?? resource.method ?? null;
  return {
    scheme: scheme == null ? null : String(scheme),
    network: network == null ? null : String(network),
    asset: asset == null ? null : String(asset),
    payTo: req.payTo ?? req.recipient ?? null,
    maxAmountRequired: rawAmount == null ? null : String(rawAmount),
    amount: amount == null ? null : String(amount),
    amountAliasMismatch,
    usdc: atomicUsdcToDecimal(rawAmount),
    resource: resource.url,
    resourceHost: resource.host,
    resourceProtocol: resource.protocol,
    resourcePort: resource.port,
    resourcePath: resource.path,
    resourceCredentials: resource.credentials,
    resourceParseable: resource.parseable,
    method: method ?? req.extra?.method ?? req.extra?.httpMethod ?? null,
    description: req.description ?? null,
    rawKeys: Object.keys(req).sort(),
  };
}

function unique(values) {
  return [...new Set(values.filter(v => v != null && v !== "").map(String))];
}

function parseTime(value) {
  if (value == null || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) return value > 10_000_000_000 ? value : value * 1000;
  const text = String(value).trim();
  if (/^\d+$/.test(text)) {
    const number = Number(text);
    return Number.isFinite(number) ? (number > 10_000_000_000 ? number : number * 1000) : null;
  }
  const parsed = Date.parse(text);
  return Number.isFinite(parsed) ? parsed : null;
}

function timingFor(requirements) {
  const now = Date.now();
  const rows = requirements.map((requirement) => {
    const expiresAt = requirement.expiresAt ?? requirement.expires_at ?? requirement.expiry ?? requirement.deadline ?? requirement.validUntil ?? requirement.extra?.expiresAt ?? requirement.extra?.expiry ?? null;
    const validAfter = requirement.validAfter ?? requirement.valid_after ?? requirement.notBefore ?? requirement.not_before ?? requirement.extra?.validAfter ?? requirement.extra?.valid_after ?? null;
    const expiresAtMs = parseTime(expiresAt);
    const validAfterMs = parseTime(validAfter);
    return {
      expiresAtMs,
      validAfterMs,
      expired: expiresAtMs == null ? null : expiresAtMs <= now,
      notYetValid: validAfterMs == null ? null : validAfterMs > now,
      invalidWindow: expiresAtMs != null && validAfterMs != null && validAfterMs >= expiresAtMs,
      hasUnparseableExpiry: expiresAt != null && expiresAtMs == null,
      hasUnparseableValidAfter: validAfter != null && validAfterMs == null,
    };
  });
  return {
    expiredCount: rows.filter(row => row.expired === true).length,
    notYetValidCount: rows.filter(row => row.notYetValid === true).length,
    invalidWindowCount: rows.filter(row => row.invalidWindow).length,
    unparseableExpiryCount: rows.filter(row => row.hasUnparseableExpiry).length,
    unparseableValidAfterCount: rows.filter(row => row.hasUnparseableValidAfter).length,
  };
}

export async function handler({ input }) {
  const { envelope, headers = {}, expectedNetwork = "eip155:8453", expectedAsset = BASE_USDC, expectedScheme = "exact", expectedResource, expectedResourceMethod, expectedPayTo, maxUsdc } = input || {};
  assertBoundedInput(envelope, headers);
  const hasPaymentHeader = headerEntries(headers).some(([name]) => ["payment-required", "x-payment-required", "x-402-payment-required"].includes(name) || name.includes("payment"));
  if (envelope == null && !hasPaymentHeader) {
    throw new AgenticToolError("bad_input", "provide envelope or payment-required headers");
  }

  const { candidates, sources, parsedEnvelope } = collectCandidates(envelope, headers);
  const rawRequirements = firstRequirementArray(candidates);
  if (rawRequirements.length > MAX_REQUIREMENTS) {
    throw new AgenticToolError("bad_input", `payment requirements exceed the ${MAX_REQUIREMENTS}-requirement limit`);
  }
  const challenge = challengeConsistency(headers, parsedEnvelope);
  const settlement = settlementEvidence(headers);
  const requirements = rawRequirements.map(normalizeRequirement).filter(Boolean);
  const responseIntegrity = findResponseIntegrityMetadata(parsedEnvelope)
    ?? firstRequirementArray(candidates).map(requirement => findResponseIntegrityMetadata(requirement)).find(Boolean)
    ?? responseIntegrityFromHeaders(headers);
  const responseIntegrityIncomplete = Boolean(responseIntegrity?.present)
    && (!responseIntegrity.registrationUrl || responseIntegrity.signatureSchemes.length === 0 || responseIntegrity.missingProofFields.length > 0);
  const timing = timingFor(firstRequirementArray(candidates));
  const amounts = requirements.map(r => r.usdc).filter(v => typeof v === "number" && Number.isFinite(v));
  const networks = unique(requirements.map(r => r.network));
  const schemes = unique(requirements.map(r => r.scheme));
  const payTo = unique(requirements.map(r => r.payTo));
  const resourceHosts = unique(requirements.map(r => r.resourceHost));
  const resourcePaths = unique(requirements.map(r => r.resourcePath));
  const resourceMethods = unique(requirements.map(r => r.method == null ? null : String(r.method).toUpperCase()));
  const resourcePorts = unique(requirements.map(r => r.resourcePort));
  const cheapestUsdc = amounts.length ? Math.min(...amounts) : null;
  const mostExpensiveUsdc = amounts.length ? Math.max(...amounts) : null;

  const expectedNetworkNorm = String(expectedNetwork).toLowerCase();
  const expectedAssetNorm = normalizeExpectedAsset(expectedAsset);
  const expectedSchemeNorm = String(expectedScheme || "exact").trim().toLowerCase();
  const expectedResourceNorm = normalizeExpectedResource(expectedResource);
  const expectedResourceMethodNorm = normalizeExpectedResourceMethod(expectedResourceMethod);
  const expectedPayToNorm = normalizeExpectedPayTo(expectedPayTo);
  const compatibleRequirements = requirements.filter(r => {
    const networkOk = String(r.network || "").toLowerCase() === expectedNetworkNorm || BASE_NETWORK_ALIASES.has(String(r.network || "").toLowerCase());
    const assetOk = Boolean(r.asset) && String(r.asset).toLowerCase() === expectedAssetNorm;
    const schemeOk = String(r.scheme || "").toLowerCase() === expectedSchemeNorm;
    const resourceOk = !expectedResourceNorm || normalizeExpectedResource(r.resource) === expectedResourceNorm;
    const methodOk = !expectedResourceMethodNorm || String(r.method || "").toUpperCase() === expectedResourceMethodNorm;
    const payToOk = !expectedPayToNorm || String(r.payTo || "").trim().toLowerCase() === expectedPayToNorm;
    return networkOk && assetOk && schemeOk && resourceOk && methodOk && payToOk && r.resourceParseable && r.resourceProtocol === "https:" && !r.resourceCredentials && Boolean(r.resourceHost);
  }).sort((a, b) => {
    const aPrice = a.usdc == null ? Number.POSITIVE_INFINITY : a.usdc;
    const bPrice = b.usdc == null ? Number.POSITIVE_INFINITY : b.usdc;
    return aPrice - bPrice;
  });
  const cheapestCompatible = compatibleRequirements[0] || null;
  const baseCompatible = compatibleRequirements.length > 0;

  const hasSpendCeiling = typeof maxUsdc === "number" && Number.isFinite(maxUsdc) && maxUsdc >= 0;
  const withinBudget = hasSpendCeiling
    ? cheapestCompatible?.usdc != null && cheapestCompatible.usdc <= maxUsdc
    : null;

  const warnings = [];
  if (!hasSpendCeiling) warnings.push("explicit finite maxUsdc spend ceiling is required before signing");
  if (requirements.length === 0) warnings.push("no payment requirements found");
  if (requirements.some(r => !r.maxAmountRequired)) warnings.push("one or more requirements have no maxAmountRequired");
  if (requirements.some(r => r.usdc == null)) warnings.push("one or more requirements could not be converted from atomic USDC");
  if (requirements.some(r => r.amountAliasMismatch)) warnings.push("one or more requirements disagree on amount and maxAmountRequired");
  if (requirements.some(r => String(r.scheme || "").toLowerCase() !== expectedSchemeNorm)) warnings.push(`one or more payment requirements do not match expectedScheme=${expectedSchemeNorm}`);
  if (requirements.some(r => !r.asset)) warnings.push("one or more requirements omit payment asset");
  if (!baseCompatible) warnings.push(`no requirement matches expected network, asset, scheme=${expectedSchemeNorm}, resource, method, and recipient bindings`);
  if (withinBudget === false) warnings.push("cheapest requirement exceeds maxUsdc budget");
  if (expectedResourceNorm && !requirements.some(r => normalizeExpectedResource(r.resource) === expectedResourceNorm)) warnings.push("no requirement matches expectedResource");
  if (expectedResourceMethodNorm && !requirements.some(r => String(r.method || "").toUpperCase() === expectedResourceMethodNorm)) warnings.push("no requirement matches expectedResourceMethod");
  if (expectedPayToNorm && !requirements.some(r => String(r.payTo || "").trim().toLowerCase() === expectedPayToNorm)) warnings.push("no requirement matches expectedPayTo");
  if (responseIntegrity?.present) warnings.push("response-integrity metadata advertised; preserve and validate it before trusting a signed payment response");
  if (responseIntegrityIncomplete) warnings.push("response-integrity metadata is incomplete");
  if (payTo.length === 0 && requirements.length > 0) warnings.push("requirements omit payTo recipient");
  if (requirements.some(r => !r.resourceParseable)) warnings.push("one or more requirements have an unparseable resource URL");
  if (requirements.some(r => !r.resourceHost)) warnings.push("one or more requirements omit a parseable resource host");
  if (requirements.some(r => r.resourceCredentials)) warnings.push("one or more resource bindings contain URL credentials; do not sign payment for userinfo-bearing resources");
  if (requirements.some(r => r.resourceProtocol !== "https:")) warnings.push("one or more resource bindings are not HTTPS");
  if (requirements.some(r => r.resourcePort !== 443)) warnings.push("one or more resource bindings use a non-default HTTPS port");
  if (resourceHosts.length > 1) warnings.push("multiple resource hosts were present");
  if (resourcePaths.length > 1) warnings.push("multiple resource paths were present");
  if (resourceMethods.length > 1) warnings.push("multiple resource methods were present");
  if (expectedResourceMethodNorm && requirements.some(r => !r.method || String(r.method).toUpperCase() !== expectedResourceMethodNorm)) warnings.push("one or more requirements are not bound to expectedResourceMethod");
  if (timing.expiredCount > 0) warnings.push("one or more requirements are expired");
  if (timing.notYetValidCount > 0) warnings.push("one or more requirements are not valid yet");
  if (timing.invalidWindowCount > 0) warnings.push("one or more requirements have an invalid timing window");
  if (timing.unparseableExpiryCount > 0) warnings.push("one or more expiry values could not be parsed");
  if (timing.unparseableValidAfterCount > 0) warnings.push("one or more validAfter values could not be parsed");
  warnings.push(...challenge.mismatches);

  let decision = "deny";
  const timingSafe = timing.expiredCount === 0 && timing.notYetValidCount === 0 && timing.invalidWindowCount === 0 && timing.unparseableExpiryCount === 0 && timing.unparseableValidAfterCount === 0;
  const amountAliasesSafe = !requirements.some(r => r.amountAliasMismatch);
  const resourceBindingSafe = resourceHosts.length === 1 && resourcePaths.length === 1 && resourcePorts.length === 1 && resourcePorts[0] === "443" && requirements.every(r => r.resourceParseable && r.resourceProtocol === "https:" && r.resourcePort === 443 && !r.resourceCredentials);
  const methodBindingSafe = expectedResourceMethodNorm
    ? resourceMethods.length === 1 && requirements.every(r => r.method != null) && resourceMethods[0] === expectedResourceMethodNorm
    : resourceMethods.length <= 1;
  if (baseCompatible && amountAliasesSafe && hasSpendCeiling && withinBudget === true && cheapestCompatible?.usdc != null && timingSafe && challenge.consistent && resourceBindingSafe && methodBindingSafe && !responseIntegrityIncomplete) decision = "allow";
  else if (baseCompatible && timingSafe) decision = "review";

  // This tool is a pre-signing auditor. Make the boundary explicit in the
  // machine-readable receipt so downstream agents cannot mistake an allow
  // decision for evidence that a signer or payment path already ran.
  const signerEvidence = {
    signerCalled: false,
    paymentSubmitted: false,
    beforeSigningVerdict: decision,
    mayInvokeSigner: decision === "allow",
    noSignerCalledOnDenyOrReview: true,
  };

  return {
    ok: decision === "allow",
    decision,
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
    resourceBinding: {
      hosts: resourceHosts,
      paths: resourcePaths,
      methods: resourceMethods,
      ports: resourcePorts,
      credentials: requirements.some(r => r.resourceCredentials),
      consistent: resourceBindingSafe,
      methodConsistent: methodBindingSafe,
    },
    timing,
    challengeConsistency: challenge,
    warnings,
    evidence: {
      sources,
      headerNames: headerEntries(headers).map(([name]) => name),
      parsedJson: typeof parsedEnvelope === "object" && parsedEnvelope !== null,
      settlement,
      responseIntegrity: responseIntegrity ?? { present: false },
      responseIntegrityIncomplete,
      ...signerEvidence,
    },
  };
}

export default handler;
