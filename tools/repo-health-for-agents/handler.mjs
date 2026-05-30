/**
 * repo-health-for-agents handler: probes GitHub Contents API + deployed_url
 * /.well-known/* and 402 envelope, returns a 15-check scorecard.
 * Live (no caching). Throws upstream_rejected on GitHub 403/429.
 */

import { AgenticToolError } from "../../api/_lib/errors.mjs";

/**
 * SOURCES:
 *   ERC-8257 registry address per Axiom Tools spec:
 *     https://github.com/0xAxiom/axiom-agentic-tools  (W22-d2 lane)
 *   A2A v0.3 well-known path:
 *     https://google.github.io/A2A/specification/
 *   MCP discovery:
 *     https://modelcontextprotocol.io/specification/
 *   x402 envelope shape:
 *     https://www.x402.org/
 *   Coinbase Developer Platform x402 facilitator:
 *     https://docs.cdp.coinbase.com/x402/facilitator
 */
const ERC_8257_REGISTRY = "0x265BB2DBFC0A8165C9A1941Eb1372F349baD2cf1";
const CDP_FACILITATOR_HINTS = Object.freeze([
  "cdp.coinbase.com",
  "facilitator.coinbase.com",
  "x402.org/facilitator",
  "cdp-x402",
]);

const CHECK_IDS = Object.freeze([
  "has-agent-card",
  "agent-card-valid-a2a-v0.3",
  "has-mcp-json",
  "mcp-jsonrpc-reachable",
  "has-openapi",
  "has-llms-txt",
  "x402-envelope-valid",
  "facilitator-is-cdp",
  "bazaar-discoverable-flag",
  "erc8257-registered",
  "erc8004-agent-id",
  "ci-demo-reachability",
  "schema-drift-check",
  "readme-mentions-marketplaces",
  "has-license",
]);

const CATEGORIES = Object.freeze(["discovery", "protocols", "payments", "registries"]);

const CHECK_META = Object.freeze({
  "has-agent-card":             { category: "discovery",  weight: 5 },
  "agent-card-valid-a2a-v0.3":  { category: "protocols",  weight: 6 },
  "has-mcp-json":               { category: "discovery",  weight: 5 },
  "mcp-jsonrpc-reachable":      { category: "protocols",  weight: 7 },
  "has-openapi":                { category: "discovery",  weight: 5 },
  "has-llms-txt":               { category: "discovery",  weight: 4 },
  "x402-envelope-valid":        { category: "payments",   weight: 8 },
  "facilitator-is-cdp":         { category: "payments",   weight: 8 },
  "bazaar-discoverable-flag":   { category: "registries", weight: 6 },
  "erc8257-registered":         { category: "registries", weight: 8 },
  "erc8004-agent-id":           { category: "registries", weight: 5 },
  "ci-demo-reachability":       { category: "protocols",  weight: 6 },
  "schema-drift-check":         { category: "protocols",  weight: 6 },
  "readme-mentions-marketplaces": { category: "registries", weight: 6 },
  "has-license":                { category: "discovery",  weight: 6 },
});

const FIX_ACTIONS = Object.freeze({
  "has-agent-card":
    "Publish /.well-known/agent-card (or agent.json) per A2A v0.3 with name, version, capabilities, and endpoint URL",
  "agent-card-valid-a2a-v0.3":
    "Add a2aVersion 0.3 and capabilities[] to the agent card so A2A clients can negotiate",
  "has-mcp-json":
    "Publish /.well-known/mcp.json (or /mcp.json) describing the MCP server name, version, and transport",
  "mcp-jsonrpc-reachable":
    "Expose a JSON-RPC endpoint at /mcp that answers initialize and tools/list",
  "has-openapi":
    "Publish /openapi.json (or /agentic/openapi.json) so HTTP clients can introspect tools",
  "has-llms-txt":
    "Add an /llms.txt summarizing endpoints and pricing for LLM crawlers",
  "x402-envelope-valid":
    "Return an HTTP 402 with x402 envelope (network, payTo, asset, maxAmountRequired) on a tool endpoint",
  "facilitator-is-cdp":
    "Configure facilitator to a Coinbase Developer Platform (CDP) URL so settlements are verified upstream",
  "bazaar-discoverable-flag":
    "Set marketplace.bazaar.discoverable=true in each tool descriptor and publish the manifest",
  "erc8257-registered":
    "Register the tool router with ERC-8257 registry " + ERC_8257_REGISTRY + " and surface in /.well-known/agent-registration.json or mcp.json",
  "erc8004-agent-id":
    "Mint an ERC-8004 agent identity and include the on-chain id in the agent card",
  "ci-demo-reachability":
    "Add a CI job that hits the deployed demo endpoint and fails on non-200/402 responses",
  "schema-drift-check":
    "Add a prebuild step that validates every tool descriptor against the AgenticToolDescriptor v1 validator",
  "readme-mentions-marketplaces":
    "Update README to mention Bazaar, MCP Registry, ERC-8257, and Smithery so discoverers can index you",
  "has-license":
    "Add a LICENSE file (MIT or Apache-2.0) so downstream agents can re-distribute responses",
});

const USER_AGENT = "axiom-agentic-tools/repo-health-for-agents (+https://github.com/0xAxiom/axiom-agentic-tools)";

async function fetchWithTimeout(url, init = {}, timeoutMs = 6000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await globalThis.fetch(url, { ...init, signal: ctrl.signal });
    return res;
  } catch (err) {
    return { ok: false, status: 0, error: err, headers: new Map(), text: async () => "", json: async () => null };
  } finally {
    clearTimeout(timer);
  }
}

async function ghContents(repo, branch) {
  const ref = branch ? `?ref=${encodeURIComponent(branch)}` : "";
  const url = `https://api.github.com/repos/${repo}/contents/${ref}`;
  const res = await fetchWithTimeout(url, {
    headers: {
      "User-Agent": USER_AGENT,
      "Accept": "application/vnd.github+json",
    },
  });
  if (res.status === 403 || res.status === 429) {
    throw new AgenticToolError("upstream_rejected", `github contents api ${res.status}`);
  }
  if (!res.ok && res.status !== 404) {
    throw new AgenticToolError("upstream_unavailable", `github contents api ${res.status}`);
  }
  let list = [];
  if (res.ok && typeof res.json === "function") {
    try { list = await res.json(); } catch { list = []; }
  }
  return { url, list: Array.isArray(list) ? list : [] };
}

async function ghRepoMeta(repo) {
  const url = `https://api.github.com/repos/${repo}`;
  const res = await fetchWithTimeout(url, {
    headers: {
      "User-Agent": USER_AGENT,
      "Accept": "application/vnd.github+json",
    },
  });
  if (res.status === 403 || res.status === 429) {
    throw new AgenticToolError("upstream_rejected", `github repo api ${res.status}`);
  }
  if (!res.ok) {
    throw new AgenticToolError("upstream_unavailable", `github repo api ${res.status}`);
  }
  let meta = {};
  try { meta = await res.json(); } catch { meta = {}; }
  return meta;
}

async function ghReadme(repo, branch) {
  const ref = branch ? `?ref=${encodeURIComponent(branch)}` : "";
  const url = `https://api.github.com/repos/${repo}/readme${ref}`;
  const res = await fetchWithTimeout(url, {
    headers: {
      "User-Agent": USER_AGENT,
      "Accept": "application/vnd.github.raw",
    },
  });
  if (!res.ok || typeof res.text !== "function") return "";
  try { return await res.text(); } catch { return ""; }
}

async function probeUrl(url) {
  const res = await fetchWithTimeout(url, { headers: { "User-Agent": USER_AGENT } });
  let bodyText = "";
  let bodyJson = null;
  if (typeof res.text === "function") {
    try { bodyText = await res.text(); } catch { bodyText = ""; }
    if (bodyText) {
      try { bodyJson = JSON.parse(bodyText); } catch { bodyJson = null; }
    }
  }
  return { url, status: Number.isFinite(res.status) ? res.status : 0, text: bodyText, json: bodyJson };
}

function fileExists(list, predicate) {
  return list.some(predicate);
}

function asCheck(id, passed, evidence) {
  const meta = CHECK_META[id];
  if (!CHECK_IDS.includes(id)) throw new AgenticToolError("tool_error", `unknown check id ${id}`);
  if (!CATEGORIES.includes(meta.category)) throw new AgenticToolError("tool_error", `bad category for ${id}`);
  const ev = typeof evidence === "string" && evidence.length > 0 ? evidence.slice(0, 512) : "no-evidence";
  return { id, category: meta.category, passed: Boolean(passed), weight: meta.weight, evidence: ev };
}

function isCdpFacilitator(text) {
  if (!text) return false;
  const lower = text.toLowerCase();
  return CDP_FACILITATOR_HINTS.some(h => lower.includes(h));
}

function looksLikeX402Envelope(json) {
  if (!json || typeof json !== "object") return false;
  if (!Array.isArray(json.accepts) || json.accepts.length === 0) return false;
  const a = json.accepts[0];
  return Boolean(a && a.network && a.payTo && a.asset && (a.maxAmountRequired || a.amountRequired));
}

function ensureSumMatchesOverall(categoryScores, overall) {
  const sum = categoryScores.discovery + categoryScores.protocols + categoryScores.payments + categoryScores.registries;
  if (sum !== overall) {
    throw new AgenticToolError("tool_error", `category_scores sum ${sum} != overall_score ${overall}`);
  }
}

export async function handler({ input }) {
  const repo = String(input.repo).trim();
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
    throw new AgenticToolError("bad_input", "repo must be owner/name");
  }
  const deployedUrlRaw = typeof input.deployed_url === "string" ? input.deployed_url.replace(/\/+$/, "") : null;

  let branch = typeof input.branch === "string" && input.branch.length > 0 ? input.branch : null;
  let defaultBranch = branch;
  if (!defaultBranch) {
    const meta = await ghRepoMeta(repo);
    defaultBranch = typeof meta.default_branch === "string" && meta.default_branch.length > 0 ? meta.default_branch : "main";
  }

  const { url: contentsUrl, list: rootList } = await ghContents(repo, defaultBranch);
  const wellKnownDir = rootList.find(e => e && e.type === "dir" && (e.name === ".well-known" || e.name === "well-known"));
  let wellKnownList = [];
  if (wellKnownDir) {
    const wkRes = await fetchWithTimeout(
      `https://api.github.com/repos/${repo}/contents/${encodeURIComponent(wellKnownDir.name)}?ref=${encodeURIComponent(defaultBranch)}`,
      { headers: { "User-Agent": USER_AGENT, "Accept": "application/vnd.github+json" } }
    );
    if (wkRes.ok && typeof wkRes.json === "function") {
      try {
        const list = await wkRes.json();
        if (Array.isArray(list)) wellKnownList = list;
      } catch {}
    }
  }

  const probes = [];
  const probeMap = new Map();
  async function probe(url) {
    if (probeMap.has(url)) return probeMap.get(url);
    const r = await probeUrl(url);
    probes.push({ url: r.url, status: r.status });
    probeMap.set(url, r);
    return r;
  }

  let agentCardProbe = null;
  let mcpJsonProbe = null;
  let mcpRpcProbe = null;
  let openapiProbe = null;
  let llmsTxtProbe = null;
  let x402Probe = null;
  let agentRegProbe = null;
  let demoProbe = null;
  let manifestProbe = null;

  if (deployedUrlRaw) {
    agentCardProbe = await probe(`${deployedUrlRaw}/.well-known/agent-card`);
    if (agentCardProbe.status !== 200) {
      const alt = await probe(`${deployedUrlRaw}/.well-known/agent.json`);
      if (alt.status === 200) agentCardProbe = alt;
    }
    mcpJsonProbe = await probe(`${deployedUrlRaw}/.well-known/mcp.json`);
    if (mcpJsonProbe.status !== 200) {
      const alt = await probe(`${deployedUrlRaw}/mcp.json`);
      if (alt.status === 200) mcpJsonProbe = alt;
    }
    const rpcBody = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
    const rpcRes = await fetchWithTimeout(`${deployedUrlRaw}/api/agentic/mcp`, {
      method: "POST",
      headers: { "User-Agent": USER_AGENT, "Content-Type": "application/json" },
      body: rpcBody,
    });
    let rpcText = "";
    if (typeof rpcRes.text === "function") {
      try { rpcText = await rpcRes.text(); } catch { rpcText = ""; }
    }
    probes.push({ url: `${deployedUrlRaw}/api/agentic/mcp`, status: Number.isFinite(rpcRes.status) ? rpcRes.status : 0 });
    mcpRpcProbe = { url: `${deployedUrlRaw}/api/agentic/mcp`, status: Number.isFinite(rpcRes.status) ? rpcRes.status : 0, text: rpcText };
    if (mcpRpcProbe.status !== 200) {
      const altRes = await fetchWithTimeout(`${deployedUrlRaw}/mcp`, {
        method: "POST",
        headers: { "User-Agent": USER_AGENT, "Content-Type": "application/json" },
        body: rpcBody,
      });
      let altText = "";
      if (typeof altRes.text === "function") {
        try { altText = await altRes.text(); } catch { altText = ""; }
      }
      probes.push({ url: `${deployedUrlRaw}/mcp`, status: Number.isFinite(altRes.status) ? altRes.status : 0 });
      if (Number.isFinite(altRes.status) && altRes.status === 200) {
        mcpRpcProbe = { url: `${deployedUrlRaw}/mcp`, status: altRes.status, text: altText };
      }
    }
    openapiProbe = await probe(`${deployedUrlRaw}/agentic/openapi.json`);
    if (openapiProbe.status !== 200) {
      const alt = await probe(`${deployedUrlRaw}/openapi.json`);
      if (alt.status === 200) openapiProbe = alt;
    }
    llmsTxtProbe = await probe(`${deployedUrlRaw}/llms.txt`);

    const x402TryPaths = [
      "/api/tools/ping",
      "/api/agentic/tools/ping",
      "/api/tools/health",
      "/api/agentic/tools/health",
    ];
    for (const p of x402TryPaths) {
      const r = await probe(`${deployedUrlRaw}${p}`);
      if (r.status === 402) { x402Probe = r; break; }
      if (!x402Probe) x402Probe = r;
    }
    agentRegProbe = await probe(`${deployedUrlRaw}/.well-known/agent-registration.json`);
    demoProbe = await probe(`${deployedUrlRaw}/agentic/health`);
    if (demoProbe.status !== 200) {
      const alt = await probe(`${deployedUrlRaw}/api/agentic/health`);
      if (alt.status === 200) demoProbe = alt;
    }
    manifestProbe = await probe(`${deployedUrlRaw}/agentic/manifest`);
    if (manifestProbe.status !== 200) {
      const alt = await probe(`${deployedUrlRaw}/api/agentic/manifest`);
      if (alt.status === 200) manifestProbe = alt;
    }
  }

  const readme = await ghReadme(repo, defaultBranch);

  const hasAgentCardRepo = fileExists(wellKnownList, e => /^(agent-card|agent\.json)/i.test(e.name));
  const hasMcpJsonRepo = fileExists(wellKnownList, e => /^mcp\.json$/i.test(e.name))
    || fileExists(rootList, e => e && e.type === "file" && /^mcp\.json$/i.test(e.name));
  const hasOpenapiRepo = fileExists(rootList, e => e && e.type === "file" && /^openapi\.(json|ya?ml)$/i.test(e.name));
  const hasLlmsTxtRepo = fileExists(rootList, e => e && e.type === "file" && /^llms\.txt$/i.test(e.name))
    || fileExists(wellKnownList, e => /^llms\.txt$/i.test(e.name));
  const hasLicenseRepo = fileExists(rootList, e => e && e.type === "file" && /^license(\.|$)/i.test(e.name));

  const checks = [];

  const agentCardDeployed = agentCardProbe && agentCardProbe.status === 200;
  checks.push(asCheck(
    "has-agent-card",
    Boolean(hasAgentCardRepo || agentCardDeployed),
    agentCardDeployed
      ? `${agentCardProbe.url} returned ${agentCardProbe.status}`
      : (hasAgentCardRepo
          ? `${contentsUrl} lists .well-known/agent-card`
          : `${deployedUrlRaw || contentsUrl} did not expose agent-card`),
  ));

  let a2aValid = false;
  let a2aEvidence = "agent-card not reachable";
  if (agentCardProbe && agentCardProbe.json) {
    const j = agentCardProbe.json;
    const version = j.a2aVersion || j.protocolVersion || j.version || "";
    const hasCaps = Array.isArray(j.capabilities) || Array.isArray(j.skills);
    a2aValid = typeof version === "string" && /0\.3/.test(version) && hasCaps;
    a2aEvidence = `${agentCardProbe.url} version=${String(version).slice(0, 32)} capabilities=${hasCaps}`;
  } else if (hasAgentCardRepo) {
    a2aEvidence = `${contentsUrl} contains .well-known/agent-card but body not probed`;
  }
  checks.push(asCheck("agent-card-valid-a2a-v0.3", a2aValid, a2aEvidence));

  const mcpJsonDeployed = mcpJsonProbe && mcpJsonProbe.status === 200;
  checks.push(asCheck(
    "has-mcp-json",
    Boolean(hasMcpJsonRepo || mcpJsonDeployed),
    mcpJsonDeployed
      ? `${mcpJsonProbe.url} returned ${mcpJsonProbe.status}`
      : (hasMcpJsonRepo
          ? `${contentsUrl} lists mcp.json`
          : `${deployedUrlRaw || contentsUrl} did not expose mcp.json`),
  ));

  let mcpRpcOk = false;
  let mcpRpcEvidence = "mcp jsonrpc not probed";
  if (mcpRpcProbe) {
    const text = mcpRpcProbe.text || "";
    mcpRpcOk = mcpRpcProbe.status === 200 && (text.includes("jsonrpc") || text.includes("\"result\""));
    mcpRpcEvidence = `${mcpRpcProbe.url} status=${mcpRpcProbe.status}`;
  }
  checks.push(asCheck("mcp-jsonrpc-reachable", mcpRpcOk, mcpRpcEvidence));

  const openapiDeployed = openapiProbe && openapiProbe.status === 200;
  checks.push(asCheck(
    "has-openapi",
    Boolean(hasOpenapiRepo || openapiDeployed),
    openapiDeployed
      ? `${openapiProbe.url} returned ${openapiProbe.status}`
      : (hasOpenapiRepo
          ? `${contentsUrl} lists openapi.json`
          : `${deployedUrlRaw || contentsUrl} did not expose openapi.json`),
  ));

  const llmsDeployed = llmsTxtProbe && llmsTxtProbe.status === 200;
  checks.push(asCheck(
    "has-llms-txt",
    Boolean(hasLlmsTxtRepo || llmsDeployed),
    llmsDeployed
      ? `${llmsTxtProbe.url} returned ${llmsTxtProbe.status}`
      : (hasLlmsTxtRepo
          ? `${contentsUrl} lists llms.txt`
          : `${deployedUrlRaw || contentsUrl} did not expose llms.txt`),
  ));

  let x402Ok = false;
  let x402Evidence = "no x402 probe target";
  let x402Json = null;
  if (x402Probe) {
    x402Json = x402Probe.json;
    x402Ok = x402Probe.status === 402 && looksLikeX402Envelope(x402Json);
    x402Evidence = `${x402Probe.url} status=${x402Probe.status} envelope_valid=${x402Ok}`;
  }
  checks.push(asCheck("x402-envelope-valid", x402Ok, x402Evidence));

  let cdpOk = false;
  let cdpEvidence = "no x402 envelope to inspect";
  if (x402Json && Array.isArray(x402Json.accepts) && x402Json.accepts[0]) {
    const a = x402Json.accepts[0];
    const facilitatorStr = JSON.stringify(a.extra || a.facilitator || a);
    cdpOk = isCdpFacilitator(facilitatorStr) || isCdpFacilitator(JSON.stringify(x402Json));
    cdpEvidence = `${x402Probe.url} facilitator_hint_matched=${cdpOk}`;
  } else if (readme && isCdpFacilitator(readme)) {
    cdpOk = true;
    cdpEvidence = `README mentions CDP facilitator (${repo})`;
  }
  checks.push(asCheck("facilitator-is-cdp", cdpOk, cdpEvidence));

  let bazaarOk = false;
  let bazaarEvidence = "manifest not probed";
  if (manifestProbe && manifestProbe.json) {
    const tools = Array.isArray(manifestProbe.json.tools) ? manifestProbe.json.tools : [];
    bazaarOk = tools.some(t => t && t.marketplace && t.marketplace.bazaar && t.marketplace.bazaar.discoverable === true);
    bazaarEvidence = `${manifestProbe.url} bazaar_discoverable_tools=${tools.filter(t => t && t.marketplace && t.marketplace.bazaar && t.marketplace.bazaar.discoverable === true).length}`;
  } else if (readme && /bazaar/i.test(readme)) {
    bazaarOk = true;
    bazaarEvidence = `${repo} README mentions bazaar discoverability`;
  } else if (manifestProbe) {
    bazaarEvidence = `${manifestProbe.url} status=${manifestProbe.status}`;
  }
  checks.push(asCheck("bazaar-discoverable-flag", bazaarOk, bazaarEvidence));

  let erc8257Ok = false;
  let erc8257Evidence = `${ERC_8257_REGISTRY} not referenced`;
  const blobs = [];
  if (agentRegProbe && agentRegProbe.text) blobs.push({ src: agentRegProbe.url, text: agentRegProbe.text });
  if (mcpJsonProbe && mcpJsonProbe.text) blobs.push({ src: mcpJsonProbe.url, text: mcpJsonProbe.text });
  if (readme) blobs.push({ src: `https://github.com/${repo}#readme`, text: readme });
  for (const b of blobs) {
    if (b.text && b.text.toLowerCase().includes(ERC_8257_REGISTRY.toLowerCase())) {
      erc8257Ok = true;
      erc8257Evidence = `${b.src} references ${ERC_8257_REGISTRY}`;
      break;
    }
  }
  checks.push(asCheck("erc8257-registered", erc8257Ok, erc8257Evidence));

  let erc8004Ok = false;
  let erc8004Evidence = "ERC-8004 agent id not found";
  if (agentCardProbe && agentCardProbe.json) {
    const j = agentCardProbe.json;
    const id = j.erc8004AgentId || j.agentId || (j.identity && j.identity.erc8004) || null;
    if (id) {
      erc8004Ok = true;
      erc8004Evidence = `${agentCardProbe.url} erc8004 agent id present`;
    }
  }
  if (!erc8004Ok && readme && /erc-?8004/i.test(readme)) {
    erc8004Ok = true;
    erc8004Evidence = `${repo} README mentions ERC-8004`;
  }
  checks.push(asCheck("erc8004-agent-id", erc8004Ok, erc8004Evidence));

  const ciDirPresent = fileExists(rootList, e => e && e.type === "dir" && (e.name === ".github" || e.name === "ci"));
  const demoOk = Boolean(demoProbe && demoProbe.status === 200);
  checks.push(asCheck(
    "ci-demo-reachability",
    ciDirPresent && demoOk,
    demoProbe
      ? `${demoProbe.url} status=${demoProbe.status} ci_dir=${ciDirPresent}`
      : `${contentsUrl} ci_dir=${ciDirPresent} no_demo_probe`,
  ));

  let schemaOk = false;
  let schemaEvidence = "manifest not probed for descriptor versions";
  if (manifestProbe && manifestProbe.json) {
    const tools = Array.isArray(manifestProbe.json.tools) ? manifestProbe.json.tools : [];
    if (tools.length > 0) {
      schemaOk = tools.every(t => t && typeof t.version === "string" && /^\d+\.\d+\.\d+/.test(t.version) && t.inputSchema && t.outputSchema);
      schemaEvidence = `${manifestProbe.url} tools=${tools.length} all_versioned_with_schemas=${schemaOk}`;
    } else {
      schemaEvidence = `${manifestProbe.url} returned no tools`;
    }
  } else if (manifestProbe) {
    schemaEvidence = `${manifestProbe.url} status=${manifestProbe.status}`;
  }
  checks.push(asCheck("schema-drift-check", schemaOk, schemaEvidence));

  const readmeLower = (readme || "").toLowerCase();
  const marketplaceMentioned =
    readmeLower.includes("bazaar") ||
    readmeLower.includes("mcp registry") ||
    readmeLower.includes("smithery") ||
    readmeLower.includes("erc-8257") ||
    readmeLower.includes("erc8257") ||
    readmeLower.includes("agentic market");
  checks.push(asCheck(
    "readme-mentions-marketplaces",
    marketplaceMentioned,
    `https://github.com/${repo}#readme mentions_marketplace=${marketplaceMentioned}`,
  ));

  checks.push(asCheck(
    "has-license",
    hasLicenseRepo,
    hasLicenseRepo
      ? `${contentsUrl} contains LICENSE`
      : `${contentsUrl} missing LICENSE`,
  ));

  if (checks.length !== CHECK_IDS.length) {
    throw new AgenticToolError("tool_error", `expected ${CHECK_IDS.length} checks got ${checks.length}`);
  }

  const rawCategory = { discovery: 0, protocols: 0, payments: 0, registries: 0 };
  const rawMax = { discovery: 0, protocols: 0, payments: 0, registries: 0 };
  for (const c of checks) {
    rawMax[c.category] += c.weight;
    if (c.passed) rawCategory[c.category] += c.weight;
  }

  const categoryScores = { discovery: 0, protocols: 0, payments: 0, registries: 0 };
  for (const cat of CATEGORIES) {
    categoryScores[cat] = rawMax[cat] > 0 ? Math.round((rawCategory[cat] / rawMax[cat]) * 25) : 0;
    if (categoryScores[cat] < 0) categoryScores[cat] = 0;
    if (categoryScores[cat] > 25) categoryScores[cat] = 25;
  }

  const overallScore =
    categoryScores.discovery +
    categoryScores.protocols +
    categoryScores.payments +
    categoryScores.registries;

  ensureSumMatchesOverall(categoryScores, overallScore);

  const failed = checks.filter(c => !c.passed);
  const fixes = failed
    .map(c => {
      const denom = rawMax[c.category] || 1;
      const lift = Math.max(1, Math.round((c.weight / denom) * 25));
      return {
        check_id: c.id,
        score_lift: Math.min(25, lift),
        action: FIX_ACTIONS[c.id] || `Fix ${c.id}`,
      };
    })
    .sort((a, b) => b.score_lift - a.score_lift);

  const facilitatorIsCdp = checks.find(c => c.id === "facilitator-is-cdp").passed;
  const bazaarFlag = checks.find(c => c.id === "bazaar-discoverable-flag").passed;
  const mcpJsonPass = checks.find(c => c.id === "has-mcp-json").passed;
  const erc8257Pass = checks.find(c => c.id === "erc8257-registered").passed;

  const marketplaceListingEligibility = {
    agentic_market: facilitatorIsCdp && bazaarFlag,
    mcp_registry: mcpJsonPass,
    erc_8257: erc8257Pass,
    smithery: mcpJsonPass,
  };

  for (const k of Object.keys(marketplaceListingEligibility)) {
    if (typeof marketplaceListingEligibility[k] !== "boolean") {
      throw new AgenticToolError("tool_error", `eligibility ${k} not boolean`);
    }
  }

  return {
    repo,
    deployed_url: deployedUrlRaw,
    default_branch: defaultBranch,
    overall_score: overallScore,
    category_scores: categoryScores,
    checks,
    marketplace_listing_eligibility: marketplaceListingEligibility,
    prioritized_fixes: fixes,
    evidence: {
      github_contents_url: contentsUrl,
      probes: probes.slice(0, 16),
    },
    evaluated_at: new Date().toISOString(),
  };
}

export default handler;
