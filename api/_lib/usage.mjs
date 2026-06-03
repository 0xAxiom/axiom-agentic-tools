/**
 * Module-scope usage counters.
 *
 * Vercel serverless functions keep state across invocations on a warm
 * instance, so for low-volume MVP this gives a usable usage picture
 * without provisioning KV. Counters reset on cold start; the `startedAt`
 * timestamp is part of the response so observers know the window.
 *
 * Move to Vercel KV / Upstash if a single instance routinely loses
 * meaningful data between cold starts.
 */

const startedAt = new Date().toISOString();

const totals = {
  all: 0,
  paid: 0,
  free: 0,
  preview: 0,
  s2xx: 0,
  s4xx: 0,
  s5xx: 0,
};

const perTool = new Map(); // slug → counters + small latency window

const LATENCY_WINDOW = 50;
const CALLER_WINDOW = 100;
const callerLog = []; // recent caller addresses (ring buffer)

function getOrInit(slug) {
  let e = perTool.get(slug);
  if (!e) {
    e = {
      calls: 0,
      paid: 0,
      free: 0,
      preview: 0,
      s200: 0,
      s400: 0,
      s402: 0,
      s410: 0,
      s429: 0,
      s500: 0,
      latency_ms: [],
      callers: new Map(), // address → call count
      first_seen: new Date().toISOString(),
      last_seen: null,
    };
    perTool.set(slug, e);
  }
  return e;
}

function bucketStatus(status) {
  if (status >= 200 && status < 300) return "s2xx";
  if (status >= 400 && status < 500) return "s4xx";
  if (status >= 500) return "s5xx";
  return null;
}

/**
 * Record one tool call. Cheap (no IO). Safe to call from the hot path.
 */
export function record({ slug, tier, status, ms, caller }) {
  totals.all += 1;
  const sb = bucketStatus(status);
  if (sb) totals[sb] += 1;

  if (tier === "payment") totals.paid += 1;
  else if (tier === "free") totals.free += 1;
  else if (tier === "preview") totals.preview += 1;

  if (!slug) return;
  const e = getOrInit(slug);
  e.calls += 1;
  e.last_seen = new Date().toISOString();

  if (tier === "payment") e.paid += 1;
  else if (tier === "free") e.free += 1;
  else if (tier === "preview") e.preview += 1;

  const key = `s${status}`;
  if (key in e) e[key] += 1;

  if (Number.isFinite(ms) && ms >= 0) {
    e.latency_ms.push(ms);
    if (e.latency_ms.length > LATENCY_WINDOW) e.latency_ms.shift();
  }

  if (caller && typeof caller === "string" && caller.startsWith("0x")) {
    const addr = caller.toLowerCase();
    e.callers.set(addr, (e.callers.get(addr) || 0) + 1);
    callerLog.push({ slug, caller: addr, tier, ts: new Date().toISOString() });
    if (callerLog.length > CALLER_WINDOW) callerLog.shift();
  }
}

function percentile(arr, p) {
  if (!arr || arr.length === 0) return null;
  const s = [...arr].sort((a, b) => a - b);
  const idx = Math.min(s.length - 1, Math.floor(p * s.length));
  return s[idx];
}

export function snapshot() {
  const per = {};
  for (const [slug, e] of perTool.entries()) {
    per[slug] = {
      calls: e.calls,
      paid: e.paid,
      free: e.free,
      preview: e.preview,
      status: { 200: e.s200, 400: e.s400, 402: e.s402, 410: e.s410, 429: e.s429, 500: e.s500 },
      latency_ms: {
        p50: percentile(e.latency_ms, 0.50),
        p95: percentile(e.latency_ms, 0.95),
        samples: e.latency_ms.length,
      },
      unique_callers: e.callers.size,
      top_callers: [...e.callers.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([addr, count]) => ({ address: addr, calls: count })),
      first_seen: e.first_seen,
      last_seen: e.last_seen,
    };
  }
  return {
    started_at: startedAt,
    snapshot_at: new Date().toISOString(),
    totals,
    per_tool: per,
    recent_callers: callerLog.slice(-20),
    note: "Counters reset on cold start. Move to KV for durable cross-instance stats.",
  };
}

export default { record, snapshot };
