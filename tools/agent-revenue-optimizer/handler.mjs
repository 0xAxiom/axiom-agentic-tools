/**
 * agent-revenue-optimizer handler — live probe of an x402 endpoint.
 * Source of truth: caller-supplied endpoint_url + its /.well-known/agent-card.json.
 * Freshness: live; no cache.
 */

import crypto from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";
import { AgenticToolError } from "../../api/_lib/errors.mjs";

const LEVERS = Object.freeze([
  "pricing",
  "bundling",
  "discoverability",
  "envelope-fix",
  "rate-limit",
  "tier-add",
  "facilitator-switch",
  "schema-clarity",
]);

const VERDICTS = Object.freeze([
  "healthy",
  "leaking-revenue",
  "discoverability-blocked",
  "mispriced",
  "broken-envelope",
]);

const CONFIDENCES = Object.freeze(["low", "medium", "high"]);

const CONFIDENCE_WEIGHTS = Object.freeze({ low: 0, medium: 1, high: 1 });

const CDP_FACILITATOR_HOST = "api.cdp.coinbase.com";
const PROBE_TIMEOUT_MS = 6000;
const MAX_BODY_BYTES = 256 * 1024;
const MAX_REDIRECTS = 3;

const PRIVATE_HOSTS = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
]);

function isPrivateOrMetadataAddress(ip) {
  if (!ip) return false;
  const family = net.isIP(ip);
  if (family === 4) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (family === 6) {
    const norm = ip.toLowerCase();
    if (norm === "::1" || norm === "::") return true;
    if (norm.startsWith("fc") || norm.startsWith("fd")) return true;
    if (norm.startsWith("fe80:")) return true;
    if (norm.startsWith("::ffff:")) return isPrivateOrMetadataAddress(norm.slice(7));
    return false;
  }
  return false;
}

async function assertPublicHost(hostname) {
  const h = hostname.toLowerCase();
  if (PRIVATE_HOSTS.has(h)) throw new AgenticToolError("bad_input", `host ${hostname} is private`);
  if (h.endsWith(".internal") || h.endsWith(".local") || h.endsWith(".lan")) {
    throw new AgenticToolError("bad_input", `host ${hostname} is private`);
  }
  if (net.isIP(h)) {
    if (isPrivateOrMetadataAddress(h)) throw new AgenticToolError("bad_input", `IP ${h} is private`);
    return;
  }
  let addrs;
  try {
    addrs = await dns.lookup(h, { all: true });
  } catch {
    throw new AgenticToolError("upstream_unavailable", `dns lookup failed: ${hostname}`);
  }
  for (const a of addrs) {
    if (isPrivateOrMetadataAddress(a.address)) {
      throw new AgenticToolError("bad_input", `${hostname} resolves to private address ${a.address}`);
    }
  }
}

const PRICE_MEDIAN_USD = 0.05;
const PRICE_LOW_FLOOR_USD = 0.005;
const PRICE_HIGH_CEIL_USD = 1.0;

function assertEnum(value, allowed, field) {
  if (!allowed.includes(value)) {
    throw new AgenticToolError("tool_error", `internal: ${field}=${value} not in enum`);
  }
}

function sha256Hex(input) {
  return crypto.createHash("sha256").update(input).digest("hex");
}

async function probe(url, opts = {}) {
  let currentUrl = url;
  let hops = 0;
  while (hops <= MAX_REDIRECTS) {
    const parsed = new URL(currentUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new AgenticToolError("bad_input", "redirect to non-http(s) scheme");
    }
    await assertPublicHost(parsed.hostname);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
    let res;
    try {
      const method = opts.method || "GET";
      const requestBody = method === "POST" ? JSON.stringify(opts.body ?? {}) : undefined;
      res = await globalThis.fetch(currentUrl, {
        method,
        redirect: "manual",
        signal: controller.signal,
        headers: method === "POST"
          ? { accept: "application/json,*/*;q=0.5", "content-type": "application/json" }
          : { accept: "application/json,*/*;q=0.5" },
        body: requestBody,
      });
    } catch (err) {
      clearTimeout(timer);
      if (err?.name === "AbortError") throw new AgenticToolError("upstream_timeout", `probe timed out: ${url}`);
      throw new AgenticToolError("upstream_unavailable", `probe failed: ${url}`);
    }

    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      clearTimeout(timer);
      try { await res.body?.cancel?.(); } catch {}
      const next = new URL(res.headers.get("location"), currentUrl).toString();
      currentUrl = next;
      hops += 1;
      continue;
    }

    let bodyText = "";
    try {
      if (opts.method !== "HEAD") {
        const reader = res.body?.getReader?.();
        if (reader) {
          let total = 0;
          const chunks = [];
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            total += value.length;
            if (total > MAX_BODY_BYTES) {
              try { controller.abort(); } catch {}
              try { await reader.cancel(); } catch {}
              throw new AgenticToolError("upstream_too_large", `body exceeded ${MAX_BODY_BYTES}`);
            }
            chunks.push(value);
          }
          bodyText = Buffer.concat(chunks).toString("utf-8");
        } else {
          bodyText = await res.text();
        }
      }
      return { status: res.status, headers: res.headers, bodyText };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new AgenticToolError("upstream_unavailable", `too many redirects (>${MAX_REDIRECTS}): ${url}`);
}

function safeParseJson(text) {
  try { return JSON.parse(text); } catch { return null; }
}

function deriveAgentCardUrl(endpointUrl) {
  const u = new URL(endpointUrl);
  return `${u.protocol}//${u.host}/.well-known/agent-card.json`;
}

function extractFirstAccept(envelope) {
  if (!envelope || !Array.isArray(envelope.accepts) || envelope.accepts.length === 0) return null;
  return envelope.accepts[0];
}

function hasRateLimitHeaders(headers) {
  if (!headers) return false;
  const names = [
    "ratelimit-limit",
    "ratelimit-remaining",
    "x-ratelimit-limit",
    "x-ratelimit-remaining",
    "retry-after",
  ];
  return names.some(n => headers.get?.(n) != null);
}

function pickVerdict({ envelope, accept, agentCardPresent, bazaarDiscoverable }) {
  // An x402 envelope is well-formed regardless of status code: spec allows
  // 200-with-envelope and 402-with-envelope. Only flag broken-envelope if the
  // JSON itself fails the structural check.
  if (!envelope || typeof envelope.x402Version !== "number" || !accept) return "broken-envelope";
  const priceNum = accept.maxAmountRequired != null
    ? Number(accept.maxAmountRequired) / 1_000_000
    : null;
  if (priceNum != null && (priceNum < PRICE_LOW_FLOOR_USD || priceNum > PRICE_HIGH_CEIL_USD)) {
    return "mispriced";
  }
  if (agentCardPresent === false || bazaarDiscoverable === false || bazaarDiscoverable === null) {
    return "discoverability-blocked";
  }
  return "healthy";
}

function buildRecommendations(state, assumedCalls) {
  const recs = [];
  const calls = Number.isFinite(assumedCalls) && assumedCalls > 0 ? assumedCalls : 1000;
  const priceNum = state.price_usd != null ? Number(state.price_usd) : null;
  const baselineMonthly = priceNum != null ? priceNum * calls : 0;

  if (state.facilitator_url && !state.facilitator_url.includes(CDP_FACILITATOR_HOST)) {
    recs.push({
      lever: "facilitator-switch",
      confidence: "high",
      impact_usd_per_month: Math.round(baselineMonthly * 0.03 * 100) / 100,
      evidence: `current_state.facilitator_url=${state.facilitator_url} (not ${CDP_FACILITATOR_HOST})`,
      action: `Route settlement through ${CDP_FACILITATOR_HOST} to reduce settlement failure rate.`,
    });
  }

  if (state.agent_card_present === false) {
    recs.push({
      lever: "discoverability",
      confidence: "high",
      impact_usd_per_month: Math.round(baselineMonthly * 0.04 * 100) / 100,
      evidence: "current_state.agent_card_present=false at /.well-known/agent-card.json",
      action: "Publish /.well-known/agent-card.json so agent discovery crawlers can index the endpoint.",
    });
  }

  if (state.bazaar_discoverable === false || state.bazaar_discoverable === null) {
    recs.push({
      lever: "discoverability",
      confidence: state.bazaar_discoverable === false ? "high" : "medium",
      impact_usd_per_month: Math.round(baselineMonthly * 0.02 * 100) / 100,
      evidence: `current_state.bazaar_discoverable=${state.bazaar_discoverable}`,
      action: "Set accepts[0].extra.bazaar.discoverable=true in the 402 envelope to opt into bazaar listing.",
    });
  }

  if (state.http_status_unauth !== 402 || state.x402_version === 0 || state.accepts_count === 0) {
    recs.push({
      lever: "envelope-fix",
      confidence: "high",
      impact_usd_per_month: Math.round(baselineMonthly * 0.05 * 100) / 100,
      evidence: `current_state.http_status_unauth=${state.http_status_unauth} x402_version=${state.x402_version} accepts_count=${state.accepts_count}`,
      action: "Return HTTP 402 with x402Version>=1 and at least one accepts[] entry on unauthenticated requests.",
    });
  }

  if (state.rate_limit_headers_present === false) {
    recs.push({
      lever: "rate-limit",
      confidence: "medium",
      impact_usd_per_month: Math.round(baselineMonthly * 0.01 * 100) / 100,
      evidence: "current_state.rate_limit_headers_present=false",
      action: "Emit RateLimit-Limit and RateLimit-Remaining headers so agent clients can pace calls.",
    });
  }

  if (priceNum != null) {
    if (priceNum < PRICE_LOW_FLOOR_USD) {
      recs.push({
        lever: "pricing",
        confidence: "high",
        impact_usd_per_month: Math.round((PRICE_MEDIAN_USD - priceNum) * calls * 100) / 100,
        evidence: `current_state.price_usd=${state.price_usd} below $${PRICE_LOW_FLOOR_USD} floor`,
        action: `Raise priceUsd toward $${PRICE_MEDIAN_USD} to align with category median.`,
      });
    } else if (priceNum > PRICE_HIGH_CEIL_USD) {
      recs.push({
        lever: "pricing",
        confidence: "medium",
        impact_usd_per_month: Math.round(priceNum * calls * 0.15 * 100) / 100,
        evidence: `current_state.price_usd=${state.price_usd} above $${PRICE_HIGH_CEIL_USD} ceiling`,
        action: `Lower priceUsd toward $${PRICE_MEDIAN_USD} to unblock low-budget agent buyers.`,
      });
    }
  }

  if (state.accepts_count === 1 && priceNum != null) {
    recs.push({
      lever: "tier-add",
      confidence: "medium",
      impact_usd_per_month: Math.round(baselineMonthly * 0.08 * 100) / 100,
      evidence: `current_state.accepts_count=${state.accepts_count} (single tier)`,
      action: "Add a second accepts[] entry at a higher price for batched or higher-quota access.",
    });
  }

  if (state.max_timeout_seconds != null && state.max_timeout_seconds > 120) {
    recs.push({
      lever: "schema-clarity",
      confidence: "low",
      impact_usd_per_month: 0,
      evidence: `current_state.max_timeout_seconds=${state.max_timeout_seconds}`,
      action: "Tighten maxTimeoutSeconds toward 60 to set clear settlement-window expectations.",
    });
  }

  while (recs.length < 3) {
    recs.push({
      lever: "schema-clarity",
      confidence: "low",
      impact_usd_per_month: 0,
      evidence: `current_state.accepts_count=${state.accepts_count} x402_version=${state.x402_version}`,
      action: "Document accepts[] schema in /.well-known/agent-card.json so buyer agents can prevalidate.",
    });
    break;
  }

  return recs.slice(0, 7);
}

export async function handler({ input }) {
  const endpointUrl = input.endpoint_url;
  let parsed;
  try {
    parsed = new URL(endpointUrl);
  } catch {
    throw new AgenticToolError("bad_input", "endpoint_url is not a valid URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new AgenticToolError("bad_input", "endpoint_url must be http(s)");
  }
  await assertPublicHost(parsed.hostname);

  const probedAt = new Date().toISOString();
  const assumedCalls = Number.isInteger(input.assumed_monthly_paid_calls)
    ? input.assumed_monthly_paid_calls
    : 1000;
  const probeMethod = input.probe_method ?? "GET";
  if (probeMethod !== "GET" && probeMethod !== "POST") {
    throw new AgenticToolError("bad_input", "probe_method must be GET or POST");
  }
  const probeBody = input.probe_body ?? {};
  if (probeBody === null || typeof probeBody !== "object" || Array.isArray(probeBody)) {
    throw new AgenticToolError("bad_input", "probe_body must be a JSON object");
  }

  const endpointProbe = await probe(endpointUrl, { method: probeMethod, body: probeBody });
  const envelope = safeParseJson(endpointProbe.bodyText);
  const accept = extractFirstAccept(envelope);

  const agentCardUrl = deriveAgentCardUrl(endpointUrl);
  let agentCardPresent = false;
  try {
    const cardProbe = await probe(agentCardUrl, { method: "GET" });
    if (cardProbe.status >= 200 && cardProbe.status < 300) {
      agentCardPresent = safeParseJson(cardProbe.bodyText) != null;
    }
  } catch (err) {
    if (err instanceof AgenticToolError && err.code === "upstream_too_large") throw err;
    agentCardPresent = false;
  }

  // Facilitator URL is NOT a standard accepts[] field — clients pick the
  // facilitator. We only surface it as an advisory if a seller used the
  // optional extensions.bazaar.facilitator hint.
  const facilitatorUrl =
    (typeof accept?.extensions?.bazaar?.facilitator === "string" && accept.extensions.bazaar.facilitator) ||
    (typeof accept?.facilitator === "string" && accept.facilitator) ||
    null;

  // Per the bazaar v2 extension, discoverability lives under
  // accept.extensions.bazaar.discoverable. The older accept.extra.bazaar
  // path is read as a fallback only.
  const bazaarRaw =
    accept?.extensions?.bazaar?.discoverable ??
    accept?.extra?.bazaar?.discoverable;
  const bazaarDiscoverable = typeof bazaarRaw === "boolean" ? bazaarRaw : null;

  const priceMicros = accept?.maxAmountRequired != null ? Number(accept.maxAmountRequired) : null;
  const priceUsdStr = priceMicros != null && Number.isFinite(priceMicros)
    ? (priceMicros / 1_000_000).toFixed(6).replace(/0+$/, "").replace(/\.$/, "")
    : null;

  const currentState = {
    http_status_unauth: endpointProbe.status,
    x402_version: typeof envelope?.x402Version === "number" ? envelope.x402Version : 0,
    accepts_count: Array.isArray(envelope?.accepts) ? envelope.accepts.length : 0,
    price_usd: priceUsdStr,
    network: typeof accept?.network === "string" ? accept.network : null,
    asset: typeof accept?.asset === "string" ? accept.asset : null,
    pay_to: typeof accept?.payTo === "string" ? accept.payTo : null,
    facilitator_url: facilitatorUrl,
    max_timeout_seconds: Number.isInteger(accept?.maxTimeoutSeconds) ? accept.maxTimeoutSeconds : null,
    bazaar_discoverable: bazaarDiscoverable,
    agent_card_present: agentCardPresent,
    rate_limit_headers_present: hasRateLimitHeaders(endpointProbe.headers),
  };

  const verdict = pickVerdict({
    envelope,
    accept,
    agentCardPresent,
    bazaarDiscoverable,
  });
  assertEnum(verdict, VERDICTS, "verdict");

  const recommendations = buildRecommendations(currentState, assumedCalls);
  for (const r of recommendations) {
    assertEnum(r.lever, LEVERS, "recommendation.lever");
    assertEnum(r.confidence, CONFIDENCES, "recommendation.confidence");
  }

  const expectedLift = recommendations.reduce((sum, r) => {
    const w = CONFIDENCE_WEIGHTS[r.confidence] || 0;
    return sum + (w > 0 ? r.impact_usd_per_month : 0);
  }, 0);

  const envelopeSha = sha256Hex(endpointProbe.bodyText || "");

  return {
    endpoint_url: endpointUrl,
    probed_at: probedAt,
    verdict,
    current_state: currentState,
    recommendations,
    expected_lift_usd_per_month: Math.round(expectedLift * 100) / 100,
    evidence: {
      endpoint_probed: endpointUrl,
      agent_card_probed: agentCardUrl,
      envelope_sha256: envelopeSha,
    },
  };
}

/**
 * Preview tier: probes the endpoint and returns just the verdict plus three
 * `current_state` signals. Generates the upsell trigger — if verdict is
 * leaking-revenue / discoverability-blocked / broken-envelope, the caller
 * now has a concrete reason to pay for the full recommendation list.
 */
export async function previewHandler({ input, requestId, slug }) {
  const full = await handler({ input, requestId, slug });
  return {
    verdict: full.verdict,
    current_state: {
      http_status_unauth: full.current_state.http_status_unauth,
      bazaar_discoverable: full.current_state.bazaar_discoverable,
      agent_card_present: full.current_state.agent_card_present,
    },
    evidence: {
      endpoint_probed: full.evidence.endpoint_probed,
    },
  };
}

export default handler;
