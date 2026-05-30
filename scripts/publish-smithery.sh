#!/usr/bin/env bash
# publish-smithery.sh
#
# Publishes the local smithery.yaml to Smithery's HTTP API.
#
# Requires SMITHERY_API_KEY to be present in the environment.
#
# Hint: read it from your own secret store. Examples:
#   export SMITHERY_API_KEY="$(cat ~/.smithery-key)"           # plaintext file
#   export SMITHERY_API_KEY="$(op item get smithery --fields api_key)"  # 1Password CLI
#   export SMITHERY_API_KEY="$(security find-generic-password \
#                              -a "$USER" -s 'smithery-api-key' -w)"   # macOS Keychain
#
# Get a key at https://smithery.ai → Settings → API keys.

set -euo pipefail

if [[ -z "${SMITHERY_API_KEY:-}" ]]; then
  cat >&2 <<EOF
SMITHERY_API_KEY not set.

  1. Get a key at https://smithery.ai → Settings → API keys.
  2. Export it as SMITHERY_API_KEY before running this script.

EOF
  exit 1
fi

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SMITHERY_YAML="${REPO_ROOT}/smithery.yaml"

if [[ ! -f "${SMITHERY_YAML}" ]]; then
  echo "smithery.yaml not found at ${SMITHERY_YAML}" >&2
  exit 1
fi

echo "Publishing $(grep '^name:' "${SMITHERY_YAML}" | awk '{print $2}') to Smithery…"

curl -fsS -X POST \
  -H "Authorization: Bearer ${SMITHERY_API_KEY}" \
  -H "Content-Type: application/yaml" \
  --data-binary "@${SMITHERY_YAML}" \
  https://api.smithery.ai/servers

echo
echo "Published. View at https://smithery.ai/servers"
