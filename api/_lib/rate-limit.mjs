/**
 * Per-IP in-memory token bucket. Lossy across Vercel cold starts — fine for
 * first-pass marketplace hygiene. Move to KV/Upstash later if a single
 * pathological caller becomes a real problem.
 *
 * Emits IETF draft-ietf-httpapi-ratelimit-headers fields:
 *   RateLimit-Limit:     total requests permitted in the current window
 *   RateLimit-Remaining: requests left in the current window
 *   RateLimit-Reset:     seconds until the window resets
 *
 * Header convention matches what `agent-revenue-optimizer` itself recommends
 * as a "rate-limit" lever fix — so this endpoint passes its own scorecard.
 */

const DEFAULT_LIMIT = 60;        // requests per window
const DEFAULT_WINDOW_MS = 3600_000; // 1 hour

const buckets = new Map(); // key → { count, windowStart }

function clientIp(req) {
  const xff = req?.headers?.["x-forwarded-for"];
  if (typeof xff === "string" && xff.length > 0) {
    return xff.split(",")[0].trim();
  }
  return (
    req?.headers?.["x-real-ip"] ||
    req?.socket?.remoteAddress ||
    "unknown"
  );
}

/**
 * Take one token. Returns { allowed, limit, remaining, resetSec }.
 *
 * @param {object} req
 * @param {object} opts
 * @param {string} [opts.tier]   bucket tier (default: "default"). Use distinct
 *                                values for "preview", "free", "paid" to keep
 *                                separate buckets per surface.
 * @param {number} [opts.limit]  override default limit
 * @param {number} [opts.windowMs]
 */
export function take(req, opts = {}) {
  const tier = opts.tier || "default";
  const limit = opts.limit ?? DEFAULT_LIMIT;
  const windowMs = opts.windowMs ?? DEFAULT_WINDOW_MS;
  const key = `${tier}|${clientIp(req)}`;
  const now = Date.now();
  let entry = buckets.get(key);
  if (!entry || now - entry.windowStart >= windowMs) {
    entry = { count: 0, windowStart: now };
    buckets.set(key, entry);
  }
  entry.count += 1;
  const remaining = Math.max(0, limit - entry.count);
  const resetSec = Math.max(0, Math.ceil((entry.windowStart + windowMs - now) / 1000));
  return {
    allowed: entry.count <= limit,
    limit,
    remaining,
    resetSec,
  };
}

/**
 * Set RateLimit-* headers on a response.
 */
export function setHeaders(res, result) {
  if (!res || !result || res.headersSent) return;
  res.setHeader("RateLimit-Limit", String(result.limit));
  res.setHeader("RateLimit-Remaining", String(result.remaining));
  res.setHeader("RateLimit-Reset", String(result.resetSec));
}

export default { take, setHeaders };
