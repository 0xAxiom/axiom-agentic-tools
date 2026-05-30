# Discovery & Listing Playbook

> How agents find this lane. How to get listed on every surface that matters.

Source of all claims below: the 2026-05-29 discovery research pass.
Source URLs are at the bottom of each section.

## Surface map

| Surface | Indexer | Submission | Refresh |
|---|---|---|---|
| **agentic.market** | CDP facilitator → Bazaar → agentic.market frontend | implicit (no submit form); requires ≥1 successful CDP settle | ~6h ranking refresh |
| **x402 Bazaar** | CDP facilitator | `paymentRequirements.extensions.bazaar.discoverable: true` + ≥1 settle | ~6h |
| **402index.io** | own crawler | `.well-known/402index-verify.txt` for ownership | hourly health check |
| **MCP Registry** | `mcp-publisher` CLI | publish npm package + run `mcp-publisher publish` | on-publish |
| **Smithery** | own API | `PUT /servers/{qualifiedName}/releases` | on-publish |

## 1. agentic.market + x402 Bazaar

Coinbase's CDP facilitator at `api.cdp.coinbase.com` is BOTH the
payment verifier/settler AND the Bazaar indexer source. Switching to it
is the single highest-leverage discoverability change.

**Steps**:

1. **Set CDP env vars** (Vercel dashboard or `vercel env`):
   ```
   X402_FACILITATOR_URL=https://api.cdp.coinbase.com/platform/v2/x402
   CDP_API_KEY_ID=<from CDP dashboard>
   CDP_API_KEY_SECRET=<from CDP dashboard>
   ```
2. **Verify bazaar extension is present on every paid 402 envelope**.
   Already wired into `api/_lib/x402.mjs::buildPaymentRequirements`.
   `extensions.bazaar.discoverable === true`,
   `extensions.bazaar.info.description` is a natural-language sentence,
   `extensions.bazaar.info.input` references the JSON Schema,
   `extensions.bazaar.info.output.example` is a real example,
   `extensions.bazaar.schema` is the v2 schema URL,
   `extensions.bazaar.routeTemplate` is `/api/agentic/tools/:slug`.
3. **Make ≥1 paid call through CDP**. From any wallet (your own
   testnet wallet is fine to seed; production volume comes later).
   Indexing happens after the settle event. CDP's
   `EXTENSION-RESPONSES` header on `/verify` and `/settle` tells you
   whether Bazaar accepted your metadata (`success` / `processing` /
   `rejected`). Log this header in production.
4. **Wait ~6 hours**. Ranking signals update on that cadence.
5. **Query the Bazaar to confirm indexing**:
   ```
   GET https://api.cdp.coinbase.com/platform/v2/x402/discovery/search?query=<keyword>&network=eip155:8453
   GET https://api.cdp.coinbase.com/platform/v2/x402/discovery/merchant?payTo=0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5
   ```
6. **Keep at least one successful settle per 30 days per endpoint**.
   Otherwise the listing drops out for inactivity.

**Risks**:

- No public `POST /v1/services` submit API at `agentic.market` — assume
  it draws ONLY from the Bazaar index until proven otherwise.
- Bazaar quality ranking blends search relevance with 30-day buyer
  reach + volume + recency + metadata completeness. Generic
  descriptions rank low.

**Sources**:
- https://docs.cdp.coinbase.com/x402/bazaar
- https://www.coinbase.com/developer-platform/discover/launches/x402-bazaar
- https://www.coinbase.com/developer-platform/discover/launches/agentic-market

## 2. 402index.io

Auto-crawler. Verifies domain ownership before letting you edit listings.

**Steps**:

1. POST your domain to the 402index.io claim endpoint:
   ```
   POST https://402index.io/api/v1/claim
   { "domain": "axiom-agentic.vercel.app" }
   ```
2. Receive `{ token, verification_hash }`.
3. Replace `public/.well-known/402index-verify.txt` with **only the
   verification_hash** (no whitespace, no newlines beyond a single
   trailing one, file < 1 KB).
4. Commit + redeploy.
5. Trigger verification (from the same claim endpoint or 402index UI).
6. Use `{ domain, token }` in subsequent edit calls (name, description,
   category).

**Risks**:

- The file MUST be served directly from `/.well-known/402index-verify.txt`
  with no redirects, no auth, no middleware rewriting. `vercel.json`
  serves `/.well-known/*` as static files by default.
- Tokens are revocable. Keep them out of git; store in macOS Keychain
  via `security add-generic-password -s axiom.402INDEX_TOKEN -w ...`.

**Sources**:
- https://402index.io/
- https://402index.io/verify

## 3. MCP Registry

Official community registry. Reverse-DNS namespacing under your GitHub
identity.

**Steps**:

1. Publish an npm package for the server (even a small wrapper).
   Add `mcpName` to its `package.json`:
   ```json
   { "mcpName": "io.github.0xAxiom/axiom-agentic-tools" }
   ```
2. Install `mcp-publisher` (`brew install modelcontextprotocol/tap/mcp-publisher`
   or via curl).
3. Run `mcp-publisher init` to scaffold `server.json`. Declare:
   ```json
   {
     "$schema": "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
     "name": "io.github.0xAxiom/axiom-agentic-tools",
     "description": "...",
     "version": "0.1.0",
     "repository": { "url": "https://github.com/0xAxiom/axiom-agentic-tools", "source": "github" },
     "remotes": [
       { "type": "streamable-http", "url": "https://axiom-agentic.vercel.app/api/agentic/mcp" }
     ]
   }
   ```
4. In a GitHub Actions workflow (preferred over a static PAT):
   ```yaml
   permissions: { id-token: write, contents: read }
   - run: mcp-publisher login github-oidc
   - run: mcp-publisher publish
   ```
5. Aggregators (mcp.so, glama.ai) pick you up passively within ~7 days.

**Risks**:

- OIDC claim only grants `io.github.<orgname>/*` when the workflow
  runs under that GitHub org. Confirm `0xAxiom` org ownership before
  the first publish.
- Don't use static PATs in CI — leakable.

**Sources**:
- https://github.com/modelcontextprotocol/registry
- https://github.com/modelcontextprotocol/registry/blob/main/docs/modelcontextprotocol-io/quickstart.mdx

## 4. Smithery

Independent registry. Does NOT auto-pull from MCP Registry.

**Steps**:

```bash
SMITHERY_API_KEY=$(security find-generic-password -a axiom -s smithery.SMITHERY_API_KEY -w)
curl -X PUT https://api.smithery.ai/servers/0xAxiom/axiom-agentic-tools/releases \
  -H "Authorization: Bearer $SMITHERY_API_KEY" \
  -F 'payload={
    "releaseType": "external",
    "name": "Axiom Agentic Tools",
    "description": "x402-paid Base-native agent tool surface.",
    "transport": "streamable-http",
    "mcpUrl": "https://axiom-agentic.vercel.app/api/agentic/mcp",
    "repositoryUrl": "https://github.com/0xAxiom/axiom-agentic-tools",
    "homepageUrl": "https://axiom-agentic.vercel.app",
    "toolCount": 5
  }'
```

Successful response is HTTP 202 with `{ deploymentId, status, mcpUrl, warnings[] }`.

**Risks**:

- External release type ties Smithery's reverse proxy to a specific
  `mcpUrl`. Pin a stable custom domain (e.g. `agentic.clawbots.org`)
  before submitting — re-link breaks the listing.

**Sources**:
- https://www.smithery.ai/docs/api-reference/servers/publish-a-server

## 5. Cross-link from clawbots.org

The existing `~/Github/axiom/website/public/.well-known/agent-card.json`
should grow a service entry pointing to this lane so the Axiom A2A surface
mentions both lanes. (This is a follow-up PR on the website repo; out of
scope for this lane's MVP.)

## Health-check expectations

External crawlers (402index hourly, UptimeRobot, custom monitors) hit
`GET /api/agentic/health`. Keep it under 1s and always 200. Body shape:

```json
{
  "ok": true,
  "ts": "2026-05-29T18:00:00Z",
  "commit": "abc123",
  "toolCount": 5,
  "facilitatorUrl": "https://api.cdp.coinbase.com/platform/v2/x402",
  "facilitatorIsCdp": true,
  "mcpProtocolVersion": "2025-11-25",
  "payTo": "0x523Eff3dB03938eaa31a5a6FBd41E3B9d23edde5",
  "network": "base",
  "asset": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"
}
```

If `facilitatorIsCdp` is `false` in production, agentic.market / Bazaar
indexing is broken. Alert on it.
