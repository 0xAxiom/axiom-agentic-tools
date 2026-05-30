#!/usr/bin/env bash
# Publish to Smithery (smithery.ai) as an external release.
# Requires SMITHERY_API_KEY in the environment OR macOS Keychain at:
#   security add-generic-password -s smithery.SMITHERY_API_KEY -a axiom -w '<key>'
#
# Spec: https://www.smithery.ai/docs/api-reference/servers/publish-a-server
#
# Run from anywhere:
#   bash scripts/publish-smithery.sh

set -euo pipefail

ORG="0xAxiom"
NAME="axiom-agentic-tools"
QUALIFIED="${ORG}/${NAME}"
MCP_URL="https://agentic.clawbots.org/api/agentic/mcp"

if [[ -z "${SMITHERY_API_KEY:-}" ]]; then
  if command -v security >/dev/null; then
    SMITHERY_API_KEY="$(security find-generic-password -a axiom -s smithery.SMITHERY_API_KEY -w 2>/dev/null || true)"
  fi
fi

if [[ -z "${SMITHERY_API_KEY:-}" ]]; then
  cat <<'EOF' >&2
SMITHERY_API_KEY not set.

To proceed:
  1. Sign in to smithery.ai and create an API key.
  2. Store it in Keychain:
       security add-generic-password -s smithery.SMITHERY_API_KEY -a axiom -w '<your-key>'
  3. Re-run this script.
EOF
  exit 2
fi

PAYLOAD=$(cat <<EOF
{
  "releaseType": "external",
  "name": "Axiom Agentic Tools",
  "description": "x402-paid, Base-native agent tool surface. Pay USDC on Base per call. No API keys, no accounts, no NFT pass. 5 deterministic tools (agent-revenue-optimizer, agent-token-strategy, multi-agent-workflow-designer, repo-health-for-agents, base-builder-grant-finder).",
  "transport": "streamable-http",
  "mcpUrl": "${MCP_URL}",
  "repositoryUrl": "https://github.com/${ORG}/${NAME}",
  "homepageUrl": "https://agentic.clawbots.org",
  "toolCount": 5
}
EOF
)

echo "==> publishing ${QUALIFIED} to Smithery"
RESP=$(curl -s -w "\nHTTP_STATUS=%{http_code}" \
  -X PUT "https://api.smithery.ai/servers/${QUALIFIED}/releases" \
  -H "Authorization: Bearer ${SMITHERY_API_KEY}" \
  -F "payload=${PAYLOAD}")
STATUS="${RESP##*HTTP_STATUS=}"
BODY="${RESP%HTTP_STATUS=*}"

echo "${BODY}"
echo "HTTP ${STATUS}"

if [[ "${STATUS}" != "202" && "${STATUS}" != "200" ]]; then
  echo "✗ Smithery publish failed (HTTP ${STATUS})" >&2
  exit 1
fi

echo "✓ Smithery accepted submission"
