import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { makeHostedTest } from "../server/hosted-test.mjs";

test("hosted Studio authenticates roles and dispatches only the synthetic quality workflow", async t => {
  const founder = "f".repeat(40);
  const tester = "t".repeat(40);
  const dispatches = [];
  const server = makeHostedTest({
    env: {
      STUDIO_FOUNDER_KEYS: founder,
      STUDIO_TESTER_KEYS: tester,
      STUDIO_ACTIONS_TOKEN: "mock-token",
    },
    request: async (url, options) => {
      const { pathname } = new URL(url);
      if (pathname === "/user") return Response.json({ login: "appsworld2027" });
      if (pathname.endsWith("/quality.yml/runs")) return Response.json({ workflow_runs: [] });
      assert.equal(pathname, "/repos/appsworld2027/parent-plus-ai-org/actions/workflows/quality.yml/dispatches");
      assert.equal(options.method, "POST");
      assert.equal(options.headers.Authorization, "Bearer mock-token");
      dispatches.push(JSON.parse(options.body));
      return new Response(null, { status: 204 });
    },
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = "http://127.0.0.1:" + server.address().port;
  const http = (path, options) => fetch(origin + path, options);
  const session = (key, requestOrigin = origin) => http("/api/session", {
    method: "POST",
    headers: { Origin: requestOrigin, "Content-Type": "application/json" },
    body: JSON.stringify({ key }),
  });
  assert.equal((await http("/healthz")).status, 200);
  assert.match(await (await http("/")).text(), /AI Org Studio/);
  assert.equal((await http("/api/quality")).status, 401);
  assert.equal((await session(tester, "https://another.example")).status, 403);
  assert.equal((await session("invalid")).status, 401);
  const testerSession = await session(tester);
  assert.deepEqual(await testerSession.json(), { role: "tester" });
  const testerCookie = testerSession.headers.get("set-cookie");
  assert.match(testerCookie, /Secure; HttpOnly; SameSite=Strict/);
  const testerHeaders = { Cookie: testerCookie.split(";")[0], Origin: origin };
  const info = await (await http("/api/quality", { headers: testerHeaders })).json();
  assert.equal(info.canRun, false);
  assert.equal((await http("/api/quality", { method: "POST", headers: testerHeaders })).status, 403);
  assert.equal((await http("/api/terminal", { headers: testerHeaders })).status, 404);
  const founderSession = await session(founder);
  const founderHeaders = { Cookie: founderSession.headers.get("set-cookie").split(";")[0] };
  assert.equal((await http("/api/quality", { method: "POST", headers: founderHeaders })).status, 403);
  founderHeaders.Origin = origin;
  const launch = await http("/api/quality", { method: "POST", headers: founderHeaders });
  assert.equal(launch.status, 202);
  assert.deepEqual(await launch.json(), { previousRunId: null });
  assert.equal((await http("/api/quality", { method: "POST", headers: founderHeaders })).status, 409);
  assert.deepEqual(dispatches, [{ ref: "main", inputs: { offline_fcc_probe: "true" } }]);
});
