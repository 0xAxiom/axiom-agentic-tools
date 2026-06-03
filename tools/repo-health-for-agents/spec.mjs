export const spec = {
  slug: "repo-health-for-agents",
  name: "Repo Health Auditor",
  version: "2.0.0",
  category: "agent-builder-tooling",
  description:
    "Comprehensive GitHub repository health audit. Scores repos 0-100 across 8 categories: activity, community, maintenance, contributors, security (via OpenSSF Scorecard), CI/CD, documentation, and popularity. Returns letter grade, per-category scores, 20+ individual checks with evidence, and prioritized recommendations sorted by impact. All checks run via GitHub API — no clone required. Free: 50 calls/IP/day.",
  agentReadableSummary:
    "Audit any GitHub repo for health: activity, community, maintenance, contributors, security, CI/CD, docs, popularity. Returns 0-100 score with grade and actionable fixes.",
  priceUsd: 0,
  x402: {
    network: "base",
    asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    payTo: "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5",
    maxTimeoutSeconds: 60,
  },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["repo"],
    properties: {
      repo: {
        type: "string",
        pattern: "^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$",
        minLength: 3,
        maxLength: 140,
        description: "GitHub owner/name (e.g. vercel/next.js)",
      },
    },
  },
  outputSchema: {
    type: "object",
    required: [
      "repo", "default_branch", "overall_score", "grade",
      "category_scores", "checks", "recommendations",
      "metadata", "evaluated_at",
    ],
    properties: {
      repo: { type: "string" },
      default_branch: { type: "string" },
      overall_score: { type: "integer", minimum: 0, maximum: 100 },
      grade: { type: "string", enum: ["A+", "A", "B+", "B", "C", "D", "F"] },
      category_scores: {
        type: "object",
        properties: {
          activity: { type: "number" },
          community: { type: "number" },
          maintenance: { type: "number" },
          contributors: { type: "number" },
          security: { type: "number" },
          ci_cd: { type: "number" },
          documentation: { type: "number" },
          popularity: { type: "number" },
        },
      },
      checks: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            category: { type: "string" },
            passed: { type: "boolean" },
            score: { type: "integer" },
            max_score: { type: "integer" },
            evidence: { type: "string" },
          },
        },
      },
      recommendations: {
        type: "array",
        items: {
          type: "object",
          properties: {
            check_id: { type: "string" },
            category: { type: "string" },
            potential_lift: { type: "integer" },
            action: { type: "string" },
            current: { type: "string" },
          },
        },
      },
      metadata: {
        type: "object",
        properties: {
          stars: { type: "integer" },
          forks: { type: "integer" },
          open_issues: { type: "integer" },
          language: { type: ["string", "null"] },
          created: { type: "string" },
          last_push: { type: "string" },
          age_days: { type: "integer" },
          license: { type: ["string", "null"] },
          archived: { type: "boolean" },
          contributors: { type: "integer" },
          bus_factor: { type: "integer" },
        },
      },
      scorecard_detail: {
        type: ["array", "null"],
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            score: { type: "integer" },
            reason: { type: "string" },
          },
        },
      },
      evaluated_at: { type: "string", format: "date-time" },
    },
  },
  tags: [
    "github", "repo", "audit", "health", "scorecard", "security",
    "ci-cd", "documentation", "contributors", "maintenance",
    "open-source", "developer-tools",
  ],
  latencySlaMs: 15000,
  freshness: { mode: "live" },
  trustSignals: {
    evidenceFieldRequired: true,
    dataSources: [
      "https://api.github.com",
      "https://api.securityscorecards.dev",
    ],
  },
  marketplace: {
    bazaar: { discoverable: false },
    agenticMarket: { eligible: false },
    freeTier: { enabled: true, limit: 50, windowSeconds: 86400 },
  },
  owner: {
    name: "Axiom",
    wallet: "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5",
  },
  supportUrl: "https://github.com/0xAxiom/axiom-agentic-tools/issues",
  examples: [
    {
      input: { repo: "vercel/next.js" },
      output: {
        repo: "vercel/next.js",
        default_branch: "canary",
        overall_score: 70,
        grade: "B+",
        category_scores: {
          activity: 13, community: 14, maintenance: 11, contributors: 1,
          security: 6, ci_cd: 10, documentation: 10, popularity: 5,
        },
        checks: [
          { id: "last-commit-recency", category: "activity", passed: true, score: 8, max_score: 8, evidence: "Last push 0d ago" },
        ],
        recommendations: [
          { check_id: "ossf-scorecard", category: "security", potential_lift: 10, action: "Improve OpenSSF Scorecard", current: "OpenSSF Scorecard: 4.2/10" },
        ],
        metadata: {
          stars: 131000, forks: 27900, open_issues: 4004, language: "JavaScript",
          created: "2016-10-05T23:32:51Z", last_push: "2026-06-03T02:43:09Z",
          age_days: 3528, license: "MIT", archived: false, contributors: 30, bus_factor: 3,
        },
        scorecard_detail: null,
        evaluated_at: "2026-06-03T03:00:00Z",
      },
    },
  ],
};

export default spec;
