#!/usr/bin/env bash
# publish-all.sh — unified post-deploy publish for agentic tools
#
# Sequences: build → IPFS pin (ERC-8004 agent URI) → MCP Registry → Smithery
# Run after pushing to main and confirming Vercel deploy succeeded.
#
# Env (loaded via with-secrets.sh):
#   NET_PRIVATE_KEY   — treasury key for setAgentURI tx
#   PINATA_JWT        — Pinata API JWT for IPFS pinning
#   SMITHERY_API_KEY  — Smithery publish key (optional, skips if missing)
#
# Usage:
#   ~/clawd/scripts/with-secrets.sh bash scripts/publish-all.sh
#   ~/clawd/scripts/with-secrets.sh bash scripts/publish-all.sh --skip-mcp
#   ~/clawd/scripts/with-secrets.sh bash scripts/publish-all.sh --dry-run

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

DRY_RUN=false
SKIP_MCP=false
SKIP_SMITHERY=false

for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=true ;;
    --skip-mcp) SKIP_MCP=true ;;
    --skip-smithery) SKIP_SMITHERY=true ;;
  esac
done

step() { printf "\n=== %s ===\n" "$1"; }
ok()   { printf "  ✓ %s\n" "$1"; }
skip() { printf "  ⏭ %s\n" "$1"; }
fail() { printf "  ✗ %s\n" "$1" >&2; }

# ─── Step 1: Build (regenerate manifests) ───
step "Build"
npm run build
ok "manifest.json + openapi.json + per-tool manifests regenerated"

# ─── Step 2: Validate ───
step "Validate"
npm run validate
ok "all descriptors + surfaces valid"

# ─── Step 3: IPFS pin + ERC-8004 agent URI update ───
step "IPFS / ERC-8004 Agent URI"
if [[ -z "${NET_PRIVATE_KEY:-}" ]]; then
  fail "NET_PRIVATE_KEY not set — skipping IPFS/agent URI"
elif [[ -z "${PINATA_JWT:-}" ]]; then
  fail "PINATA_JWT not set — skipping IPFS pin"
else
  if [[ "$DRY_RUN" == "true" ]]; then
    skip "dry-run: would pin agent-registration.json to IPFS and update agentURI"
  else
    node scripts/republish-agent-uri.mjs
    ok "IPFS pinned + agentURI checked/updated"
  fi
fi

# ─── Step 4: MCP Registry (requires GitHub Actions, triggered here via gh) ───
step "MCP Registry"
if [[ "$SKIP_MCP" == "true" ]]; then
  skip "skipped (--skip-mcp)"
elif ! command -v gh &>/dev/null; then
  fail "gh CLI not installed — run 'gh workflow run publish-mcp.yml' manually"
elif [[ "$DRY_RUN" == "true" ]]; then
  skip "dry-run: would trigger publish-mcp.yml workflow"
else
  gh workflow run publish-mcp.yml --repo 0xAxiom/axiom-agentic-tools
  ok "publish-mcp.yml workflow dispatched (check GitHub Actions for status)"
fi

# ─── Step 5: Smithery ───
step "Smithery"
if [[ "$SKIP_SMITHERY" == "true" ]]; then
  skip "skipped (--skip-smithery)"
elif [[ -z "${SMITHERY_API_KEY:-}" ]]; then
  skip "SMITHERY_API_KEY not set — skipping"
elif [[ "$DRY_RUN" == "true" ]]; then
  skip "dry-run: would publish smithery.yaml"
else
  bash scripts/publish-smithery.sh
  ok "published to Smithery"
fi

# ─── Summary ───
step "Done"
echo "Agentic tools publish pipeline complete."
echo ""
echo "Verify:"
echo "  agentic.clawbots.org/.well-known/agentic/manifest.json"
echo "  registry.modelcontextprotocol.io (after workflow completes)"
echo "  smithery.ai/servers (if Smithery was published)"
