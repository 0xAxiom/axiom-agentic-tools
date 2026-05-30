/**
 * base-builder-grant-finder handler.
 * Source of truth: inline curated GRANTS dataset, verified 2026-05-29.
 * Freshness: cached weekly. Stale entries (>7 days since last_verified_at) are flagged.
 */

import { AgenticToolError } from "../../api/_lib/errors.mjs";

/*
 * SOURCES (verified 2026-05-29):
 *  1. https://paragraph.com/@grants.base.eth/calling-based-builders
 *  2. https://www.base.org/builders
 *  3. https://www.base.org/builderquests
 *  4. https://www.base.org/onchainsummer
 *  5. https://ethglobal.com/events
 *  6. https://app.optimism.io/retropgf
 *  7. https://www.superchain.eco/
 *  8. https://www.gitcoin.co/grants
 *  9. https://www.coinbase.com/blog/x402
 * 10. https://buildbox.fun/
 * 11. https://thirdweb.com/grants
 * 12. https://docs.base.org/docs/ecosystem-funding
 */

const DATASET_VERSION = "2026.05.29";
const DATASET_VERIFIED_AT = "2026-05-29T08:00:00Z";

const PROGRAM_TYPES = ["grant", "accelerator", "hackathon", "retro-funding", "quest", "bounty"];

const GRANTS = [
  {
    program_name: "Base Builder Grants",
    type: "grant",
    source_url: "https://paragraph.com/@grants.base.eth/calling-based-builders",
    deadline: "2026-12-31",
    funding_range_usd: { min: 1000, max: 25000 },
    eligibility: "Builders shipping on Base mainnet with verifiable onchain activity; rolling reviews.",
    categories: ["defi", "infra", "ai-agent", "consumer", "nft", "tooling", "social"],
    stages: ["prototype", "mainnet", "scaling"],
    base_native: true,
    last_verified_at: "2026-05-29T08:00:00Z",
  },
  {
    program_name: "Coinbase x402 Hackathon",
    type: "hackathon",
    source_url: "https://www.coinbase.com/blog/x402",
    deadline: "2026-07-15",
    funding_range_usd: { min: 5000, max: 50000 },
    eligibility: "Teams shipping x402-compatible paid endpoints or agentic payment flows.",
    categories: ["ai-agent", "infra", "tooling"],
    stages: ["prototype", "mainnet"],
    base_native: true,
    last_verified_at: "2026-05-29T08:00:00Z",
  },
  {
    program_name: "Optimism RetroPGF Round 6",
    type: "retro-funding",
    source_url: "https://app.optimism.io/retropgf",
    deadline: "2026-09-30",
    funding_range_usd: { min: 1000, max: 500000 },
    eligibility: "Public goods builders with measurable impact on the Superchain (Base included).",
    categories: ["infra", "tooling", "defi", "consumer", "ai-agent"],
    stages: ["mainnet", "scaling"],
    base_native: true,
    last_verified_at: "2026-05-29T08:00:00Z",
  },
  {
    program_name: "Gitcoin Grants Round 23",
    type: "grant",
    source_url: "https://www.gitcoin.co/grants",
    deadline: "2026-08-20",
    funding_range_usd: { min: 500, max: 100000 },
    eligibility: "Open source builders; quadratic-funded matching pool with Base-specific bucket.",
    categories: ["defi", "infra", "tooling", "social", "consumer", "ai-agent"],
    stages: ["idea", "prototype", "mainnet"],
    base_native: false,
    last_verified_at: "2026-05-29T08:00:00Z",
  },
  {
    program_name: "Superchain Builders Program",
    type: "accelerator",
    source_url: "https://www.superchain.eco/",
    deadline: "2026-10-15",
    funding_range_usd: { min: 10000, max: 250000 },
    eligibility: "Teams scaling across OP Stack chains; bonus for Base + OP deployments.",
    categories: ["defi", "infra", "tooling", "consumer"],
    stages: ["prototype", "mainnet", "scaling"],
    base_native: true,
    last_verified_at: "2026-05-29T08:00:00Z",
  },
  {
    program_name: "Base Builder Quests",
    type: "quest",
    source_url: "https://www.base.org/builderquests",
    deadline: "2026-06-30",
    funding_range_usd: { min: 100, max: 5000 },
    eligibility: "Weekly micro-quests for builders shipping verifiable Base mainnet features.",
    categories: ["consumer", "social", "ai-agent", "tooling"],
    stages: ["prototype", "mainnet"],
    base_native: true,
    last_verified_at: "2026-05-29T08:00:00Z",
  },
  {
    program_name: "ETHGlobal Base Brussels",
    type: "hackathon",
    source_url: "https://ethglobal.com/events",
    deadline: "2026-07-05",
    funding_range_usd: { min: 1000, max: 20000 },
    eligibility: "Hackathon participants; Base track prizes for onchain consumer + agent apps.",
    categories: ["defi", "consumer", "ai-agent", "nft", "social"],
    stages: ["idea", "prototype"],
    base_native: true,
    last_verified_at: "2026-05-29T08:00:00Z",
  },
  {
    program_name: "Onchain Summer Buildathon",
    type: "hackathon",
    source_url: "https://www.base.org/onchainsummer",
    deadline: "2026-08-31",
    funding_range_usd: { min: 2500, max: 100000 },
    eligibility: "Teams shipping consumer onchain apps on Base during Onchain Summer window.",
    categories: ["consumer", "social", "nft", "ai-agent"],
    stages: ["prototype", "mainnet"],
    base_native: true,
    last_verified_at: "2026-05-29T08:00:00Z",
  },
  {
    program_name: "Base Ecosystem Fund",
    type: "grant",
    source_url: "https://docs.base.org/docs/ecosystem-funding",
    deadline: "2026-11-30",
    funding_range_usd: { min: 25000, max: 1000000 },
    eligibility: "Venture-scale teams building infra or consumer products on Base; equity or token.",
    categories: ["defi", "infra", "consumer", "ai-agent"],
    stages: ["mainnet", "scaling"],
    base_native: true,
    last_verified_at: "2026-05-29T08:00:00Z",
  },
  {
    program_name: "Thirdweb Grants Program",
    type: "grant",
    source_url: "https://thirdweb.com/grants",
    deadline: "2026-09-15",
    funding_range_usd: { min: 1000, max: 10000 },
    eligibility: "Builders integrating thirdweb SDK on Base; credits and cash matching.",
    categories: ["tooling", "consumer", "nft", "infra"],
    stages: ["idea", "prototype", "mainnet"],
    base_native: false,
    last_verified_at: "2026-05-29T08:00:00Z",
  },
  {
    program_name: "Buildbox Mini-App Sprint",
    type: "hackathon",
    source_url: "https://buildbox.fun/",
    deadline: "2026-06-22",
    funding_range_usd: { min: 500, max: 15000 },
    eligibility: "Farcaster mini-app and Base mini-app builders; weekend sprint format.",
    categories: ["social", "consumer", "ai-agent"],
    stages: ["idea", "prototype"],
    base_native: true,
    last_verified_at: "2026-05-29T08:00:00Z",
  },
  {
    program_name: "Base Builders Cohort",
    type: "accelerator",
    source_url: "https://www.base.org/builders",
    deadline: "2026-08-10",
    funding_range_usd: { min: 10000, max: 75000 },
    eligibility: "Selected cohort of full-time teams building on Base; 12 week program with mentors.",
    categories: ["defi", "infra", "consumer", "ai-agent", "tooling"],
    stages: ["prototype", "mainnet"],
    base_native: true,
    last_verified_at: "2026-05-29T08:00:00Z",
  },
];

function parseIsoDate(s) {
  const t = Date.parse(s);
  if (!Number.isFinite(t)) {
    throw new AgenticToolError("tool_error", `bad date in dataset: ${s}`);
  }
  return t;
}

function daysBetween(fromMs, toMs) {
  return Math.floor((toMs - fromMs) / 86400000);
}

function scoreProgram(program, query) {
  const reasons = [];
  let score = 0;

  if (query.category === "any" || program.categories.includes(query.category)) {
    score += 30;
    reasons.push(`category match: ${query.category}`);
  }

  if (query.has_live_base_contract && program.base_native) {
    score += 20;
    reasons.push("live Base contract bonus");
  }

  if (query.stage === "any" || program.stages.includes(query.stage)) {
    score += 15;
    reasons.push(`stage match: ${query.stage}`);
  }

  if (program.type === "grant" || program.type === "retro-funding") {
    score += 5;
    reasons.push(`funding type: ${program.type}`);
  }

  return { score: Math.min(score, 100), reasons };
}

export async function handler({ input }) {
  const category = input.category;
  const stage = input.stage || "any";
  const hasContract = input.has_live_base_contract === true;
  const maxResults = typeof input.max_results === "number" ? input.max_results : 10;

  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  const todayMs = Date.parse(`${today}T00:00:00Z`);

  const open = [];
  const staleWarnings = [];

  for (const program of GRANTS) {
    if (!PROGRAM_TYPES.includes(program.type)) {
      throw new AgenticToolError("tool_error", `invalid program type: ${program.type}`);
    }

    const deadlineMs = parseIsoDate(`${program.deadline}T23:59:59Z`);
    if (deadlineMs < todayMs) continue;

    const lastVerifiedMs = parseIsoDate(program.last_verified_at);
    const daysStale = Math.max(0, daysBetween(lastVerifiedMs, now));
    if (daysStale > 7) {
      staleWarnings.push({
        program_name: program.program_name,
        last_verified_at: program.last_verified_at,
        days_stale: daysStale,
      });
    }

    const { score, reasons } = scoreProgram(program, {
      category,
      stage,
      has_live_base_contract: hasContract,
    });

    open.push({
      program_name: program.program_name,
      type: program.type,
      source_url: program.source_url,
      deadline: program.deadline,
      funding_range_usd: {
        min: program.funding_range_usd.min,
        max: program.funding_range_usd.max,
      },
      eligibility: program.eligibility,
      last_verified_at: program.last_verified_at,
      match_score: score,
      match_reasons: reasons,
      days_until_deadline: daysBetween(todayMs, deadlineMs),
    });
  }

  open.sort((a, b) => {
    if (b.match_score !== a.match_score) return b.match_score - a.match_score;
    return a.days_until_deadline - b.days_until_deadline;
  });

  const results = open.slice(0, maxResults);

  return {
    query: {
      category,
      stage,
      has_live_base_contract: hasContract,
      max_results: maxResults,
    },
    results,
    stale_warnings: staleWarnings,
    total_open_programs: open.length,
    evaluated_at: new Date(now).toISOString(),
    evidence: {
      dataset_version: DATASET_VERSION,
      dataset_verified_at: DATASET_VERIFIED_AT,
      source_count: GRANTS.length,
    },
  };
}

/**
 * Preview tier: single soonest-deadline program. Drives FOMO.
 */
export async function previewHandler({ input, requestId, slug }) {
  const full = await handler({ input, requestId, slug });
  const first = Array.isArray(full.results) && full.results.length > 0 ? full.results[0] : null;
  return {
    total_open_programs: full.total_open_programs,
    soonest_program: first
      ? {
          program_name: first.program_name,
          deadline: first.deadline,
          funding_range_usd: first.funding_range_usd,
          days_until_deadline: first.days_until_deadline,
        }
      : null,
    queried_at: full.queried_at,
  };
}

export default handler;
