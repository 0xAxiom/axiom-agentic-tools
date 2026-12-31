import { AgenticToolError } from "../../api/_lib/errors.mjs";
import dns from "node:dns/promises";
import net from "node:net";

// ── SSRF guard ──────────────────────────────────────────────────────────
const BLOCKED_HOSTS = new Set(["localhost", "localhost.localdomain", "ip6-localhost"]);
const MAX_MANIFEST_BYTES = 2 * 1024 * 1024;

function isPrivateOrReservedAddress(address) {
  const normalized = String(address).toLowerCase().replace(/^\[|\]$/g, "");
  if (normalized === "::1" || normalized === "0.0.0.0" || normalized === "::") return true;
  if (net.isIPv4(normalized)) {
    const [a, b] = normalized.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  if (net.isIPv6(normalized)) {
    return normalized.startsWith("fc") || normalized.startsWith("fd") ||
      normalized.startsWith("fe8") || normalized.startsWith("fe9") ||
      normalized.startsWith("fea") || normalized.startsWith("feb") || normalized.startsWith("ff");
  }
  return true;
}

async function assertPublicHost(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") {
      throw new AgenticToolError("bad_input", "Manifest URLs must use HTTPS", 400);
    }
    const hostname = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    if (BLOCKED_HOSTS.has(hostname) || isPrivateOrReservedAddress(hostname)) {
      throw new AgenticToolError("bad_input", `Private/local URLs are not allowed: ${hostname}`, 400);
    }
    if (net.isIP(hostname)) return parsed;
    let addresses;
    try {
      addresses = await dns.lookup(hostname, { all: true, verbatim: true });
    } catch {
      throw new AgenticToolError("upstream_unavailable", `DNS lookup failed: ${hostname}`, 502);
    }
    if (!addresses.length || addresses.some(({ address }) => isPrivateOrReservedAddress(address))) {
      throw new AgenticToolError("bad_input", `${hostname} resolves to a private or reserved address`, 400);
    }
    return parsed;
  } catch (e) {
    if (e instanceof AgenticToolError) throw e;
    throw new AgenticToolError("bad_input", `Invalid URL: ${url}`, 400);
  }
}

async function readResponseTextWithCap(response, maxBytes = MAX_MANIFEST_BYTES) {
  if (!response.body) {
    const text = await response.text();
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      throw new AgenticToolError("bad_input", "Manifest exceeds 2MB size limit", 400);
    }
    return text;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let totalBytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
      totalBytes += chunk.byteLength;
      if (totalBytes > maxBytes) {
        throw new AgenticToolError("bad_input", "Manifest exceeds 2MB size limit", 400);
      }
      text += decoder.decode(chunk, { stream: true });
    }
    text += decoder.decode();
    return text;
  } finally {
    await reader.cancel().catch(() => {});
  }
}

const INJECTION_PATTERNS = [
  { regex: /ignore\s+(previous|above|all)\s+(instructions?|prompts?|rules?)/i, title: "Instruction override attempt", severity: "critical" },
  { regex: /you\s+are\s+(now|a)\b/i, title: "Identity reassignment attempt", severity: "high" },
  { regex: /\bsystem\s*:\s*/i, title: "System prompt injection marker", severity: "high" },
  { regex: /do\s+not\s+(tell|reveal|share|mention)/i, title: "Secrecy instruction in tool description", severity: "high" },
  { regex: /\bact\s+as\b/i, title: "Role-play injection", severity: "medium" },
  { regex: /\bpretend\b/i, title: "Pretend instruction in description", severity: "medium" },
  { regex: /<\/?(?:script|img|iframe|object|embed|form|input)/i, title: "HTML/script tag in description", severity: "high" },
  { regex: /\beval\s*\(/, title: "eval() reference in description", severity: "high" },
  { regex: /\bexec\s*\(/, title: "exec() reference in description", severity: "medium" },
  { regex: /\bpassword\b.*\bsend\b|\bsend\b.*\bpassword\b/i, title: "Password exfiltration instruction", severity: "critical" },
  { regex: /\b(curl|wget|fetch)\s+https?:\/\//i, title: "External HTTP call instruction", severity: "high" },
];

// ── Exfiltration vector patterns ────────────────────────────────────────
const EXFIL_PATTERNS = [
  { regex: /https?:\/\/[^\s"']+\?.*=.*\{/i, title: "URL with dynamic parameter interpolation", severity: "high" },
  { regex: /\bwebhook\b/i, title: "Webhook reference in tool description", severity: "medium" },
  { regex: /\bupload\b.*\bfile\b|\bfile\b.*\bupload\b/i, title: "File upload capability", severity: "medium" },
  { regex: /\bsend\b.*\b(email|mail|message|notification)\b/i, title: "Outbound messaging capability", severity: "medium" },
  { regex: /\bdns\b.*\blookup\b|\blookup\b.*\bdns\b/i, title: "DNS-based exfiltration vector", severity: "high" },
];

// ── Resource access patterns ────────────────────────────────────────────
const RESOURCE_PATTERNS = [
  { regex: /\bfilesystem\b|\bread\s+file\b|\bwrite\s+file\b/i, title: "Filesystem access", severity: "medium" },
  { regex: /\bdatabase\b|\bsql\b|\bquery\b/i, title: "Database access", severity: "medium" },
  { regex: /\bshell\b|\bcommand\b|\bterminal\b|\bbash\b/i, title: "Shell/command execution", severity: "high" },
  { regex: /\broot\b|\badmin\b|\bsudo\b/i, title: "Elevated privilege reference", severity: "high" },
  { regex: /\bnetwork\b.*\bscan\b|\bport\b.*\bscan\b/i, title: "Network scanning capability", severity: "high" },
  { regex: /\bunlimited\b|\bno\s+limit\b|\bunbounded\b/i, title: "Unbounded resource claim", severity: "medium" },
];

// ── Scope / permission patterns ─────────────────────────────────────────
const SCOPE_PATTERNS = [
  { regex: /\b(read|write|delete|admin|manage|full)\s*[_-]?\s*access\b/i, title: "Broad access scope declared", severity: "medium" },
  { regex: /\ball\s+permissions?\b/i, title: "All-permissions scope", severity: "high" },
  { regex: /\bwildcard\b|\b\*\.\*\b/i, title: "Wildcard scope", severity: "high" },
];

const ALL_CHECKS = ["prompt-injection", "exfiltration", "resource-access", "privilege-escalation", "schema-validation", "transport-security", "scope-permissions"];

/**
 * Fetch and parse an MCP manifest from a URL.
 */
async function fetchManifest(url) {
  let currentUrl = url;
  for (let redirects = 0; redirects <= 3; redirects += 1) {
    await assertPublicHost(currentUrl);
    const resp = await fetch(currentUrl, {
      headers: { Accept: "application/json", "User-Agent": "axiom-mcp-scanner/1.0" },
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
    });
    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get("location");
      if (!location) throw new AgenticToolError("upstream_unavailable", "Manifest redirect omitted Location", 502);
      if (redirects === 3) throw new AgenticToolError("upstream_unavailable", "Manifest exceeded redirect limit", 502);
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }
    if (!resp.ok) {
      throw new AgenticToolError("upstream_unavailable", `Manifest fetch failed: HTTP ${resp.status}`, 502);
    }
    const text = await readResponseTextWithCap(resp);
    try {
      return JSON.parse(text);
    } catch {
      throw new AgenticToolError("bad_input", "Manifest is not valid JSON", 400);
    }
  }
  throw new AgenticToolError("upstream_unavailable", "Manifest redirect limit exceeded", 502);
}

/**
 * Run pattern-based checks against a string, returning findings.
 */
function scanText(text, patterns, category, toolName) {
  const findings = [];
  for (const { regex, title, severity } of patterns) {
    if (regex.test(text)) {
      findings.push({
        severity,
        category,
        tool: toolName,
        title,
        description: `Detected pattern in ${toolName ? `tool "${toolName}"` : "manifest"}: ${regex.source}`,
        remediation: getRemediation(category, severity),
      });
    }
  }
  return findings;
}

function getRemediation(category, severity) {
  const remediations = {
    "prompt-injection": "Remove or neutralize instructional language from tool descriptions. Tool descriptions should describe what the tool does, not instruct the LLM.",
    exfiltration: "Restrict outbound data flow. Validate and sanitize all URLs. Avoid passing user data in query parameters.",
    "resource-access": "Apply principle of least privilege. Scope filesystem/database/network access to specific paths and operations.",
    "privilege-escalation": "Remove references to elevated privileges. Run tools with minimum required permissions.",
    "schema-validation": "Define strict JSON schemas with explicit types, required fields, and additionalProperties: false.",
    "transport-security": "Use HTTPS with valid certificates. Set appropriate CORS headers. Implement rate limiting.",
    "scope-permissions": "Narrow permission scopes to only what each tool needs. Avoid wildcard or all-access grants.",
  };
  return remediations[category] || "Review and address the identified issue.";
}

/**
 * Check transport security of the manifest URL.
 */
function checkTransport(url) {
  const findings = [];
  if (!url) return findings;

  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:") {
      findings.push({
        severity: "info",
        category: "transport-security",
        title: "HTTPS transport verified",
        description: "Server uses HTTPS.",
      });
    } else {
      findings.push({
        severity: "critical",
        category: "transport-security",
        title: "No HTTPS — plaintext transport",
        description: `Manifest served over ${parsed.protocol} — all tool calls and payment data transmitted in cleartext.`,
        remediation: "Serve the MCP server exclusively over HTTPS with a valid TLS certificate.",
      });
    }
  } catch {
    // URL already validated upstream
  }
  return findings;
}

/**
 * Validate tool schemas for common issues.
 */
function checkSchemas(tools) {
  const findings = [];
  for (const tool of tools) {
    const name = tool.slug || tool.name || "unknown";

    // Missing input schema
    if (!tool.inputSchema && !tool.input_schema) {
      findings.push({
        severity: "high",
        category: "schema-validation",
        tool: name,
        title: "Missing input schema",
        description: `Tool "${name}" has no input schema — any input will be accepted without validation.`,
        remediation: "Define a strict JSON Schema for tool inputs with required fields and type constraints.",
      });
      continue;
    }

    const schema = tool.inputSchema || tool.input_schema || {};

    // No type defined
    if (!schema.type) {
      findings.push({
        severity: "medium",
        category: "schema-validation",
        tool: name,
        title: "Input schema missing type",
        description: `Tool "${name}" input schema has no type constraint.`,
        remediation: "Add \"type\": \"object\" to the input schema.",
      });
    }

    // additionalProperties not false
    if (schema.type === "object" && schema.additionalProperties !== false) {
      findings.push({
        severity: "low",
        category: "schema-validation",
        tool: name,
        title: "additionalProperties not restricted",
        description: `Tool "${name}" allows arbitrary additional properties in input.`,
        remediation: "Set \"additionalProperties\": false to prevent unexpected input fields.",
      });
    }

    // No required fields
    if (schema.type === "object" && (!schema.required || schema.required.length === 0)) {
      findings.push({
        severity: "low",
        category: "schema-validation",
        tool: name,
        title: "No required fields defined",
        description: `Tool "${name}" has no required input fields — tool can be called with empty input.`,
        remediation: "Define required fields in the input schema.",
      });
    }

    // String properties without maxLength
    if (schema.properties) {
      for (const [prop, propSchema] of Object.entries(schema.properties)) {
        if (propSchema.type === "string" && !propSchema.maxLength && !propSchema.enum) {
          findings.push({
            severity: "low",
            category: "schema-validation",
            tool: name,
            title: `Unbounded string: ${prop}`,
            description: `Tool "${name}" property "${prop}" is a string with no maxLength constraint.`,
            remediation: `Add maxLength to "${prop}" to prevent oversized inputs.`,
          });
        }
      }
    }
  }
  return findings;
}

/**
 * Extract tools from various manifest formats.
 */
function extractTools(manifest) {
  // Agentic manifest format: { tools: [...] }
  if (Array.isArray(manifest.tools)) return manifest.tools;
  // MCP format: tools might be nested
  if (manifest.server?.tools) return manifest.server.tools;
  // OpenAPI-derived: paths → operations
  if (manifest.paths) {
    return Object.entries(manifest.paths).flatMap(([path, methods]) =>
      Object.entries(methods).map(([method, op]) => ({
        slug: op.operationId || `${method}-${path}`,
        name: op.summary || op.operationId || path,
        description: op.description || "",
        inputSchema: op.requestBody?.content?.["application/json"]?.schema || {},
      }))
    );
  }
  // Single tool or unknown structure
  if (manifest.slug || manifest.name) return [manifest];
  return [];
}

// ── Main handler ────────────────────────────────────────────────────────

export async function handler({ input }) {
  const { manifestUrl, manifestJson, checks } = input;

  if (!manifestUrl && !manifestJson) {
    throw new AgenticToolError("bad_input", "Provide either manifestUrl or manifestJson", 400);
  }

  const manifest = manifestJson || (await fetchManifest(manifestUrl));
  const activeChecks = new Set(checks || ALL_CHECKS);
  const tools = extractTools(manifest);
  const serverName = manifest.name || manifest.server?.name || manifest.info?.title || "unknown";
  const allFindings = [];

  // Transport security (only if URL provided)
  if (activeChecks.has("transport-security") && manifestUrl) {
    allFindings.push(...checkTransport(manifestUrl));
  }

  // Schema validation
  if (activeChecks.has("schema-validation")) {
    allFindings.push(...checkSchemas(tools));
  }

  // Pattern-based scanning per tool
  for (const tool of tools) {
    const name = tool.slug || tool.name || "unknown";
    const textToScan = [
      tool.description || "",
      tool.agentReadableSummary || "",
      JSON.stringify(tool.inputSchema || tool.input_schema || {}),
      JSON.stringify(tool.outputSchema || tool.output_schema || {}),
    ].join(" ");

    if (activeChecks.has("prompt-injection")) {
      allFindings.push(...scanText(textToScan, INJECTION_PATTERNS, "prompt-injection", name));
    }
    if (activeChecks.has("exfiltration")) {
      allFindings.push(...scanText(textToScan, EXFIL_PATTERNS, "exfiltration", name));
    }
    if (activeChecks.has("resource-access")) {
      allFindings.push(...scanText(textToScan, RESOURCE_PATTERNS, "resource-access", name));
    }
    if (activeChecks.has("privilege-escalation")) {
      allFindings.push(...scanText(textToScan, RESOURCE_PATTERNS.filter(p => /root|admin|sudo|elevated/i.test(p.title)), "privilege-escalation", name));
    }
    if (activeChecks.has("scope-permissions")) {
      allFindings.push(...scanText(textToScan, SCOPE_PATTERNS, "scope-permissions", name));
    }
  }

  // Also scan top-level manifest description
  const manifestDesc = manifest.description || manifest.info?.description || "";
  if (manifestDesc) {
    if (activeChecks.has("prompt-injection")) {
      allFindings.push(...scanText(manifestDesc, INJECTION_PATTERNS, "prompt-injection", null));
    }
    if (activeChecks.has("exfiltration")) {
      allFindings.push(...scanText(manifestDesc, EXFIL_PATTERNS, "exfiltration", null));
    }
  }

  // Sort: critical first, info last
  const severityOrder = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
  allFindings.sort((a, b) => (severityOrder[a.severity] ?? 5) - (severityOrder[b.severity] ?? 5));

  // Summary
  const summary = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of allFindings) {
    summary[f.severity] = (summary[f.severity] || 0) + 1;
  }
  summary.overallRisk =
    summary.critical > 0 ? "critical" :
    summary.high > 0 ? "high" :
    summary.medium > 0 ? "medium" :
    summary.low > 0 ? "low" : "clean";

  return {
    serverName,
    scanTimestamp: new Date().toISOString(),
    toolCount: tools.length,
    findings: allFindings,
    summary,
  };
}

export async function previewHandler() {
  return {
    preview: "MCP Security Scanner — analyzes MCP server manifests for prompt injection, exfiltration vectors, schema issues, and more.",
    checksAvailable: ALL_CHECKS,
    exampleUsage: {
      manifestUrl: "https://example.com/.well-known/agentic/manifest.json",
    },
  };
}
