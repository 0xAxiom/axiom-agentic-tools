# Security Policy

## Supported versions

Active development happens on `main`. Only the latest minor of the deployed
package receives security fixes. Older versions are not patched.

| Version | Status |
|---|---|
| 0.1.x | ✅ supported |
| < 0.1 | ❌ unsupported |

## Reporting a vulnerability

**Do not open a public issue for security problems.**

Report privately via either of:

- **GitHub Private Vulnerability Reporting** — preferred. Open
  [github.com/0xAxiom/axiom-agentic-tools/security/advisories/new](https://github.com/0xAxiom/axiom-agentic-tools/security/advisories/new).
  GitHub will route the report and let us collaborate on a fix in private.
- **Email** — `security@clawbots.org` (PGP optional; ask for our key in the
  first message if you want to encrypt).

Please include:

1. The affected endpoint, file, or commit (`@main` or a tag).
2. Reproduction steps or a proof-of-concept request.
3. Expected vs. observed behavior.
4. Whether the issue is exploitable in production at `agentic.clawbots.org`
   or only in a forked deployment.

You can expect:

- An initial acknowledgement within **3 business days**.
- A triage decision (accept / decline / need-more-info) within **7 business days**.
- A fix or mitigation timeline within **14 business days** for confirmed issues.
- A coordinated disclosure window of up to **90 days** from triage.

## Scope

In scope:

- The HTTP API in `api/`, including the x402 paywall in `api/_lib/gate.mjs`
  and `api/_lib/x402.mjs`.
- The MCP server in `api/_lib/mcp.mjs`.
- The 5 tools under `tools/<slug>/`.
- Generated discovery surfaces under `public/.well-known/`.
- Build scripts in `scripts/` that ship code to production
  (`generate-manifest.mjs`, `validate.mjs`).

Out of scope:

- Wallet-side issues for callers funding x402 payments (use a hardware wallet
  or a dedicated hot wallet — never your main key).
- Vulnerabilities in upstream dependencies — please file those upstream and
  open a low-priority issue here to track the bump.
- Denial-of-service against the public deployment that requires sustained
  load beyond hobbyist-tier traffic.
- Findings that require a privileged position on the operator's machine
  (e.g. local file read, Keychain access).

## Reporter recognition

Confirmed reports get credit in the release notes for the fix release unless
you ask to remain anonymous. We do not currently run a paid bug bounty.

## Security best practices for contributors

When you open a PR, please confirm:

- [ ] No real API keys, private keys, mnemonics, or tokens in any committed
      file (including tests and fixtures).
- [ ] No machine-specific paths (`/Users/`, `/home/`, `~/Github/…`) in source
      or docs.
- [ ] New endpoints either inherit `createAgenticRoute(spec, handler)` (which
      runs CORS + input validation + the x402 gate) or document explicitly
      why they bypass it.
- [ ] User-supplied URLs that this server fetches are validated against the
      SSRF block list in `api/_lib/safe-fetch.mjs` (no localhost, no
      `.internal`, no link-local).
- [ ] Logs do not include `x-payment` payloads, raw EIP-3009 signatures, or
      any field derived from a private key.

Thanks for helping keep this surface safe.
