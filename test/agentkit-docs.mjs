#!/usr/bin/env node
/**
 * Focused documentation boundary check for the AgentKit provider.
 *
 * The provider exposes paid HTTP actions, but wallet policy belongs to the
 * host application. Keep that distinction executable so docs cannot drift.
 */

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const readmePath = resolve(new URL("../agentkit/README.md", import.meta.url).pathname);
const readme = await readFile(readmePath, "utf8");

const required = [
  "## Risk boundary",
  "turns Axiom HTTP tools into AgentKit actions",
  "does **not** provide wallet approval",
  "spend limits",
  "destination allowlists",
  "prompt-injection protection",
  "paid-tool flow is an x402 payment transport, not a wallet-policy layer",
  "consumers must install approval and policy controls",
  "Host applications remain responsible",
  "## Documentation context",
  "https://docs.base.org/llms.txt",
  "https://docs.base.org/llms-full.txt",
  "https://docs.base.org/get-started/resources-for-ai-agents.md",
  "https://docs.base.org/mcp",
  "documentation retrieval paths provide context only",
  "not wallet authority",
  "signer authority",
  "facilitator authority",
  "custody authority",
  "spend authority",
  "Keep documentation retrieval separate from approval, signing, payment, and deployment controls",
];

const forbidden = [
  /the provider\s+(?:itself\s+)?(?:provides|enforces)\s+wallet approval/i,
  /the provider\s+(?:itself\s+)?(?:provides|enforces)\s+spend limits/i,
  /the provider\s+(?:itself\s+)?(?:provides|enforces)\s+destination allowlists/i,
  /the provider\s+(?:itself\s+)?(?:provides|enforces)\s+prompt-injection protection/i,
  /paid-tool flow\s+is\s+(?:the|a)\s+wallet-policy layer/i,
  /documentation retrieval\s+(?:provides|grants|is)\s+(?:wallet|signer|facilitator|custody|spend)\s+authority/i,
];

const missing = required.filter((needle) => !readme.includes(needle));
const violations = forbidden.filter((pattern) => pattern.test(readme));

if (missing.length || violations.length) {
  if (missing.length) console.error(`Missing documentation markers:\n- ${missing.join("\n- ")}`);
  if (violations.length) console.error(`Forbidden affirmative boundary claims:\n- ${violations.map(String).join("\n- ")}`);
  process.exit(1);
}

console.log(`✓ AgentKit risk-boundary documentation passed (${required.length} markers, ${forbidden.length} forbidden-claim guards)`);
