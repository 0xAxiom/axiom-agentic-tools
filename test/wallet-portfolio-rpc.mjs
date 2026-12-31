import assert from "node:assert/strict";
import { handler } from "../tools/wallet-portfolio/handler.mjs";

const originalFetch = globalThis.fetch;

try {
  await assert.rejects(
    () => handler({ input: { address: "not-an-address" } }),
    error => error.code === "bad_input",
  );

  globalThis.fetch = async (url) => {
    if (String(url).startsWith("https://mainnet.base.org")) {
      return new Response(JSON.stringify([
        { jsonrpc: "2.0", id: 1, result: "0x0" },
        { jsonrpc: "2.0", id: 2, error: { code: -32000, message: "execution reverted" } },
        { jsonrpc: "2.0", id: 3, result: "0x0" },
        { jsonrpc: "2.0", id: 4, result: "0x0" },
        { jsonrpc: "2.0", id: 5, result: "0x0" },
      ]), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({ coins: {} }), { status: 200 });
  };

  await assert.rejects(
    () => handler({ input: { address: "0x0000000000000000000000000000000000000001" } }),
    error => error.code === "upstream_unavailable" && /RPC method failed/.test(error.message),
  );

  globalThis.fetch = async (url) => {
    if (String(url).startsWith("https://mainnet.base.org")) {
      return new Response(JSON.stringify([
        { jsonrpc: "2.0", id: 6, result: "0x0" },
        { jsonrpc: "2.0", id: 7, result: "0x0" },
        { jsonrpc: "2.0", id: 8, result: "0x0" },
        { jsonrpc: "2.0", id: 9, result: "0x0" },
        { jsonrpc: "2.0", id: 10, result: "0x0" },
      ]), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({ coins: {} }), { status: 200 });
  };

  const result = await handler({ input: { address: "0x0000000000000000000000000000000000000001" } });
  assert.equal(result.tokens.length, 5);
  assert.equal(result.total_usd, 0);
  console.log("wallet-portfolio RPC error/incomplete-batch regression: pass");
} finally {
  globalThis.fetch = originalFetch;
}
