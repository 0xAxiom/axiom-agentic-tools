/**
 * Cold-start tool registry.
 *
 * On first import: scans tools/<slug>/spec.mjs, validates each descriptor,
 * dynamic-imports the sibling handler.mjs, builds a Map<slug, entry>.
 * Throws at boot if any spec fails validation (fail fast).
 *
 * Exposes:
 *   list()                       → spec[]
 *   get(slug)                    → { spec, handler, route } | undefined
 *   has(slug)                    → boolean
 *   size()                       → number
 *   invoke(slug, input, headers) → in-process dispatch returning { status, body, headers }
 *
 * invoke() is used by the MCP JSON-RPC handler so tools/call and the HTTP
 * surface go through the SAME route layer (one paywall enforcement site).
 */

import { readdirSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  assertValidDescriptor,
  AgenticToolDescriptorError,
} from "./descriptor.mjs";
import { createAgenticRoute } from "./route.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "../..");
const TOOLS_DIR = process.env.AXIOM_TOOLS_DIR || path.join(PROJECT_ROOT, "tools");

class Registry {
  constructor() {
    this.entries = new Map();
    this.loaded = false;
    this.loadPromise = null;
  }

  async load() {
    if (this.loaded) return;
    if (this.loadPromise) return this.loadPromise;
    this.loadPromise = this._load();
    await this.loadPromise;
  }

  async _load() {
    if (!existsSync(TOOLS_DIR)) {
      this.loaded = true;
      return;
    }
    const slugs = readdirSync(TOOLS_DIR).filter(name => {
      const full = path.join(TOOLS_DIR, name);
      return statSync(full).isDirectory() && existsSync(path.join(full, "spec.mjs"));
    });

    for (const slug of slugs) {
      const specPath = path.join(TOOLS_DIR, slug, "spec.mjs");
      const handlerPath = path.join(TOOLS_DIR, slug, "handler.mjs");
      const specMod = await import(pathToFileURL(specPath).href);
      const spec = specMod.spec || specMod.default;
      if (!spec) {
        throw new AgenticToolDescriptorError(slug, [{ path: "(file)", msg: "spec.mjs must export `spec` or default" }]);
      }
      assertValidDescriptor(spec);

      // If the spec declares a recurringHint, allow next_check_at on the
      // output without breaking additionalProperties:false. Route layer
      // injects the value at response time.
      if (spec.recurringHint && spec.outputSchema?.properties && spec.outputSchema?.additionalProperties === false) {
        if (!spec.outputSchema.properties.next_check_at) {
          spec.outputSchema.properties.next_check_at = {
            type: "string",
            format: "date-time",
            description: "ISO 8601 timestamp suggesting when the caller should re-invoke this tool. Derived from the tool's recurringHint.intervalSeconds.",
          };
        }
      }

      let handler = async () => { throw new Error("handler missing"); };
      let previewHandler = null;
      if (existsSync(handlerPath)) {
        const handlerMod = await import(pathToFileURL(handlerPath).href);
        handler = handlerMod.handler || handlerMod.default;
        if (typeof handler !== "function") {
          throw new Error(`tools/${slug}/handler.mjs must export 'handler' or default function`);
        }
        if (typeof handlerMod.previewHandler === "function") {
          previewHandler = handlerMod.previewHandler;
        }
      }

      const route = createAgenticRoute(spec, handler, { previewHandler });
      this.entries.set(spec.slug, { spec, handler, previewHandler, route });
    }
    this.loaded = true;
  }

  list()       { return [...this.entries.values()].map(e => e.spec).sort((a, b) => a.slug.localeCompare(b.slug)); }
  get(slug)    { return this.entries.get(slug); }
  has(slug)    { return this.entries.has(slug); }
  size()       { return this.entries.size; }

  /**
   * In-process invoke for the MCP path. Constructs a Node-style req/res
   * that the same createAgenticRoute pipeline consumes, then returns the
   * captured status/body/headers.
   */
  async invoke(slug, input, headers = {}) {
    await this.load();
    const entry = this.entries.get(slug);
    if (!entry) {
      return { status: 404, body: { success: false, code: "not_found", message: `unknown tool: ${slug}` }, headers: {} };
    }

    const captured = { status: 200, body: null, headers: {} };
    const req = {
      method: "POST",
      url: `/api/agentic/tools/${slug}`,
      headers: {
        host: process.env.PUBLIC_HOST || "axiom-agentic.vercel.app",
        "x-forwarded-proto": "https",
        ...headers,
      },
      query: {},
      body: input || {},
    };
    const res = {
      headersSent: false,
      status(code) { captured.status = code; return this; },
      setHeader(k, v) { captured.headers[k.toLowerCase()] = v; },
      getHeader(k) { return captured.headers[k.toLowerCase()]; },
      json(obj) { captured.body = obj; this.headersSent = true; return this; },
      end() { this.headersSent = true; return this; },
    };

    await entry.route(req, res);
    return captured;
  }
}

export const registry = new Registry();

export async function list()   { await registry.load(); return registry.list(); }
export async function get(slug) { await registry.load(); return registry.get(slug); }
export async function has(slug) { await registry.load(); return registry.has(slug); }
export async function size()    { await registry.load(); return registry.size(); }
export async function invoke(slug, input, headers) {
  await registry.load();
  return registry.invoke(slug, input, headers);
}

export default { registry, list, get, has, size, invoke };
