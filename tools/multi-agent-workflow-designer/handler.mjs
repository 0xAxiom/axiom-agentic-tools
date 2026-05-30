/**
 * multi-agent-workflow-designer handler — keyword-matches goal to bundled catalog,
 * sequences by data dependency into a DAG, prunes to budget, emits executable plan.
 * Source of truth: TOOL_CATALOG constant below (MVP; refresh by editing).
 * Freshness: static.
 */

import { AgenticToolError } from "../../api/_lib/errors.mjs";

/**
 * SOURCES (per-entry endpoint URLs verified against deployed projects + public docs):
 *   - https://www.clawbots.org/api/tools/manifest                       (Axiom x402 lane)
 *   - https://github.com/0xAxiom/axiom-tools                                  (lane repo)
 *   - https://github.com/0xAxiom/normies-tools                                (normie-identity)
 *   - https://github.com/0xAxiom/opensea-tools                                (collection-stats)
 *   - https://docs.reservoir.tools/reference/getordersasksv5                  (Reservoir REST fallback)
 *   - https://docs.basescan.org/api-endpoints/accounts                        (Etherscan-compatible)
 *   - https://docs.cdp.coinbase.com/x402                                      (x402 protocol)
 *
 * Catalog version is bumped whenever any entry is added/removed/repriced.
 */
const CATALOG_VERSION = "2026-05-29-r1";

const TOOL_CATALOG = Object.freeze([
  {
    slug: "gas-oracle",
    url: "https://www.clawbots.org/api/tools/gas-oracle",
    protocol: "x402",
    category: "gas",
    price_usd: 0.01,
    latency_ms: 800,
    inputs_summary: { network: "string" },
    keywords: ["gas", "fee", "gwei", "basefee", "network", "congestion"],
    requires: [],
  },
  {
    slug: "contract-safety-scanner",
    url: "https://www.clawbots.org/api/tools/contract-safety-scanner",
    protocol: "x402",
    category: "safety",
    price_usd: 0.25,
    latency_ms: 2500,
    inputs_summary: { address: "0x..." },
    keywords: ["safety", "safe", "rug", "honeypot", "contract", "verify", "audit", "scam"],
    requires: [],
  },
  {
    slug: "collection-stats",
    url: "https://www.clawbots.org/api/tools/collection-stats",
    protocol: "x402",
    category: "nft-market",
    price_usd: 0.05,
    latency_ms: 1200,
    inputs_summary: { collection: "0x..." },
    keywords: ["collection", "stats", "floor", "volume", "nft", "opensea"],
    requires: [],
  },
  {
    slug: "sweep-quote",
    url: "https://www.clawbots.org/api/tools/sweep-quote",
    protocol: "x402",
    category: "nft-market",
    price_usd: 0.1,
    latency_ms: 1500,
    inputs_summary: { collection: "0x...", size: "integer" },
    keywords: ["sweep", "floor", "buy", "nft", "quote", "lot"],
    requires: ["safety"],
  },
  {
    slug: "nft-collection-intel",
    url: "https://www.clawbots.org/api/tools/nft-collection-intel",
    protocol: "x402",
    category: "nft-market",
    price_usd: 0.15,
    latency_ms: 1800,
    inputs_summary: { collection: "0x..." },
    keywords: ["intel", "collection", "holders", "rarity", "analytics", "nft"],
    requires: [],
  },
  {
    slug: "wallet-risk-score",
    url: "https://www.clawbots.org/api/tools/wallet-risk-score",
    protocol: "x402",
    category: "wallet-risk",
    price_usd: 0.08,
    latency_ms: 1400,
    inputs_summary: { wallet: "0x..." },
    keywords: ["wallet", "risk", "score", "sanctions", "counterparty", "address"],
    requires: [],
  },
  {
    slug: "token-due-diligence",
    url: "https://www.clawbots.org/api/tools/token-due-diligence",
    protocol: "x402",
    category: "token-due-diligence",
    price_usd: 0.2,
    latency_ms: 2200,
    inputs_summary: { token: "0x..." },
    keywords: ["token", "due", "diligence", "dd", "lp", "liquidity", "tax", "erc20"],
    requires: [],
  },
  {
    slug: "ens-resolver",
    url: "https://www.clawbots.org/api/tools/ens-resolver",
    protocol: "x402",
    category: "identity",
    price_usd: 0.01,
    latency_ms: 600,
    inputs_summary: { name: "string" },
    keywords: ["ens", "name", "resolve", "identity", "basename"],
    requires: [],
  },
  {
    slug: "axiom-burn-stats",
    url: "https://www.clawbots.org/api/tools/axiom-burn-stats",
    protocol: "x402",
    category: "tokenomics",
    price_usd: 0.02,
    latency_ms: 700,
    inputs_summary: {},
    keywords: ["axiom", "burn", "supply", "tokenomics", "stats"],
    requires: [],
  },
  {
    slug: "normie-identity",
    url: "https://normies-tools.vercel.app/api/normie-identity",
    protocol: "x402",
    category: "identity",
    price_usd: 0.03,
    latency_ms: 900,
    inputs_summary: { handle: "string" },
    keywords: ["normie", "identity", "handle", "social", "farcaster", "twitter"],
    requires: [],
  },
  {
    slug: "axiom-narrative-pulse",
    url: "https://www.clawbots.org/api/tools/axiom-narrative-pulse",
    protocol: "x402",
    category: "narrative",
    price_usd: 0.05,
    latency_ms: 1100,
    inputs_summary: { topic: "string" },
    keywords: ["narrative", "pulse", "trend", "topic", "story"],
    requires: [],
  },
  {
    slug: "axiom-influence-impact",
    url: "https://www.clawbots.org/api/tools/axiom-influence-impact",
    protocol: "x402",
    category: "influence",
    price_usd: 0.07,
    latency_ms: 1300,
    inputs_summary: { handle: "string" },
    keywords: ["influence", "impact", "engagement", "reach"],
    requires: [],
  },
  {
    slug: "portfolio-rebalance-advisor",
    url: "https://www.clawbots.org/api/tools/portfolio-rebalance-advisor",
    protocol: "x402",
    category: "portfolio",
    price_usd: 0.3,
    latency_ms: 2800,
    inputs_summary: { wallet: "0x...", target_allocation: "object" },
    keywords: ["portfolio", "rebalance", "allocation", "risk", "advisor"],
    requires: [],
  },
  {
    slug: "reservoir-orders",
    url: "https://api.reservoir.tools/orders/asks/v5",
    protocol: "rest",
    category: "indexer",
    price_usd: 0,
    latency_ms: 1200,
    inputs_summary: { collection: "0x..." },
    keywords: ["reservoir", "orders", "asks", "indexer", "nft", "floor"],
    requires: [],
  },
  {
    slug: "etherscan-account",
    url: "https://api.basescan.org/api?module=account&action=txlist",
    protocol: "rest",
    category: "block-explorer",
    price_usd: 0,
    latency_ms: 1000,
    inputs_summary: { address: "0x..." },
    keywords: ["etherscan", "basescan", "txlist", "history", "explorer"],
    requires: [],
  },
]);

const CATEGORY_ENUM = new Set([
  "gas",
  "safety",
  "nft-market",
  "wallet-risk",
  "token-due-diligence",
  "identity",
  "narrative",
  "influence",
  "portfolio",
  "tokenomics",
  "indexer",
  "block-explorer",
]);

const PROTOCOL_ENUM = new Set(["x402", "mcp", "a2a", "rest"]);

const BUDGET_STATUS_ENUM = new Set([
  "under_budget",
  "no_budget_specified",
  "pruned_to_budget",
  "over_budget_unprunable",
]);

const CATEGORY_DEPENDENCIES = Object.freeze({
  "nft-market": ["gas", "safety"],
  "token-due-diligence": ["safety"],
  "portfolio": ["wallet-risk"],
  "safety": [],
  "gas": [],
});

const FALLBACK_MAP = Object.freeze({
  "sweep-quote": "reservoir-orders",
  "nft-collection-intel": "reservoir-orders",
  "collection-stats": "reservoir-orders",
  "wallet-risk-score": "etherscan-account",
  "contract-safety-scanner": "etherscan-account",
});

function extractKeywords(goal) {
  const lower = goal.toLowerCase();
  const matched = new Set();
  for (const entry of TOOL_CATALOG) {
    for (const kw of entry.keywords) {
      if (lower.includes(kw)) matched.add(kw);
    }
  }
  return Array.from(matched).slice(0, 32);
}

function scoreEntry(entry, matchedKeywords, preferredProtocols) {
  let score = 0;
  for (const kw of entry.keywords) {
    if (matchedKeywords.includes(kw)) score += 2;
  }
  if (preferredProtocols.length > 0 && preferredProtocols.includes(entry.protocol)) score += 3;
  if (preferredProtocols.length > 0 && !preferredProtocols.includes(entry.protocol)) score -= 5;
  return score;
}

function selectCatalogEntries(matchedKeywords, preferredProtocols, maxSteps) {
  const scored = TOOL_CATALOG
    .map((entry) => ({ entry, score: scoreEntry(entry, matchedKeywords, preferredProtocols) }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);

  const seenCategory = new Set();
  const selected = [];
  for (const { entry } of scored) {
    if (selected.length >= maxSteps) break;
    if (seenCategory.has(entry.category)) continue;
    seenCategory.add(entry.category);
    selected.push(entry);
  }
  return selected;
}

function injectRequiredDependencies(selected, maxSteps) {
  const categories = new Set(selected.map((e) => e.category));
  const result = [...selected];
  for (const entry of selected) {
    const deps = CATEGORY_DEPENDENCIES[entry.category] || [];
    for (const requiredCat of deps) {
      if (categories.has(requiredCat)) continue;
      if (result.length >= maxSteps) break;
      const candidate = TOOL_CATALOG.find(
        (c) => c.category === requiredCat && c.protocol !== "rest"
      );
      if (candidate) {
        result.push(candidate);
        categories.add(requiredCat);
      }
    }
  }
  return result;
}

function orderByDependency(entries) {
  const categoryOrder = [
    "gas",
    "safety",
    "wallet-risk",
    "token-due-diligence",
    "identity",
    "tokenomics",
    "narrative",
    "influence",
    "indexer",
    "block-explorer",
    "nft-market",
    "portfolio",
  ];
  return [...entries].sort((a, b) => {
    const ai = categoryOrder.indexOf(a.category);
    const bi = categoryOrder.indexOf(b.category);
    return ai - bi;
  });
}

function buildSteps(ordered) {
  const categoryToStepId = new Map();
  const steps = [];
  ordered.forEach((entry, idx) => {
    const stepId = `s${idx + 1}`;
    const depCategories = CATEGORY_DEPENDENCIES[entry.category] || [];
    const dependsOn = depCategories
      .map((c) => categoryToStepId.get(c))
      .filter(Boolean);
    categoryToStepId.set(entry.category, stepId);

    if (!CATEGORY_ENUM.has(entry.category)) {
      throw new AgenticToolError("tool_error", `catalog category ${entry.category} not in output enum`);
    }
    if (!PROTOCOL_ENUM.has(entry.protocol)) {
      throw new AgenticToolError("tool_error", `catalog protocol ${entry.protocol} not in output enum`);
    }

    steps.push({
      step_id: stepId,
      tool_slug: entry.slug,
      tool_url: entry.url,
      protocol: entry.protocol,
      category: entry.category,
      inputs: { ...entry.inputs_summary },
      depends_on: dependsOn,
      cost_usd: entry.price_usd,
      latency_ms: entry.latency_ms,
      rationale: rationaleFor(entry),
    });
  });
  return steps;
}

function rationaleFor(entry) {
  const map = {
    "gas": "Read base gas before any onchain commit so the plan can abort if fees spike.",
    "safety": "Screen the target contract for rug or honeypot signatures before risking capital.",
    "wallet-risk": "Score the counterparty wallet for sanctions or risky activity.",
    "token-due-diligence": "Pull liquidity, tax, and ownership facts on the ERC20 before any swap.",
    "identity": "Resolve the identity handle to its canonical onchain address.",
    "tokenomics": "Pull live supply and burn stats to inform sizing.",
    "narrative": "Snapshot current narrative pulse for the topic to decide on timing.",
    "influence": "Measure the actor's reach and engagement to weight the signal.",
    "indexer": "Pull market orders from a public indexer as primary or fallback data.",
    "block-explorer": "Pull transaction history from the public block explorer.",
    "nft-market": "Price the NFT action after gas and safety preconditions clear.",
    "portfolio": "Compute the rebalance plan once wallet risk has been scored.",
  };
  return map[entry.category] || "Execute this tool to advance the goal.";
}

function buildFallbacks(steps) {
  const fallbacks = [];
  for (const step of steps) {
    const fallbackSlug = FALLBACK_MAP[step.tool_slug];
    if (!fallbackSlug) continue;
    const entry = TOOL_CATALOG.find((c) => c.slug === fallbackSlug);
    if (!entry) continue;
    fallbacks.push({
      for_step: step.step_id,
      tool_slug: entry.slug,
      tool_url: entry.url,
      protocol: entry.protocol,
      reason: `Public ${entry.protocol} fallback if ${step.tool_slug} is degraded or rate-limited.`,
    });
  }
  return fallbacks;
}

function pruneToBudget(steps, budgetUsd) {
  if (typeof budgetUsd !== "number") return { steps, status: "no_budget_specified" };
  const total = steps.reduce((sum, s) => sum + s.cost_usd, 0);
  if (total <= budgetUsd) return { steps, status: "under_budget" };

  const keepCategories = new Set(["gas", "safety"]);
  const required = steps.filter((s) => keepCategories.has(s.category));
  const optional = steps
    .filter((s) => !keepCategories.has(s.category))
    .sort((a, b) => a.cost_usd - b.cost_usd);

  const requiredCost = required.reduce((sum, s) => sum + s.cost_usd, 0);
  if (requiredCost > budgetUsd) {
    return { steps, status: "over_budget_unprunable" };
  }

  const pruned = [...required];
  let runningCost = requiredCost;
  for (const step of optional) {
    if (runningCost + step.cost_usd <= budgetUsd) {
      pruned.push(step);
      runningCost += step.cost_usd;
    }
  }

  const prunedIds = new Set(pruned.map((s) => s.step_id));
  const finalSteps = pruned.map((s) => ({
    ...s,
    depends_on: s.depends_on.filter((d) => prunedIds.has(d)),
  }));

  return { steps: finalSteps, status: "pruned_to_budget" };
}

function reassignStepIds(steps) {
  const oldToNew = new Map();
  steps.forEach((s, idx) => oldToNew.set(s.step_id, `s${idx + 1}`));
  return steps.map((s, idx) => ({
    ...s,
    step_id: `s${idx + 1}`,
    depends_on: s.depends_on.map((d) => oldToNew.get(d)).filter(Boolean),
  }));
}

function buildExecutablePlan(steps, format) {
  if (format === "shell-curl") {
    const lines = steps.map((s) => {
      const inputJson = JSON.stringify(s.inputs).replace(/'/g, "'\\''");
      return `curl -sS -X POST '${s.tool_url}' -H 'Content-Type: application/json' -d '${inputJson}'`;
    });
    return { format, payload: lines.join(" && \\\n") };
  }
  const tasks = steps.map((s) => ({
    id: s.step_id,
    tool: s.tool_slug,
    url: s.tool_url,
    protocol: s.protocol,
    inputs: s.inputs,
    after: s.depends_on,
  }));
  const rpc = {
    jsonrpc: "2.0",
    id: 1,
    method: "tasks/send",
    params: { task: "agentic-workflow", steps: tasks },
  };
  return { format, payload: JSON.stringify(rpc) };
}

function assertDag(steps) {
  const ids = new Set(steps.map((s) => s.step_id));
  for (const s of steps) {
    for (const d of s.depends_on) {
      if (!ids.has(d)) {
        throw new AgenticToolError("tool_error", `dangling dependency ${d} in ${s.step_id}`);
      }
    }
  }
  const indegree = new Map(steps.map((s) => [s.step_id, s.depends_on.length]));
  const adjacency = new Map(steps.map((s) => [s.step_id, []]));
  for (const s of steps) {
    for (const d of s.depends_on) {
      adjacency.get(d).push(s.step_id);
    }
  }
  const queue = steps.filter((s) => s.depends_on.length === 0).map((s) => s.step_id);
  let visited = 0;
  while (queue.length > 0) {
    const node = queue.shift();
    visited += 1;
    for (const next of adjacency.get(node) || []) {
      indegree.set(next, indegree.get(next) - 1);
      if (indegree.get(next) === 0) queue.push(next);
    }
  }
  if (visited !== steps.length) {
    throw new AgenticToolError("tool_error", "generated plan is not a DAG");
  }
}

export async function handler({ input }) {
  const goal = typeof input.goal === "string" ? input.goal.trim() : "";
  if (goal.length < 8) {
    throw new AgenticToolError("bad_input", "goal must be at least 8 chars");
  }
  const budgetUsd = typeof input.budget_usd === "number" ? input.budget_usd : undefined;
  const maxSteps = Number.isInteger(input.max_steps) ? input.max_steps : 6;
  const outputFormat = input.output_format === "shell-curl" ? "shell-curl" : "a2a-json-rpc";
  const preferredProtocols = Array.isArray(input.preferred_protocols) ? input.preferred_protocols : [];

  const matchedKeywords = extractKeywords(goal);
  if (matchedKeywords.length === 0) {
    throw new AgenticToolError(
      "bad_input",
      "goal did not match any catalog keyword; rephrase with one of: gas, safety, nft, collection, sweep, token, wallet, identity, ens, portfolio, narrative, influence"
    );
  }

  const initialSelection = selectCatalogEntries(matchedKeywords, preferredProtocols, maxSteps);
  if (initialSelection.length === 0) {
    throw new AgenticToolError(
      "bad_input",
      "no catalog entries matched the goal and preferred_protocols filter"
    );
  }
  const withDeps = injectRequiredDependencies(initialSelection, maxSteps);
  const ordered = orderByDependency(withDeps).slice(0, maxSteps);
  const rawSteps = buildSteps(ordered);

  const { steps: budgetedSteps, status: budgetStatus } = pruneToBudget(rawSteps, budgetUsd);
  if (!BUDGET_STATUS_ENUM.has(budgetStatus)) {
    throw new AgenticToolError("tool_error", `invalid budget status ${budgetStatus}`);
  }

  if (budgetedSteps.length === 0) {
    throw new AgenticToolError("bad_input", "no steps remain after budget pruning");
  }

  const finalSteps = reassignStepIds(budgetedSteps);
  assertDag(finalSteps);

  const fallbacks = buildFallbacks(finalSteps);
  const executablePlan = buildExecutablePlan(finalSteps, outputFormat);

  const totalCost = Number(finalSteps.reduce((sum, s) => sum + s.cost_usd, 0).toFixed(4));
  const totalLatency = finalSteps.reduce((sum, s) => sum + s.latency_ms, 0);

  return {
    goal,
    steps: finalSteps,
    total_cost_usd: totalCost,
    total_latency_ms_estimate: totalLatency,
    fallbacks,
    executable_plan: executablePlan,
    output_format: outputFormat,
    budget_status: budgetStatus,
    evidence: {
      catalog_version: CATALOG_VERSION,
      catalog_entries_considered: TOOL_CATALOG.length,
      matched_keywords: matchedKeywords,
    },
    generated_at: new Date().toISOString(),
  };
}

/**
 * Preview tier: step count + total cost estimate only, no DAG.
 * Lets buyer budget before paying.
 */
export async function previewHandler({ input, requestId, slug }) {
  const full = await handler({ input, requestId, slug });
  return {
    step_count: Array.isArray(full.workflow) ? full.workflow.length : 0,
    total_estimated_cost_usd: full.total_estimated_cost_usd,
    total_estimated_latency_seconds: full.total_estimated_latency_seconds,
    budget_status: full.budget_status,
  };
}

export default handler;
