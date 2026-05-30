/**
 * Code-sample generator for tool descriptors.
 *
 * Drops first-call construction time from minutes (read x402 docs, craft
 * EIP-3009 payload by hand) to seconds (copy + paste).
 *
 * Three samples per tool: shell/curl (sees the 402 envelope), TypeScript
 * with x402-fetch (Coinbase's official paying client), Python with x402.
 */

const PUBLIC_BASE_URL = "https://agentic.clawbots.org";

function endpointFor(slug) {
  return `${PUBLIC_BASE_URL}/api/agentic/tools/${slug}`;
}

function escapeShell(s) {
  return s.replace(/'/g, `'\\''`);
}

/**
 * @param {object} args
 * @param {string} args.slug
 * @param {object} args.exampleInput
 * @returns {Array<{ lang, client, code }>}
 */
export function buildCodeSamples({ slug, exampleInput }) {
  const url = endpointFor(slug);
  const inputJson = JSON.stringify(exampleInput, null, 2);
  const inputOneLine = JSON.stringify(exampleInput);

  return [
    {
      lang: "shell",
      client: "curl",
      title: "Probe the 402 envelope (no payment)",
      code: [
        `# 1. See the x402 envelope this endpoint emits.`,
        `curl -i -X POST '${url}' \\`,
        `  -H 'content-type: application/json' \\`,
        `  -d '${escapeShell(inputOneLine)}'`,
        ``,
        `# Returns HTTP 402 with the accepts[] block describing the USDC`,
        `# transfer-with-authorization to sign. Pay with x402-fetch below.`,
      ].join("\n"),
    },
    {
      lang: "typescript",
      client: "x402-fetch",
      title: "Pay and call from TypeScript (Node 20+)",
      code: [
        `// npm i x402-fetch viem`,
        `import { wrapFetchWithPayment } from "x402-fetch";`,
        `import { createWalletClient, http, privateKeyToAccount } from "viem";`,
        `import { base } from "viem/chains";`,
        ``,
        `const account = privateKeyToAccount(process.env.X402_PRIVATE_KEY);`,
        `const wallet  = createWalletClient({ account, chain: base, transport: http() });`,
        `const fetchPay = wrapFetchWithPayment(fetch, wallet);`,
        ``,
        `const r = await fetchPay("${url}", {`,
        `  method: "POST",`,
        `  headers: { "content-type": "application/json" },`,
        `  body: JSON.stringify(${inputJson}),`,
        `});`,
        `console.log(r.headers.get("x-payment-response"));  // base64 settle receipt`,
        `console.log(await r.json());                       // tool output`,
      ].join("\n"),
    },
    {
      lang: "python",
      client: "x402",
      title: "Pay and call from Python",
      code: [
        `# pip install x402 web3`,
        `import json, os`,
        `from x402 import X402Client`,
        ``,
        `client = X402Client(private_key=os.environ["X402_PRIVATE_KEY"], network="base")`,
        ``,
        `resp = client.post(`,
        `    "${url}",`,
        `    json=${inputJson.replace(/\bnull\b/g, "None").replace(/\btrue\b/g, "True").replace(/\bfalse\b/g, "False")},`,
        `)`,
        `print(resp.headers.get("x-payment-response"))  # settle receipt`,
        `print(resp.json())                              # tool output`,
      ].join("\n"),
    },
  ];
}

/**
 * MCP client config snippet — one-line install for Claude Code / Cursor / Cline.
 */
export function buildMcpClientConfig() {
  return {
    claudeCode: `claude mcp add --transport http axiom https://agentic.clawbots.org/api/agentic/mcp`,
    cursorJson: {
      "axiom-agentic-tools": {
        url: "https://agentic.clawbots.org/api/agentic/mcp",
      },
    },
    clineJson: {
      mcpServers: {
        "axiom-agentic-tools": {
          url: "https://agentic.clawbots.org/api/agentic/mcp",
          transport: "streamable-http",
        },
      },
    },
  };
}

export default { buildCodeSamples, buildMcpClientConfig };
