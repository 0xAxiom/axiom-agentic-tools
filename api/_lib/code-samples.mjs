/**
 * Code-sample generator for tool descriptors.
 *
 * Drops first-call construction time from minutes (read x402 docs, craft
 * EIP-3009 payload by hand) to seconds (copy + paste).
 *
 * Three samples per tool: shell/curl (sees the 402 envelope), TypeScript with
 * @x402/fetch v2 (modern x402-foundation client), Python with x402 v2.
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
        `# Returns HTTP 402 with the v2 envelope (x402Version=2, network=eip155:8453).`,
        `# Read the PAYMENT-REQUIRED response header or the JSON body — same payload.`,
        `# Pay with @x402/fetch (below).`,
      ].join("\n"),
    },
    {
      lang: "typescript",
      client: "@x402/fetch",
      title: "Pay and call from TypeScript (Node 20+, modern x402 v2 SDK)",
      code: [
        `// npm i @x402/fetch @x402/evm viem`,
        `import { wrapFetchWithPayment, x402Client } from "@x402/fetch";`,
        `import { ExactEvmScheme } from "@x402/evm/exact/client";`,
        `import { privateKeyToAccount } from "viem/accounts";`,
        ``,
        `const account = privateKeyToAccount(process.env.X402_PRIVATE_KEY);`,
        `const client = new x402Client().register("eip155:8453", new ExactEvmScheme(account));`,
        `const fetchPay = wrapFetchWithPayment(fetch, client);`,
        ``,
        `const r = await fetchPay("${url}", {`,
        `  method: "POST",`,
        `  headers: { "content-type": "application/json" },`,
        `  body: JSON.stringify(${inputJson}),`,
        `});`,
        `console.log(r.headers.get("payment-response"));  // base64 settle receipt (v2)`,
        `console.log(await r.json());                     // tool output`,
      ].join("\n"),
    },
    {
      lang: "python",
      client: "x402",
      title: "Pay and call from Python (modern x402 v2 SDK)",
      code: [
        `# uv add 'x402[httpx,evm]'   # or: pip install 'x402[httpx,evm]'`,
        `import os, asyncio`,
        `from eth_account import Account`,
        `from x402 import x402Client`,
        `from x402.http.clients import x402HttpxClient`,
        `from x402.mechanisms.evm import EthAccountSigner`,
        `from x402.mechanisms.evm.exact.register import register_exact_evm_client`,
        ``,
        `async def main():`,
        `    client = x402Client()`,
        `    register_exact_evm_client(client, EthAccountSigner(Account.from_key(os.environ["EVM_PRIVATE_KEY"])))`,
        `    async with x402HttpxClient(client) as http:`,
        `        resp = await http.post("${url}", json=${inputJson.replace(/\bnull\b/g, "None").replace(/\btrue\b/g, "True").replace(/\bfalse\b/g, "False")})`,
        `        await resp.aread()`,
        `        print(resp.headers.get("payment-response"))  # settle receipt (v2)`,
        `        print(resp.json())                            # tool output`,
        ``,
        `asyncio.run(main())`,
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
