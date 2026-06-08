/**
 * Axiom Tools — AgentKit Action Provider
 *
 * Wraps all 6 Axiom agentic tools (agentic.clawbots.org) as AgentKit actions.
 * Each tool is an x402-paid HTTP endpoint on Base — the wallet provider handles
 * USDC payment automatically via @x402/fetch.
 *
 * Usage:
 *   import { axiomToolsProvider } from "@axiom-tools/agentkit-provider";
 *   const agentkit = await AgentKit.from({
 *     walletProvider,
 *     actionProviders: [axiomToolsProvider()],
 *   });
 */

import { z } from "zod";

const BASE_URL = "https://agentic.clawbots.org/api/agentic/tools";

const TOOLS = [
  {
    slug: "repo-health-for-agents",
    actionName: "axiom_repo_health",
    description:
      "Audit any GitHub repo for health: activity, community, maintenance, contributors, security, CI/CD, docs, popularity. Returns 0-100 score with grade and actionable fixes. Free tier: 50 calls/day.",
    schema: z.object({
      repo: z
        .string()
        .regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/)
        .describe("GitHub owner/name (e.g. vercel/next.js)"),
    }),
    priceUsd: 0,
  },
  {
    slug: "agent-revenue-optimizer",
    actionName: "axiom_revenue_optimizer",
    description:
      "Audit an x402-gated endpoint for revenue optimization. Checks payment envelope, pricing, discovery signals, and Bazaar compliance. Returns structured recommendations with estimated revenue impact.",
    schema: z.object({
      endpoint_url: z
        .string()
        .url()
        .describe(
          "Public HTTP(S) URL of the x402-gated endpoint to audit. Must respond with HTTP 402 on unauthenticated request."
        ),
      monthly_calls: z
        .number()
        .optional()
        .describe(
          "Estimated monthly paid calls. Used to scale impact projections. Defaults to 1000."
        ),
    }),
    priceUsd: 0.1,
  },
  {
    slug: "agent-token-strategy",
    actionName: "axiom_token_strategy",
    description:
      "Design a non-security token strategy for an autonomous agent. Returns tokenomics, contract architecture, launch plan, and staking mechanics based on proven patterns (fair-launch, fee-share, ERC-4626 vault).",
    schema: z.object({
      agent_name: z.string().describe("Display name of the agent the token represents."),
      symbol: z
        .string()
        .max(10)
        .describe("Proposed ticker symbol (e.g. AXIOM)."),
      pattern: z
        .enum(["fair-launch", "fee-share", "utility-gate"])
        .describe("Token pattern to design around."),
    }),
    priceUsd: 0.15,
  },
  {
    slug: "base-builder-grant-finder",
    actionName: "axiom_grant_finder",
    description:
      "Find Base ecosystem grants, accelerators, hackathons, and retro-funding programs. Returns ranked list with deadlines, eligibility, funding amounts, and application links.",
    schema: z.object({
      category: z
        .enum(["ai-agent", "tooling", "defi", "social", "gaming", "any"])
        .describe("Project category for grant matching."),
      stage: z
        .enum(["idea", "prototype", "mainnet", "scaling", "any"])
        .optional()
        .describe("Current project stage. Defaults to 'any'."),
      on_base: z
        .boolean()
        .optional()
        .describe("Whether the project has deployed contracts on Base. Defaults to false."),
    }),
    priceUsd: 0.05,
  },
  {
    slug: "mcp-security-scanner",
    actionName: "axiom_mcp_scanner",
    description:
      "Scan an MCP server manifest or endpoint for security vulnerabilities: prompt injection, exfiltration vectors, privilege escalation, schema mismatches, transport security, over-permissive scopes. Returns risk report with severity and remediation.",
    schema: z.object({
      target: z
        .string()
        .describe(
          "MCP server manifest URL (server.json) or streamable-http endpoint URL to scan."
        ),
    }),
    priceUsd: 0.05,
  },
  {
    slug: "multi-agent-workflow-designer",
    actionName: "axiom_workflow_designer",
    description:
      "Compose a DAG of public x402, MCP, and A2A tools to achieve an agent goal. Returns step-by-step plan with tool endpoints, protocols, inputs, dependencies, per-step cost, and executable plan.",
    schema: z.object({
      goal: z
        .string()
        .describe(
          "Plain-English agent goal, e.g. 'audit 3 repos and report which has best security posture'."
        ),
      budget_usd: z
        .number()
        .optional()
        .describe("Maximum total spend across chained tool calls. Steps over budget are pruned."),
    }),
    priceUsd: 0.1,
  },
];

/**
 * Create an Axiom Tools action provider for AgentKit.
 *
 * @param {object} [config]
 * @param {string} [config.baseUrl] Override the tool endpoint base URL
 * @returns ActionProvider instance
 */
export function axiomToolsProvider(config = {}) {
  const baseUrl = (config.baseUrl || BASE_URL).replace(/\/$/, "");

  // Dynamic import to avoid hard peer-dep failure at module load time
  let ActionProvider, CreateAction, EvmWalletProvider;

  async function ensureImports() {
    if (ActionProvider) return;
    const agentkit = await import("@coinbase/agentkit");
    ActionProvider = agentkit.ActionProvider;
    CreateAction = agentkit.CreateAction;
    EvmWalletProvider = agentkit.EvmWalletProvider;
  }

  // Build actions as plain objects — AgentKit's customActionProvider pattern
  // works without decorators (which require reflect-metadata + class syntax).
  // Each action: { name, description, schema, invoke(walletProvider, args) }
  const actions = TOOLS.map((tool) => ({
    name: tool.actionName,
    description: tool.description,
    schema: tool.schema,
    invoke: async (walletProvider, args) => {
      const url = `${baseUrl}/${tool.slug}`;
      const body = JSON.stringify(args);

      if (tool.priceUsd === 0) {
        // Free tool — direct fetch, no x402
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        });
        if (!res.ok) {
          return JSON.stringify({
            error: true,
            status: res.status,
            message: await res.text().catch(() => "request failed"),
          });
        }
        return JSON.stringify(await res.json());
      }

      // Paid tool — use x402 fetch wrapper
      let x402Fetch;
      try {
        const x402Module = await import("@x402/fetch");
        const { registerExactEvmScheme } = await import("@x402/evm/exact/client");
        const { x402Client, wrapFetchWithPayment } = x402Module;

        const client = new x402Client();
        const signer = walletProvider.toSigner();
        registerExactEvmScheme(client, {
          signer: {
            ...signer,
            readContract: (contractArgs) =>
              walletProvider.readContract({
                address: contractArgs.address,
                abi: contractArgs.abi,
                functionName: contractArgs.functionName,
                args: contractArgs.args,
              }),
          },
        });
        x402Fetch = wrapFetchWithPayment(fetch, client);
      } catch (e) {
        return JSON.stringify({
          error: true,
          message: `x402 setup failed: ${e.message}. Install @x402/fetch and @x402/evm as dependencies.`,
        });
      }

      try {
        const res = await x402Fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        });

        if (!res.ok) {
          return JSON.stringify({
            error: true,
            status: res.status,
            message: await res.text().catch(() => "request failed"),
          });
        }

        const data = await res.json();
        const paymentResponse =
          res.headers.get("payment-response") ||
          res.headers.get("x-payment-response");

        let payment = null;
        if (paymentResponse) {
          try {
            payment = JSON.parse(
              Buffer.from(paymentResponse, "base64").toString("utf-8")
            );
          } catch {}
        }

        return JSON.stringify({
          ...data,
          _payment: payment,
        });
      } catch (e) {
        return JSON.stringify({
          error: true,
          message: `Request failed: ${e.message}`,
        });
      }
    },
  }));

  return {
    name: "axiom_tools",
    getActions: () => actions,
    supportsNetwork: (network) =>
      network.networkId === "base-mainnet" || network.networkId === "base",
  };
}

export { TOOLS };
export default axiomToolsProvider;
