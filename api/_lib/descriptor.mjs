/**
 * AgenticToolDescriptor v1 — canonical shape for every tool spec.
 *
 * Validated at boot (registry.mjs) and at prebuild (scripts/generate-manifest.mjs).
 * Zero deps so the prebuild is hermetic.
 *
 * Field reference: docs/DESCRIPTOR.md
 */

export const AGENTIC_TOOL_DESCRIPTOR_VERSION = "agentic.tools/v1";

export const MARKETPLACE_CATEGORIES = Object.freeze([
  "inference",
  "data",
  "media",
  "search",
  "social",
  "infrastructure",
  "trading",
  "agent-business-intelligence",
  "agent-tokenomics",
  "agent-orchestration",
  "agent-builder-tooling",
  "agent-funding-discovery",
]);

export const SUPPORTED_NETWORKS = Object.freeze([
  "base",
  "base-sepolia",
  "avalanche",
  "avalanche-fuji",
  "iotex",
]);

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(-[a-z0-9.]+)?$/;
const EVM_ADDR_RE = /^0x[a-fA-F0-9]{40}$/;
const ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;

export class AgenticToolDescriptorError extends Error {
  constructor(slug, errors) {
    super(`Descriptor invalid for "${slug}": ${errors.map(e => e.path + ": " + e.msg).join("; ")}`);
    this.slug = slug;
    this.errors = errors;
    this.name = "AgenticToolDescriptorError";
  }
}

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function isJsonSchemaLike(v) {
  if (!isPlainObject(v)) return false;
  if (v.type && typeof v.type !== "string" && !Array.isArray(v.type)) return false;
  return true;
}

/**
 * Validate an AgenticToolDescriptor candidate.
 * Returns { valid: boolean, errors: [{ path, msg }] }.
 */
export function validateAgenticToolDescriptor(d) {
  const errors = [];
  const req = (cond, path, msg) => { if (!cond) errors.push({ path, msg }); };

  if (!isPlainObject(d)) {
    return { valid: false, errors: [{ path: "", msg: "must be an object" }] };
  }

  // Identity
  req(typeof d.slug === "string" && SLUG_RE.test(d.slug), "slug", "must be kebab-case ([a-z0-9-]+)");
  req(typeof d.name === "string" && d.name.length > 0 && d.name.length <= 64, "name", "must be 1..64 chars");
  req(typeof d.version === "string" && SEMVER_RE.test(d.version), "version", "must be semver");
  req(MARKETPLACE_CATEGORIES.includes(d.category), "category", `must be one of ${MARKETPLACE_CATEGORIES.join(", ")}`);

  // Description + agentReadableSummary
  req(typeof d.description === "string" && d.description.length >= 20 && d.description.length <= 1024, "description", "must be 20..1024 chars");
  req(typeof d.agentReadableSummary === "string", "agentReadableSummary", "required");
  if (typeof d.agentReadableSummary === "string") {
    req(d.agentReadableSummary.length >= 20 && d.agentReadableSummary.length <= 240, "agentReadableSummary", "must be 20..240 chars");
    req(!/[—–]/.test(d.agentReadableSummary), "agentReadableSummary", "must not contain em-dashes (— or –)");
  }

  // Pricing
  req(typeof d.priceUsd === "number" && d.priceUsd >= 0 && d.priceUsd <= 1000, "priceUsd", "must be number 0..1000");

  // x402 sub-object
  req(isPlainObject(d.x402), "x402", "must be object");
  if (isPlainObject(d.x402)) {
    req(SUPPORTED_NETWORKS.includes(d.x402.network), "x402.network", `must be one of ${SUPPORTED_NETWORKS.join(", ")}`);
    if (d.priceUsd > 0) {
      req(["cdp", "self-hosted"].includes(d.x402.facilitatorMode), "x402.facilitatorMode", "must be cdp or self-hosted");
    }
    req(typeof d.x402.asset === "string" && EVM_ADDR_RE.test(d.x402.asset), "x402.asset", "must be 0x EVM address");
    req(typeof d.x402.payTo === "string" && EVM_ADDR_RE.test(d.x402.payTo), "x402.payTo", "must be 0x EVM address");
    req(typeof d.x402.maxTimeoutSeconds === "number" && d.x402.maxTimeoutSeconds >= 30 && d.x402.maxTimeoutSeconds <= 600, "x402.maxTimeoutSeconds", "must be 30..600");
  }

  // Schemas (JSON Schema draft-07-ish; validator is permissive)
  req(isJsonSchemaLike(d.inputSchema), "inputSchema", "must be a JSON Schema object");
  req(isJsonSchemaLike(d.outputSchema), "outputSchema", "must be a JSON Schema object");

  // Examples
  req(Array.isArray(d.examples) && d.examples.length >= 1, "examples", "must be non-empty array");
  if (Array.isArray(d.examples)) {
    d.examples.forEach((ex, i) => {
      req(isPlainObject(ex) && isPlainObject(ex.input), `examples[${i}].input`, "must be object");
      req(isPlainObject(ex) && isPlainObject(ex.output), `examples[${i}].output`, "must be object");
    });
  }

  // Tags
  req(Array.isArray(d.tags) && d.tags.length <= 16, "tags", "must be array, ≤16 items");
  if (Array.isArray(d.tags)) {
    d.tags.forEach((t, i) => req(typeof t === "string" && t.length > 0 && t.length <= 32, `tags[${i}]`, "must be 1..32 char string"));
  }

  // SLA + freshness
  req(typeof d.latencySlaMs === "number" && d.latencySlaMs >= 50 && d.latencySlaMs <= 60000, "latencySlaMs", "must be number 50..60000");
  req(isPlainObject(d.freshness), "freshness", "must be object");
  if (isPlainObject(d.freshness)) {
    req(["live", "cached", "static"].includes(d.freshness.mode), "freshness.mode", "must be one of live, cached, static");
    if (d.freshness.mode === "cached") {
      req(typeof d.freshness.ttlSeconds === "number" && d.freshness.ttlSeconds > 0, "freshness.ttlSeconds", "must be positive number when mode=cached");
    }
  }

  // Trust signals
  req(isPlainObject(d.trustSignals), "trustSignals", "must be object");
  if (isPlainObject(d.trustSignals)) {
    if (d.trustSignals.evidenceFieldRequired !== undefined) {
      req(typeof d.trustSignals.evidenceFieldRequired === "boolean", "trustSignals.evidenceFieldRequired", "must be boolean");
    }
    if (d.trustSignals.dataSources !== undefined) {
      req(Array.isArray(d.trustSignals.dataSources), "trustSignals.dataSources", "must be array");
    }
  }

  // Marketplace metadata
  req(isPlainObject(d.marketplace), "marketplace", "must be object");
  if (isPlainObject(d.marketplace)) {
    if (d.marketplace.bazaar) {
      req(typeof d.marketplace.bazaar.discoverable === "boolean", "marketplace.bazaar.discoverable", "must be boolean");
    }
  }

  // Deprecation
  if (d.deprecation !== undefined && d.deprecation !== null) {
    req(isPlainObject(d.deprecation), "deprecation", "must be object or null");
    if (isPlainObject(d.deprecation)) {
      if (d.deprecation.deprecatedAt) req(ISO_DATETIME_RE.test(d.deprecation.deprecatedAt), "deprecation.deprecatedAt", "must be ISO 8601");
      if (d.deprecation.removalAt)    req(ISO_DATETIME_RE.test(d.deprecation.removalAt), "deprecation.removalAt", "must be ISO 8601");
    }
  }

  // Owner + support
  req(isPlainObject(d.owner), "owner", "must be object");
  if (isPlainObject(d.owner)) {
    req(typeof d.owner.name === "string" && d.owner.name.length > 0, "owner.name", "required");
    if (d.owner.wallet) req(EVM_ADDR_RE.test(d.owner.wallet), "owner.wallet", "must be 0x EVM address");
  }
  req(typeof d.supportUrl === "string" && /^https?:\/\//.test(d.supportUrl), "supportUrl", "must be http(s) URL");

  return { valid: errors.length === 0, errors };
}

export function assertValidDescriptor(d) {
  const r = validateAgenticToolDescriptor(d);
  if (!r.valid) throw new AgenticToolDescriptorError(d?.slug || "(unknown)", r.errors);
  return d;
}

/**
 * Validate an input object against a tool's inputSchema. Returns { valid, errors }.
 * Permissive (covers required, type, enum, pattern, format, min/max, additionalProperties).
 * Production deployments may swap in a strict validator (ajv) without changing the route layer.
 */
export function validateInput(schema, value) {
  return validateAgainstSchema(schema, value, "");
}

export function validateOutput(schema, value) {
  return validateAgainstSchema(schema, value, "");
}

function validateAgainstSchema(schema, value, path) {
  const errors = [];
  const add = (p, msg) => errors.push({ path: p, msg });

  if (!isPlainObject(schema)) return { valid: true, errors: [] };

  const checkType = (v, t) => {
    if (t === "string") return typeof v === "string";
    if (t === "integer") return typeof v === "number" && Number.isInteger(v);
    if (t === "number") return typeof v === "number" && Number.isFinite(v);
    if (t === "boolean") return typeof v === "boolean";
    if (t === "array") return Array.isArray(v);
    if (t === "object") return isPlainObject(v);
    if (t === "null") return v === null;
    return true;
  };

  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some(t => checkType(value, t))) {
      add(path || "(root)", `expected type ${types.join("|")}`);
      return { valid: false, errors };
    }
  }

  if (schema.enum && !schema.enum.includes(value)) {
    add(path || "(root)", `must be one of ${JSON.stringify(schema.enum)}`);
  }

  if (typeof value === "string") {
    if (schema.minLength != null && value.length < schema.minLength) add(path, `length < ${schema.minLength}`);
    if (schema.maxLength != null && value.length > schema.maxLength) add(path, `length > ${schema.maxLength}`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) add(path, `does not match pattern ${schema.pattern}`);
    if (schema.format === "uri" && !/^https?:\/\//.test(value)) add(path, "must be http(s) URL");
    if (schema.format === "date-time" && !ISO_DATETIME_RE.test(value)) add(path, "must be ISO 8601 date-time");
    if (schema.format === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(value)) add(path, "must be ISO date");
  }

  if (typeof value === "number") {
    if (schema.minimum != null && value < schema.minimum) add(path, `< ${schema.minimum}`);
    if (schema.maximum != null && value > schema.maximum) add(path, `> ${schema.maximum}`);
  }

  if (Array.isArray(value)) {
    if (schema.minItems != null && value.length < schema.minItems) add(path, `items < ${schema.minItems}`);
    if (schema.maxItems != null && value.length > schema.maxItems) add(path, `items > ${schema.maxItems}`);
    if (schema.items) {
      value.forEach((item, i) => {
        const sub = validateAgainstSchema(schema.items, item, `${path}[${i}]`);
        sub.errors.forEach(e => errors.push(e));
      });
    }
  }

  if (isPlainObject(value)) {
    if (Array.isArray(schema.required)) {
      for (const k of schema.required) {
        if (!(k in value)) add(`${path}.${k}`, "required");
      }
    }
    if (isPlainObject(schema.properties)) {
      for (const [k, sub] of Object.entries(schema.properties)) {
        if (k in value) {
          const r = validateAgainstSchema(sub, value[k], path ? `${path}.${k}` : k);
          r.errors.forEach(e => errors.push(e));
        }
      }
    }
    if (schema.additionalProperties === false && isPlainObject(schema.properties)) {
      for (const k of Object.keys(value)) {
        if (!(k in schema.properties)) add(`${path}.${k}`, "additional property not allowed");
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

export default {
  AGENTIC_TOOL_DESCRIPTOR_VERSION,
  MARKETPLACE_CATEGORIES,
  SUPPORTED_NETWORKS,
  validateAgenticToolDescriptor,
  assertValidDescriptor,
  validateInput,
  validateOutput,
  AgenticToolDescriptorError,
};
