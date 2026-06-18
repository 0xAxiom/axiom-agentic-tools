/**
 * polymarket-odds handler
 *
 * Fetches live prediction market data from Polymarket's public Gamma API.
 * Accepts a slug (exact match) or a keyword search term.
 *
 * Data source: https://gamma-api.polymarket.com
 */

import { AgenticToolError } from "../../api/_lib/errors.mjs";

const UA = "axiom-agentic-tools/polymarket-odds (+https://github.com/0xAxiom/axiom-agentic-tools)";
const GAMMA_BASE = "https://gamma-api.polymarket.com";

async function gammaFetch(path, timeout = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await globalThis.fetch(`${GAMMA_BASE}${path}`, {
      signal: ctrl.signal,
      headers: { "User-Agent": UA, Accept: "application/json" },
    });
    if (res.status === 429) {
      throw new AgenticToolError("upstream_rejected", "Polymarket API rate limited");
    }
    if (!res.ok) return null;
    return res.json();
  } catch (e) {
    if (e instanceof AgenticToolError) throw e;
    if (e.name === "AbortError") throw new AgenticToolError("upstream_timeout", "Polymarket API timed out");
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function parseMarket(m) {
  // Parse outcomes + prices from tokens array or outcomes string
  const outcomes = [];
  const tokens = Array.isArray(m.tokens) ? m.tokens : [];

  if (tokens.length > 0) {
    for (const t of tokens) {
      const price = typeof t.price === "number" ? t.price : parseFloat(t.price) || 0;
      outcomes.push({
        name: t.outcome || t.name || "Unknown",
        probability: Math.round(price * 10000) / 10000,
        price: Math.round(price * 10000) / 10000,
      });
    }
  } else if (m.outcomes && typeof m.outcomes === "string") {
    // Fallback: comma-separated outcome names
    const names = m.outcomes.split(",").map(s => s.trim());
    for (const name of names) {
      outcomes.push({ name, probability: null, price: null });
    }
  }

  const volume = parseFloat(m.volume) || parseFloat(m.volumeNum) || 0;
  const liquidity = parseFloat(m.liquidity) || parseFloat(m.liquidityNum) || 0;

  return {
    question: m.question || m.title || "Unknown",
    slug: m.slug || "",
    outcomes,
    volume_usd: Math.round(volume * 100) / 100,
    liquidity_usd: Math.round(liquidity * 100) / 100,
    end_date: m.endDate || m.end_date_iso || null,
    resolved: Boolean(m.resolved),
    resolution_value: m.resolutionTitle || m.resolution || null,
    market_url: m.slug ? `https://polymarket.com/event/${m.slug}` : "https://polymarket.com",
    fetched_at: new Date().toISOString(),
  };
}

export async function handler({ input }) {
  const question = String(input.question).trim();
  if (!question) {
    throw new AgenticToolError("bad_input", "question must not be empty");
  }

  // First try exact slug lookup
  let market = await gammaFetch(`/markets?slug=${encodeURIComponent(question)}&limit=1`);

  // If slug lookup returns empty array or null, fall back to keyword search
  const slugResult = Array.isArray(market) ? market[0] : null;

  if (!slugResult) {
    // Keyword search
    const searchResult = await gammaFetch(
      `/markets?search=${encodeURIComponent(question)}&limit=5&active=true&closed=true`,
    );
    const candidates = Array.isArray(searchResult) ? searchResult : [];

    if (candidates.length === 0) {
      // Try without active/closed filter in case API differs
      const fallback = await gammaFetch(
        `/markets?search=${encodeURIComponent(question)}&limit=5`,
      );
      const fallbackCandidates = Array.isArray(fallback) ? fallback : [];
      if (fallbackCandidates.length === 0) {
        throw new AgenticToolError(
          "upstream_unavailable",
          `No Polymarket markets found for query: "${question}"`,
        );
      }
      return parseMarket(fallbackCandidates[0]);
    }

    // Return the best match (first result — Polymarket's default ranking)
    return parseMarket(candidates[0]);
  }

  return parseMarket(slugResult);
}

export default handler;
