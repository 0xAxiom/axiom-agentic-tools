# AgenticToolDescriptor v1

> The canonical shape every `tools/<slug>/spec.mjs` MUST export.
> Validated at boot (`api/_lib/registry.mjs`) and at prebuild
> (`scripts/generate-manifest.mjs`).

Authoritative validator: `api/_lib/descriptor.mjs`.

## Required fields

| Field | Type | Constraint |
|---|---|---|
| `slug` | string | kebab-case `[a-z0-9]+(-[a-z0-9]+)*`. Must match the dir name. |
| `name` | string | 1..64 chars. Human-readable display name. |
| `version` | string | semver `MAJOR.MINOR.PATCH[-pre]`. |
| `category` | enum | One of `inference`, `data`, `media`, `search`, `social`, `infrastructure`, `trading`, `agent-business-intelligence`, `agent-tokenomics`, `agent-orchestration`, `agent-builder-tooling`, `agent-funding-discovery`. Drives marketplace category bucket. |
| `description` | string | 20..1024 chars. Human-readable. |
| `agentReadableSummary` | string | 20..240 chars, **imperative voice**, **no em-dashes**. This is what Bazaar / agentic.market rank against. |
| `priceUsd` | number | 0..1000 (cents are fine, e.g. 0.05). Atomic USDC computed at build time. |
| `x402` | object | `{ network, asset, payTo, maxTimeoutSeconds }`. `network` ∈ `base`, `base-sepolia`, `avalanche`, `avalanche-fuji`, `iotex`. `asset` and `payTo` must be `0x` EVM addresses. `maxTimeoutSeconds` 30..600 (recommended 60 for cheap, 120 for expensive). |
| `inputSchema` | JSON Schema draft-07 | Validated at the route layer. **400 returned before 402 on invalid input.** Set `additionalProperties: false`. |
| `outputSchema` | JSON Schema draft-07 | Validated AFTER handler runs. Handler that drifts triggers 500. Set `additionalProperties: false`. |
| `examples` | array | ≥1 `{ input, output }` pair. The first example powers the OpenAPI example AND the Bazaar `info.output.example`. |
| `tags` | string[] | ≤16 items, each ≤32 chars. |
| `latencySlaMs` | number | 50..60000. Surface SLA for monitoring + caller expectations. |
| `freshness` | object | `{ mode: 'live'\|'cached'\|'static', ttlSeconds?: number }`. `cached` requires `ttlSeconds`. |
| `trustSignals` | object | At minimum `{ evidenceFieldRequired: true, dataSources: [...] }`. Listed in the manifest as a quality signal. |
| `marketplace` | object | `{ bazaar: { discoverable: true }, agenticMarket: { eligible: true } }`. Other surfaces (mcpRegistry, smithery, x402Index) fall back to sensible defaults in the manifest generator. |
| `deprecation` | object \| null | `null` for active. `{ deprecatedAt, removalAt, successorSlug }` to wind down. Past `removalAt` returns HTTP 410. |
| `owner` | object | `{ name, wallet? }`. `wallet` is the operator's Base treasury (not the payTo — that's server config). |
| `supportUrl` | URL | http(s). Where complaints land. |

## Example

```js
// tools/agent-revenue-optimizer/spec.mjs
export const spec = {
  slug: "agent-revenue-optimizer",
  name: "Agent Revenue Optimizer",
  version: "0.1.0",
  category: "agent-business-intelligence",
  description: "Audit an x402 endpoint URL and return a prioritized revenue plan with pricing, bundling, and discoverability fixes scored by expected lift.",
  agentReadableSummary: "Audit an x402 endpoint and return a prioritized revenue plan with pricing, bundling, and discoverability fixes scored by expected lift.",
  priceUsd: 0.10,
  x402: {
    network: "base",
    asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    payTo: "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5",
    maxTimeoutSeconds: 60,
  },
  inputSchema: { /* JSON Schema draft-07 */ },
  outputSchema: { /* JSON Schema draft-07 */ },
  examples: [
    { input: { endpoint_url: "https://www.clawbots.org/api/tools/gas-oracle" },
      output: { /* matches outputSchema */ } },
  ],
  tags: ["x402", "audit", "revenue", "discoverability", "agent-marketplace"],
  latencySlaMs: 2500,
  freshness: { mode: "live" },
  trustSignals: {
    evidenceFieldRequired: true,
    dataSources: ["the endpoint_url itself", "the host's /.well-known/", "a curated benchmark table"],
  },
  marketplace: {
    bazaar: { discoverable: true },
    agenticMarket: { eligible: true },
  },
  deprecation: null,
  owner: { name: "Axiom", wallet: "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5" },
  supportUrl: "https://github.com/0xAxiom/axiom-agentic-tools/issues",
};
```

## Handler contract

```js
// tools/agent-revenue-optimizer/handler.mjs
export async function handler({ input, tier, requestId, slug, payment }) {
  // input is already validated against spec.inputSchema
  // tier is "payment" for paid calls (always, in this lane)
  // requestId echoes back in logs
  // payment is { type: "x402", wallet, transaction, verified: true } when paid
  // return value is validated against spec.outputSchema — drift triggers 500
  return { /* matches spec.outputSchema */ };
}
```

Throw `new AgenticToolError(code, detail)` from `api/_lib/errors.mjs`
for typed failures:

- `bad_input` — semantic input failure (already-validated input passed
  the schema but is otherwise unusable).
- `upstream_unavailable` — external dependency down (Base RPC, GitHub
  API, etc.). Returns HTTP 502.
- `upstream_rejected` — external API returned an error (rate limit,
  4xx).
- `upstream_timeout` — external API timed out.
- `upstream_too_large` — external response exceeded a size cap.
- `rate_limited` — caller-side rate limit hit.
- `tool_error` — anything else (becomes HTTP 500).

The route layer logs the raw error + redacts to the safe envelope.

## Risk-of-generic-output guardrail

The architect's review of these tools called out an MVP requirement:
**outputs must NOT be free-form LLM text**. To enforce this:

1. Every closed-enum field in `outputSchema` MUST be enforced in the
   handler — use a `const ENUM = [...]` and assert before returning.
2. Required evidence fields (URL probed, file path, commit SHA,
   transaction hash, observed value) MUST be set to concrete strings.
   Empty strings + placeholders fail validation.
3. Outputs that need external data must throw `upstream_unavailable`
   on data-source failure, never fabricate.
4. Curated datasets (grant lists, tool catalogs) live as inline
   constants in `handler.mjs` with a top-of-file `SOURCES:` comment
   block enumerating every URL the data was sourced from.

The validator does NOT enforce 3 and 4 — those are review-level
discipline. But `outputSchema` enforcement of 1 and 2 catches the
common slop pattern automatically.
