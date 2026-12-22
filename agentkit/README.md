# Axiom Tools — AgentKit Action Provider

Use [Axiom's agentic tools](https://agentic.clawbots.org) from any [Coinbase AgentKit](https://github.com/coinbase/agentkit) agent. 6 tools, x402-paid on Base (USDC), no API keys.

## Install

```bash
npm install @axiom-tools/agentkit-provider @coinbase/agentkit @x402/fetch @x402/evm
```

## Usage

```js
import { AgentKit } from "@coinbase/agentkit";
import { axiomToolsProvider } from "@axiom-tools/agentkit-provider";

const agentkit = await AgentKit.from({
  walletProvider,
  actionProviders: [
    axiomToolsProvider(),
  ],
});

// All 6 tools are now available as agent actions:
// axiom_repo_health, axiom_revenue_optimizer, axiom_token_strategy,
// axiom_grant_finder, axiom_mcp_scanner, axiom_workflow_designer
```

## Tools

| Action | Description | Price |
|--------|-------------|-------|
| `axiom_repo_health` | GitHub repo health audit (0-100 score, 8 categories) | Free |
| `axiom_revenue_optimizer` | x402 endpoint revenue optimization audit | $0.10 |
| `axiom_token_strategy` | Agent token strategy design (fair-launch, fee-share, utility-gate) | $0.15 |
| `axiom_grant_finder` | Base ecosystem grants, accelerators, hackathons finder | $0.05 |
| `axiom_mcp_scanner` | MCP server security vulnerability scanner | $0.05 |
| `axiom_workflow_designer` | Multi-agent workflow DAG composer | $0.10 |

## How it works

Each tool is an HTTP endpoint on `agentic.clawbots.org` gated by [x402](https://github.com/coinbase/x402) payment on Base. The action provider:

1. Calls the tool endpoint with the agent's input
2. For paid tools, uses `@x402/fetch` to handle the 402 challenge automatically
3. The agent's wallet provider signs the USDC payment on Base
4. Returns the tool response to the agent

Free tools (like `axiom_repo_health`) skip the payment flow entirely.

## Risk boundary

This provider turns Axiom HTTP tools into AgentKit actions. It does **not** provide wallet approval, spend limits, destination allowlists, or prompt-injection protection. The paid-tool flow is an x402 payment transport, not a wallet-policy layer: consumers must install approval and policy controls around the AgentKit execution path before a wallet provider can sign a payment or other wallet action.

In particular, do not treat the provider, `@x402/fetch`, or an Axiom tool response as authorization to move funds. Host applications remain responsible for filtering model-visible instructions, enforcing human approval where required, applying maximum-payment and destination policy, and deciding whether a paid tool may run at all.

## Documentation context

For current Base implementation context, implementors may use the official Markdown index at `https://docs.base.org/llms.txt`, the full corpus at `https://docs.base.org/llms-full.txt`, individual Markdown pages such as `https://docs.base.org/get-started/resources-for-ai-agents.md`, or the read-only documentation MCP at `https://docs.base.org/mcp`. These documentation retrieval paths provide context only. They are not wallet authority, signer authority, facilitator authority, custody authority, or spend authority, and they do not authorize this provider or a host application to move funds. Keep documentation retrieval separate from approval, signing, payment, and deployment controls.

All tools are registered on the [ERC-8257 tool registry](https://eips.ethereum.org/EIPS/eip-8257) on Base.

## License

MIT
