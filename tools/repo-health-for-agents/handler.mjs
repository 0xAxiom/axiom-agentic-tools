/**
 * repo-health-for-agents handler: comprehensive GitHub repo audit via
 * GitHub REST API + OpenSSF Scorecard API. No clone required.
 *
 * 8 categories, ~25 checks, 0-100 score with actionable recommendations.
 *
 * Data sources:
 *   - GitHub REST API: repo metadata, community profile, statistics,
 *     languages, workflows, releases, contributors
 *   - OpenSSF Scorecard API: security posture (when available)
 */

import { AgenticToolError } from "../../api/_lib/errors.mjs";

const UA = "axiom-agentic-tools/repo-health (+https://github.com/0xAxiom/axiom-agentic-tools)";

async function ghFetch(path, opts = {}) {
  const url = path.startsWith("http") ? path : `https://api.github.com${path}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeout || 8000);
  try {
    const res = await globalThis.fetch(url, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": UA,
        Accept: opts.accept || "application/vnd.github+json",
        ...(opts.headers || {}),
      },
    });
    if (res.status === 403 || res.status === 429) {
      throw new AgenticToolError("upstream_rejected", `GitHub API ${res.status} on ${path}`);
    }
    if (!res.ok) return null;
    if (opts.accept === "application/vnd.github.raw") return res.text();
    return res.json();
  } catch (e) {
    if (e instanceof AgenticToolError) throw e;
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchScorecard(repo) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    const res = await globalThis.fetch(
      `https://api.securityscorecards.dev/projects/github.com/${repo}`,
      { signal: ctrl.signal, headers: { "User-Agent": UA } },
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

function daysBetween(dateStr) {
  if (!dateStr) return Infinity;
  const d = new Date(dateStr);
  if (isNaN(d)) return Infinity;
  return Math.floor((Date.now() - d.getTime()) / 86400000);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, Math.round(v)));
}

export async function handler({ input }) {
  const repo = String(input.repo).trim();
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
    throw new AgenticToolError("bad_input", "repo must be owner/name");
  }

  // Fan out all API calls in parallel
  const [meta, community, contributors, commitActivity, releases, languages, scorecard] =
    await Promise.all([
      ghFetch(`/repos/${repo}`),
      ghFetch(`/repos/${repo}/community/profile`),
      ghFetch(`/repos/${repo}/stats/contributors`),
      ghFetch(`/repos/${repo}/stats/commit_activity`),
      ghFetch(`/repos/${repo}/releases?per_page=10`),
      ghFetch(`/repos/${repo}/languages`),
      fetchScorecard(repo),
    ]);

  if (!meta) {
    throw new AgenticToolError("upstream_unavailable", `Could not fetch repo metadata for ${repo}`);
  }

  // Secondary calls that depend on meta
  const defaultBranch = meta.default_branch || "main";
  const [workflows, readme] = await Promise.all([
    ghFetch(`/repos/${repo}/actions/workflows?per_page=10`),
    ghFetch(`/repos/${repo}/readme`, { accept: "application/vnd.github.raw" }),
  ]);

  const checks = [];
  const now = new Date().toISOString();

  // ─── ACTIVITY (20 points) ──────────────────────────────────────────
  const lastPushDays = daysBetween(meta.pushed_at);
  const lastPushScore = lastPushDays <= 7 ? 8 : lastPushDays <= 30 ? 6 : lastPushDays <= 90 ? 3 : lastPushDays <= 365 ? 1 : 0;
  checks.push({
    id: "last-commit-recency",
    category: "activity",
    passed: lastPushDays <= 90,
    score: lastPushScore,
    maxScore: 8,
    evidence: `Last push ${lastPushDays}d ago (${meta.pushed_at || "unknown"})`,
  });

  let recentCommits = 0;
  if (Array.isArray(commitActivity)) {
    const last4 = commitActivity.slice(-4);
    recentCommits = last4.reduce((s, w) => s + (w?.total || 0), 0);
  }
  const commitFreqScore = recentCommits >= 20 ? 7 : recentCommits >= 10 ? 5 : recentCommits >= 3 ? 3 : recentCommits >= 1 ? 1 : 0;
  checks.push({
    id: "commit-frequency-30d",
    category: "activity",
    passed: recentCommits >= 3,
    score: commitFreqScore,
    maxScore: 7,
    evidence: `${recentCommits} commits in last 30 days`,
  });

  const releasesArr = Array.isArray(releases) ? releases : [];
  const latestRelease = releasesArr[0];
  const releaseDays = latestRelease ? daysBetween(latestRelease.published_at || latestRelease.created_at) : Infinity;
  const releaseScore = releaseDays <= 30 ? 5 : releaseDays <= 90 ? 3 : releaseDays <= 365 ? 1 : 0;
  checks.push({
    id: "release-cadence",
    category: "activity",
    passed: releaseDays <= 180,
    score: releaseScore,
    maxScore: 5,
    evidence: latestRelease ? `Latest release ${releaseDays}d ago (${latestRelease.tag_name})` : "No releases found",
  });

  // ─── COMMUNITY (15 points) ─────────────────────────────────────────
  const healthPct = community?.health_percentage || 0;
  const communityHealthScore = clamp(healthPct / 100 * 5, 0, 5);
  checks.push({
    id: "community-profile",
    category: "community",
    passed: healthPct >= 60,
    score: communityHealthScore,
    maxScore: 5,
    evidence: `GitHub community health: ${healthPct}%`,
  });

  const hasReadme = Boolean(community?.files?.readme || readme);
  checks.push({
    id: "has-readme",
    category: "community",
    passed: hasReadme,
    score: hasReadme ? 3 : 0,
    maxScore: 3,
    evidence: hasReadme ? "README present" : "No README found",
  });

  const hasLicense = Boolean(meta.license?.spdx_id && meta.license.spdx_id !== "NOASSERTION");
  checks.push({
    id: "has-license",
    category: "community",
    passed: hasLicense,
    score: hasLicense ? 3 : 0,
    maxScore: 3,
    evidence: hasLicense ? `License: ${meta.license.spdx_id}` : "No license detected",
  });

  const hasContributing = Boolean(community?.files?.contributing);
  const hasCodeOfConduct = Boolean(community?.files?.code_of_conduct);
  const communityDocsScore = (hasContributing ? 2 : 0) + (hasCodeOfConduct ? 2 : 0);
  checks.push({
    id: "community-docs",
    category: "community",
    passed: hasContributing || hasCodeOfConduct,
    score: communityDocsScore,
    maxScore: 4,
    evidence: `CONTRIBUTING: ${hasContributing ? "yes" : "no"}, CODE_OF_CONDUCT: ${hasCodeOfConduct ? "yes" : "no"}`,
  });

  // ─── MAINTENANCE (15 points) ───────────────────────────────────────
  const openIssues = meta.open_issues_count || 0;
  const totalSizeProxy = (meta.stargazers_count || 0) + (meta.forks_count || 0);
  const issueRatio = totalSizeProxy > 0 ? openIssues / totalSizeProxy : openIssues;
  const issueScore = openIssues === 0 ? 5 : issueRatio < 0.5 ? 4 : issueRatio < 2 ? 2 : 0;
  checks.push({
    id: "open-issue-ratio",
    category: "maintenance",
    passed: issueRatio < 2,
    score: issueScore,
    maxScore: 5,
    evidence: `${openIssues} open issues (ratio to stars+forks: ${issueRatio.toFixed(2)})`,
  });

  const archived = Boolean(meta.archived);
  const disabled = Boolean(meta.disabled);
  checks.push({
    id: "not-archived",
    category: "maintenance",
    passed: !archived && !disabled,
    score: (!archived && !disabled) ? 5 : 0,
    maxScore: 5,
    evidence: archived ? "Repository is archived" : disabled ? "Repository is disabled" : "Repository is active",
  });

  const hasIssueTemplate = Boolean(community?.files?.issue_template);
  const hasPrTemplate = Boolean(community?.files?.pull_request_template);
  const templateScore = (hasIssueTemplate ? 3 : 0) + (hasPrTemplate ? 2 : 0);
  checks.push({
    id: "issue-pr-templates",
    category: "maintenance",
    passed: hasIssueTemplate || hasPrTemplate,
    score: templateScore,
    maxScore: 5,
    evidence: `Issue template: ${hasIssueTemplate ? "yes" : "no"}, PR template: ${hasPrTemplate ? "yes" : "no"}`,
  });

  // ─── CONTRIBUTORS (10 points) ──────────────────────────────────────
  const contribArr = Array.isArray(contributors) ? contributors : [];
  const contribCount = contribArr.length;
  const contribCountScore = contribCount >= 10 ? 5 : contribCount >= 5 ? 4 : contribCount >= 2 ? 2 : 1;
  checks.push({
    id: "contributor-count",
    category: "contributors",
    passed: contribCount >= 2,
    score: contribCountScore,
    maxScore: 5,
    evidence: `${contribCount} contributors`,
  });

  let busFactor = 1;
  if (contribArr.length >= 2) {
    const totals = contribArr.map(c => c?.total || 0).sort((a, b) => b - a);
    const totalCommits = totals.reduce((s, v) => s + v, 0);
    if (totalCommits > 0) {
      let cumulative = 0;
      busFactor = 0;
      for (const t of totals) {
        cumulative += t;
        busFactor++;
        if (cumulative >= totalCommits * 0.5) break;
      }
    }
  }
  const busScore = busFactor >= 4 ? 5 : busFactor >= 3 ? 4 : busFactor >= 2 ? 2 : 0;
  checks.push({
    id: "bus-factor",
    category: "contributors",
    passed: busFactor >= 2,
    score: busScore,
    maxScore: 5,
    evidence: `Bus factor: ${busFactor} (${contribCount} total contributors)`,
  });

  // ─── SECURITY (15 points) ──────────────────────────────────────────
  let scorecardScore = 0;
  let scorecardEvidence = "OpenSSF Scorecard: not available for this repo";
  let scorecardChecks = [];
  if (scorecard && typeof scorecard.score === "number") {
    scorecardScore = clamp(scorecard.score / 10 * 10, 0, 10);
    scorecardEvidence = `OpenSSF Scorecard: ${scorecard.score}/10`;
    scorecardChecks = Array.isArray(scorecard.checks) ? scorecard.checks : [];
  }
  checks.push({
    id: "ossf-scorecard",
    category: "security",
    passed: scorecardScore >= 5,
    score: scorecardScore,
    maxScore: 10,
    evidence: scorecardEvidence,
  });

  const hasSecurityPolicy = Boolean(community?.files?.security);
  checks.push({
    id: "security-policy",
    category: "security",
    passed: hasSecurityPolicy,
    score: hasSecurityPolicy ? 5 : 0,
    maxScore: 5,
    evidence: hasSecurityPolicy ? "SECURITY.md present" : "No SECURITY.md found",
  });

  // ─── CI/CD (10 points) ─────────────────────────────────────────────
  const workflowCount = workflows?.total_count || 0;
  const hasCI = workflowCount > 0;
  checks.push({
    id: "has-ci-workflows",
    category: "ci_cd",
    passed: hasCI,
    score: hasCI ? 5 : 0,
    maxScore: 5,
    evidence: `${workflowCount} GitHub Actions workflow(s)`,
  });

  const hasTestWorkflow = hasCI && Array.isArray(workflows?.workflows) &&
    workflows.workflows.some(w => /test|ci|build|check|lint/i.test(w.name || w.path || ""));
  checks.push({
    id: "has-test-workflow",
    category: "ci_cd",
    passed: hasTestWorkflow,
    score: hasTestWorkflow ? 5 : 0,
    maxScore: 5,
    evidence: hasTestWorkflow
      ? `Found test/CI workflow: ${workflows.workflows.find(w => /test|ci|build|check|lint/i.test(w.name || w.path || ""))?.name}`
      : "No test/CI workflow detected",
  });

  // ─── DOCUMENTATION (10 points) ─────────────────────────────────────
  const readmeText = typeof readme === "string" ? readme : "";
  const readmeLen = readmeText.length;
  const readmeLenScore = readmeLen >= 2000 ? 4 : readmeLen >= 500 ? 3 : readmeLen >= 100 ? 1 : 0;
  checks.push({
    id: "readme-quality",
    category: "documentation",
    passed: readmeLen >= 500,
    score: readmeLenScore,
    maxScore: 4,
    evidence: `README length: ${readmeLen} chars`,
  });

  const hasDescription = Boolean(meta.description && meta.description.length > 10);
  checks.push({
    id: "has-description",
    category: "documentation",
    passed: hasDescription,
    score: hasDescription ? 3 : 0,
    maxScore: 3,
    evidence: hasDescription ? `Description: "${meta.description.slice(0, 80)}"` : "No description set",
  });

  const topicCount = Array.isArray(meta.topics) ? meta.topics.length : 0;
  const topicScore = topicCount >= 3 ? 3 : topicCount >= 1 ? 2 : 0;
  checks.push({
    id: "has-topics",
    category: "documentation",
    passed: topicCount >= 1,
    score: topicScore,
    maxScore: 3,
    evidence: topicCount > 0 ? `${topicCount} topics: ${meta.topics.slice(0, 5).join(", ")}` : "No topics set",
  });

  // ─── POPULARITY (5 points) ─────────────────────────────────────────
  const stars = meta.stargazers_count || 0;
  const forks = meta.forks_count || 0;
  const ageDays = daysBetween(meta.created_at);
  const starsPerMonth = ageDays > 0 ? (stars / (ageDays / 30)) : stars;
  const popScore = stars >= 1000 ? 3 : stars >= 100 ? 2 : stars >= 10 ? 1 : 0;
  const forkScore = forks >= 50 ? 2 : forks >= 10 ? 1 : 0;
  checks.push({
    id: "popularity",
    category: "popularity",
    passed: stars >= 10,
    score: popScore + forkScore,
    maxScore: 5,
    evidence: `${stars} stars, ${forks} forks (${starsPerMonth.toFixed(1)} stars/month over ${Math.round(ageDays / 30)}mo)`,
  });

  // ─── SCORE CALCULATION ─────────────────────────────────────────────
  const categories = {
    activity: { max: 20, score: 0 },
    community: { max: 15, score: 0 },
    maintenance: { max: 15, score: 0 },
    contributors: { max: 10, score: 0 },
    security: { max: 15, score: 0 },
    ci_cd: { max: 10, score: 0 },
    documentation: { max: 10, score: 0 },
    popularity: { max: 5, score: 0 },
  };

  for (const c of checks) {
    if (categories[c.category]) {
      categories[c.category].score += c.score;
    }
  }

  // Normalize each category to its weight
  const categoryScores = {};
  for (const [cat, data] of Object.entries(categories)) {
    const rawMax = checks.filter(c => c.category === cat).reduce((s, c) => s + c.maxScore, 0);
    categoryScores[cat] = rawMax > 0 ? clamp((data.score / rawMax) * data.max, 0, data.max) : 0;
  }

  const overallScore = Object.values(categoryScores).reduce((s, v) => s + v, 0);

  // Grade
  const grade = overallScore >= 90 ? "A+" : overallScore >= 80 ? "A" : overallScore >= 70 ? "B+" :
    overallScore >= 60 ? "B" : overallScore >= 50 ? "C" : overallScore >= 40 ? "D" : "F";

  // Recommendations sorted by impact
  const recommendations = checks
    .filter(c => !c.passed)
    .map(c => {
      const cat = categories[c.category];
      const rawMax = checks.filter(ch => ch.category === c.category).reduce((s, ch) => s + ch.maxScore, 0);
      const lift = rawMax > 0 ? clamp((c.maxScore / rawMax) * cat.max, 1, cat.max) : 1;
      return {
        check_id: c.id,
        category: c.category,
        potential_lift: lift,
        action: getRecommendation(c.id),
        current: c.evidence,
      };
    })
    .sort((a, b) => b.potential_lift - a.potential_lift);

  // Scorecard detail (if available)
  const securityDetail = scorecardChecks.length > 0
    ? scorecardChecks.map(c => ({
        name: c.name,
        score: c.score,
        reason: c.reason?.slice(0, 200),
      })).slice(0, 10)
    : null;

  return {
    repo,
    default_branch: defaultBranch,
    overall_score: clamp(overallScore, 0, 100),
    grade,
    category_scores: categoryScores,
    checks: checks.map(c => ({
      id: c.id,
      category: c.category,
      passed: c.passed,
      score: c.score,
      max_score: c.maxScore,
      evidence: c.evidence,
    })),
    recommendations,
    metadata: {
      stars,
      forks,
      open_issues: openIssues,
      language: meta.language,
      created: meta.created_at,
      last_push: meta.pushed_at,
      age_days: ageDays,
      license: meta.license?.spdx_id || null,
      archived,
      contributors: contribCount,
      bus_factor: busFactor,
    },
    scorecard_detail: securityDetail,
    evaluated_at: now,
  };
}

function getRecommendation(checkId) {
  const recs = {
    "last-commit-recency": "Push recent changes — repos with >90 days since last push appear abandoned to potential contributors and users.",
    "commit-frequency-30d": "Increase commit frequency — at least 3 commits/month signals active maintenance.",
    "release-cadence": "Create tagged releases — even small releases signal active development and give users stable versions.",
    "community-profile": "Complete your community profile — add README, LICENSE, CONTRIBUTING, CODE_OF_CONDUCT, and issue templates.",
    "has-readme": "Add a README.md with project description, installation, usage, and contribution instructions.",
    "has-license": "Add a LICENSE file — MIT or Apache-2.0 are common choices for open source.",
    "community-docs": "Add CONTRIBUTING.md and/or CODE_OF_CONDUCT.md to set expectations for contributors.",
    "open-issue-ratio": "Triage open issues — close stale ones, label the rest. A high issue-to-engagement ratio signals neglect.",
    "not-archived": "This repo is archived/disabled — unarchive it if you want contributors.",
    "issue-pr-templates": "Add issue and PR templates in .github/ to standardize contributions.",
    "contributor-count": "Attract more contributors — good first issues, clear docs, and responsive reviews help.",
    "bus-factor": "Reduce bus factor risk — encourage contributions from more people. Top contributor holds >50% of commits.",
    "ossf-scorecard": "Improve OpenSSF Scorecard — enable branch protection, pin dependencies, use SAST, sign releases.",
    "security-policy": "Add a SECURITY.md with vulnerability reporting instructions.",
    "has-ci-workflows": "Add GitHub Actions CI — even a basic lint/test workflow improves confidence.",
    "has-test-workflow": "Add a test workflow that runs on PRs — name it 'test', 'ci', or 'check' so it's discoverable.",
    "readme-quality": "Expand README to 500+ chars with install, usage, examples, and API docs.",
    "has-description": "Set a repo description — it appears in search results and GitHub profiles.",
    "has-topics": "Add 3+ topics to improve discoverability in GitHub search.",
    "popularity": "Grow adoption — share the project, write about it, submit to relevant lists.",
  };
  return recs[checkId] || `Address ${checkId}`;
}

export default handler;
