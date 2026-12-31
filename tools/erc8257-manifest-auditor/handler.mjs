import { createHash } from "node:crypto";
import { AgenticToolError } from "../../api/_lib/errors.mjs";

const MAX_BYTES = 1_048_576;
const MAX_DEPTH = 12;
const MAX_NODES = 5_000;
const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const HASH_RE = /^sha256-[0-9a-f]{64}$/;

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function walk(value, depth = 0, state = { nodes: 0 }) {
  state.nodes += 1;
  if (state.nodes > MAX_NODES) throw new AgenticToolError("bad_input", "manifest exceeds the parser node cap", 400);
  if (depth > MAX_DEPTH) throw new AgenticToolError("bad_input", "manifest exceeds the parser depth cap", 400);
  if (Array.isArray(value)) value.forEach(item => walk(item, depth + 1, state));
  else if (value && typeof value === "object") Object.values(value).forEach(item => walk(item, depth + 1, state));
  return state.nodes;
}

function fail(check, message) { return { check, status: "fail", message }; }
function pass(check, message) { return { check, status: "pass", message }; }

function auditManifest(raw, expected = {}) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new AgenticToolError("bad_input", "manifest must be a JSON object", 400);
  const bytes = Buffer.byteLength(JSON.stringify(raw), "utf8");
  if (bytes > MAX_BYTES) throw new AgenticToolError("bad_input", "manifest exceeds the 1 MiB parser byte cap", 400);
  if (JSON.stringify(raw).startsWith("\uFEFF")) throw new AgenticToolError("bad_input", "manifest must not begin with a UTF-8 BOM", 400);
  walk(raw);

  const checks = [];
  const metadataURI = typeof raw.metadataURI === "string" ? raw.metadataURI : null;
  const endpoint = typeof raw.endpoint === "string" ? raw.endpoint : null;
  const creator = raw.creatorAddress ?? raw.creator ?? null;
  const recordedHash = typeof raw.manifestHash === "string" ? raw.manifestHash : null;

  if (raw.schemaVersion === "erc-8257-tool-manifest/v1") checks.push(pass("schemaVersion", "ERC-8257 tool manifest v1"));
  else checks.push(fail("schemaVersion", "schemaVersion must be erc-8257-tool-manifest/v1"));

  if (metadataURI && endpoint) {
    try {
      const metadata = new URL(metadataURI);
      const target = new URL(endpoint);
      if (metadata.protocol !== "https:" || target.protocol !== "https:") checks.push(fail("https", "metadataURI and endpoint must use HTTPS"));
      else if (metadata.username || metadata.password || target.username || target.password) checks.push(fail("credentials", "metadataURI and endpoint must not contain URL credentials"));
      else if (metadata.origin !== target.origin) checks.push(fail("sameOrigin", "metadataURI and endpoint must share an origin"));
      else checks.push(pass("sameOrigin", "metadataURI and endpoint share an HTTPS origin"));
    } catch { checks.push(fail("urls", "metadataURI and endpoint must be absolute URLs")); }
  } else checks.push(fail("urls", "metadataURI and endpoint are required"));

  if (ADDRESS_RE.test(String(creator))) checks.push(pass("creatorAddress", "creatorAddress is a valid EVM address"));
  else checks.push(fail("creatorAddress", "creatorAddress must be a 20-byte EVM address"));

  if (recordedHash == null) checks.push(fail("manifestHash", "manifestHash is required"));
  else if (!HASH_RE.test(recordedHash)) checks.push(fail("manifestHash", "manifestHash must be lowercase sha256- plus 64 hex characters"));
  else {
    const { manifestHash, ...hashable } = raw;
    const computed = `sha256-${createHash("sha256").update(stableStringify(hashable)).digest("hex")}`;
    if (computed === recordedHash) checks.push(pass("manifestHash", "manifestHash matches canonical stable JSON bytes"));
    else checks.push(fail("manifestHash", "manifestHash does not match canonical stable JSON bytes"));
  }

  const expectedOrigin = expected.origin ? String(expected.origin).replace(/\/$/, "") : null;
  if (expectedOrigin) {
    try {
      const expectedUrl = new URL(expectedOrigin);
      if (expectedUrl.protocol !== "https:" || expectedUrl.pathname !== "/" || expectedUrl.search || expectedUrl.hash || expectedUrl.username || expectedUrl.password) {
        checks.push(fail("expectedOrigin", "expected.origin must be an HTTPS origin without path, query, hash, or credentials"));
      } else if (metadataURI && new URL(metadataURI).origin === expectedUrl.origin) {
        checks.push(pass("expectedOrigin", "metadataURI matches expected origin"));
      } else {
        checks.push(fail("expectedOrigin", "metadataURI does not match expected origin"));
      }
    } catch { checks.push(fail("expectedOrigin", "expected.origin must be a valid HTTPS origin")); }
  }
  if (expected.creatorAddress) {
    if (String(creator).toLowerCase() === String(expected.creatorAddress).toLowerCase()) checks.push(pass("expectedCreator", "creatorAddress matches expected creator"));
    else checks.push(fail("expectedCreator", "creatorAddress does not match expected creator"));
  }

  const failures = checks.filter(item => item.status === "fail");
  return {
    ok: failures.length === 0,
    schemaVersion: raw.schemaVersion ?? null,
    slug: raw.slug ?? null,
    name: raw.name ?? null,
    creatorAddress: creator,
    metadataURI,
    endpoint,
    checks,
    failureCount: failures.length,
    parser: { bytes, maxBytes: MAX_BYTES, maxDepth: MAX_DEPTH, maxNodes: MAX_NODES },
  };
}

export async function handler({ input }) {
  const manifest = input?.manifest;
  if (manifest == null) throw new AgenticToolError("bad_input", "manifest is required", 400);
  return auditManifest(manifest, input?.expected || {});
}

export default handler;
