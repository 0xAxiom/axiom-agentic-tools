/**
 * Pure OpenAPI 3.1 builder. Same logic for prebuild AND runtime fallback.
 */

import { dollarsToAtomicUSDC, USDC_BASE_ADDR } from "../api/_lib/x402.mjs";
import { MCP_PROTOCOL_VERSION, MCP_SERVER_NAME, MCP_SERVER_VERSION } from "../api/_lib/mcp.mjs";
import { buildCodeSamples } from "../api/_lib/code-samples.mjs";

function baseUrl() {
  return (process.env.PUBLIC_BASE_URL || "https://agentic.clawbots.org").replace(/\/$/, "");
}

const ERROR_SCHEMA = {
  type: "object",
  required: ["success", "code", "message", "requestId"],
  properties: {
    success: { type: "boolean", const: false },
    code: { type: "string" },
    message: { type: "string" },
    requestId: { type: "string" },
  },
};

const X402_REQUIRED_SCHEMA = {
  type: "object",
  required: ["x402Version", "accepts"],
  properties: {
    x402Version: { type: "integer", const: 1 },
    error: { type: "string" },
    accepts: {
      type: "array",
      items: {
        type: "object",
        required: ["scheme", "network", "maxAmountRequired", "asset", "payTo", "resource", "description"],
        properties: {
          scheme: { type: "string", enum: ["exact"] },
          network: { type: "string", enum: ["base", "base-sepolia"] },
          maxAmountRequired: { type: "string" },
          asset: { type: "string" },
          payTo: { type: "string" },
          resource: { type: "string" },
          description: { type: "string" },
          mimeType: { type: "string" },
          maxTimeoutSeconds: { type: "integer" },
          outputSchema: { type: "object" },
          extra: { type: "object" },
          extensions: { type: "object" },
        },
      },
    },
  },
};

function pathItemForTool(spec, base) {
  const exampleInput = spec.examples?.[0]?.input || {};
  return {
    post: {
      operationId: spec.slug,
      summary: spec.name,
      description: spec.description,
      tags: spec.tags || [],
      "x-x402-price-usd": spec.priceUsd,
      "x-x402-amount-atomic": dollarsToAtomicUSDC(String(spec.priceUsd)),
      "x-x402-network": spec.x402.network,
      "x-x402-asset": spec.x402.asset,
      "x-x402-pay-to": spec.x402.payTo,
      "x-mcp-name": spec.slug,
      "x-bazaar-discoverable": !!spec.marketplace?.bazaar?.discoverable,
      "x-agentic-version": spec.version,
      "x-agentic-category": spec.category,
      "x-codeSamples": buildCodeSamples({ slug: spec.slug, exampleInput }),
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: spec.inputSchema,
            example: spec.examples?.[0]?.input || {},
          },
        },
      },
      responses: {
        "200": {
          description: "Tool call succeeded.",
          content: {
            "application/json": {
              schema: spec.outputSchema,
              example: spec.examples?.[0]?.output || {},
            },
          },
        },
        "400": {
          description: "Input validation failed. No payment was charged.",
          content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
        },
        "402": {
          description: "Payment required. Sign EIP-3009 USDC transferWithAuthorization and retry with X-PAYMENT header.",
          content: { "application/json": { schema: { $ref: "#/components/schemas/X402PaymentRequired" } } },
        },
        "500": {
          description: "Tool execution error.",
          content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
        },
      },
      security: [{ x402: [] }],
    },
  };
}

/**
 * @param {Array} specs
 * @param {object} opts { fallback? }
 */
export function buildOpenApi(specs, opts = {}) {
  const base = baseUrl();
  const paths = {};
  for (const spec of specs) {
    paths[`/tools/${spec.slug}`] = pathItemForTool(spec, base);
  }

  paths["/manifest"] = {
    get: {
      operationId: "getManifest",
      summary: "Aggregated AgenticToolDescriptor v1 catalog.",
      responses: { "200": { description: "OK", content: { "application/json": {} } } },
    },
  };
  paths["/openapi.json"] = {
    get: {
      operationId: "getOpenApi",
      summary: "This OpenAPI 3.1 schema.",
      responses: { "200": { description: "OK", content: { "application/json": {} } } },
    },
  };
  paths["/health"] = {
    get: {
      operationId: "getHealth",
      summary: "Health probe.",
      responses: { "200": { description: "OK", content: { "application/json": {} } } },
    },
  };
  paths["/mcp"] = {
    post: {
      operationId: "callMcp",
      summary: `MCP JSON-RPC server (protocolVersion ${MCP_PROTOCOL_VERSION}).`,
      description: "Methods: initialize, tools/list, tools/call, resources/list, prompts/list.",
      requestBody: { required: true, content: { "application/json": {} } },
      responses: { "200": { description: "JSON-RPC response", content: { "application/json": {} } } },
    },
  };

  return {
    openapi: "3.1.0",
    info: {
      title: "Axiom Agentic Tools",
      version: MCP_SERVER_VERSION,
      summary: "x402-paid, MCP-spoken, agentic-market-indexable tool surface on Base.",
      description: "Discovery: GET /manifest, /openapi.json, /.well-known/agentic/*. MCP: POST /mcp (2025-11-25). Pay: USDC on Base via CDP facilitator.",
      contact: { name: "Axiom", url: "https://www.clawbots.org" },
      license: { name: "MIT" },
    },
    servers: [{ url: `${base}/api/agentic` }],
    "x-fallback": !!opts.fallback,
    paths,
    components: {
      schemas: {
        Error: ERROR_SCHEMA,
        X402PaymentRequired: X402_REQUIRED_SCHEMA,
      },
      securitySchemes: {
        x402: {
          type: "http",
          scheme: "x402",
          description: `Sign EIP-3009 USDC transferWithAuthorization on Base (asset ${USDC_BASE_ADDR}) for the maxAmountRequired in the 402 envelope and resend the request with the resulting base64 payload in X-PAYMENT.`,
        },
      },
    },
  };
}

export default { buildOpenApi };
