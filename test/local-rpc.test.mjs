import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { test } from "node:test";
import { serve } from "../scripts/serve.mjs";

test("a stale local tab cannot send RPC requests to a restarted demo", async (t) => {
  let forwarded = 0;
  const upstream = createServer((req, res) => {
    req.resume();
    forwarded++;
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", result: "0x7a69", id: 1 }));
  });
  upstream.listen(0, "127.0.0.1");
  t.after(() => upstream.close());
  await once(upstream, "listening");

  const config = { instanceId: "current", actors: {} };
  const server = await serve({
    config, rpcUrl: `http://127.0.0.1:${upstream.address().port}`, host: "127.0.0.1", port: 0,
  });
  t.after(() => server.close());
  const origin = `http://127.0.0.1:${server.address().port}`;
  const request = (suffix) => fetch(`${origin}/local-rpc${suffix}`, {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", method: "eth_chainId", params: [], id: 1 }),
  });

  for (const suffix of ["", "?demo=previous"]) {
    const response = await request(suffix);
    assert.equal(response.status, 409);
    assert.match(await response.text(), /restarted/);
  }
  assert.equal(forwarded, 0);
  const current = await request("?demo=current");
  assert.equal(current.status, 200);
  assert.equal((await current.json()).result, "0x7a69");
  assert.equal(forwarded, 1);
});
