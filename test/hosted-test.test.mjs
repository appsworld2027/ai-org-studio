import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { makeHostedTest } from "../server/hosted-test.mjs";

test("approved GitHub accounts share only the hosted offline dispatch permission", async t => {
  const origin = "https://studio.example";
  const dispatches = [];
  const server = makeHostedTest({
    env: {
      RENDER_EXTERNAL_URL: origin,
      STUDIO_GITHUB_CLIENT_ID: "mock-client",
      STUDIO_GITHUB_CLIENT_SECRET: "mock-client-secret",
      STUDIO_SESSION_SECRET: "s".repeat(48),
      STUDIO_GITHUB_USER_IDS: "1,2",
      STUDIO_ACTIONS_TOKEN: "mock-actions",
    },
    request: async (url, options) => {
      const { pathname } = new URL(url);
      if (pathname === "/login/oauth/access_token") {
        assert.ok(options.body.get("code_verifier"));
        assert.equal(options.body.get("redirect_uri"), origin + "/auth/github/callback");
        return Response.json({ access_token: options.body.get("code") });
      }
      if (pathname === "/user") {
        const identity = options.headers.Authorization.replace("Bearer ", "");
        return identity === "mock-actions" ? Response.json({ login: "appsworld2027" }) :
          Response.json({ login: "user-" + identity, id: Number(identity) });
      }
      if (pathname.endsWith("/quality.yml/runs")) return Response.json({ workflow_runs: [] });
      assert.equal(pathname, "/repos/appsworld2027/parent-plus-ai-org/actions/workflows/quality.yml/dispatches");
      assert.equal(options.method, "POST");
      assert.equal(options.headers.Authorization, "Bearer mock-actions");
      dispatches.push(JSON.parse(options.body));
      return new Response(null, { status: 204 });
    },
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = "http://127.0.0.1:" + server.address().port;
  const http = (path, options) => fetch(base + path, { redirect: "manual", ...options });
  const signIn = async (id, validState = true) => {
    const begin = await http("/auth/github");
    assert.equal(begin.status, 302);
    const redirect = new URL(begin.headers.get("location"));
    assert.equal(redirect.origin, "https://github.com");
    assert.equal(redirect.searchParams.get("code_challenge_method"), "S256");
    const state = validState ? redirect.searchParams.get("state") : "invalid";
    const stateCookie = begin.headers.getSetCookie()[0].split(";")[0];
    return http(`/auth/github/callback?state=${state}&code=${id}`, { headers: { Cookie: stateCookie } });
  };
  assert.equal((await http("/healthz")).status, 200);
  assert.match(await (await http("/")).text(), /Sign in with GitHub/);
  assert.equal((await http("/api/quality")).status, 401);
  assert.equal((await signIn(1, false)).headers.get("location"), "/?signin=invalid");
  assert.equal((await signIn(3)).headers.get("location"), "/?signin=denied");
  const headers = [];
  for (const id of [1, 2]) {
    const approval = await signIn(id);
    assert.equal(approval.headers.get("location"), "/");
    const session = approval.headers.getSetCookie()[1];
    assert.match(session, /Secure; HttpOnly; SameSite=Lax/);
    const auth = { Cookie: session.split(";")[0], Origin: origin };
    const info = await (await http("/api/quality", { headers: auth })).json();
    assert.equal(info.login, "user-" + id);
    assert.equal(info.canRun, true);
    assert.equal((await http("/api/terminal", { headers: auth })).status, 404);
    headers.push(auth);
  }
  assert.equal((await http("/api/quality", { method: "POST", headers: { ...headers[0], Origin: "https://elsewhere.example" } })).status, 403);
  assert.equal((await http("/api/quality", { method: "POST", headers: { Origin: origin } })).status, 401);
  assert.equal((await http("/api/quality", { method: "POST", headers: headers[1] })).status, 202);
  assert.equal((await http("/api/quality", { method: "POST", headers: headers[0] })).status, 409);
  assert.deepEqual(dispatches, [{ ref: "main", inputs: { offline_fcc_probe: "true" } }]);
  const logout = await http("/api/logout", { method: "POST", headers: headers[1] });
  assert.match(logout.headers.get("set-cookie"), /Max-Age=0/);
});

test("an incomplete hosted configuration exits before opening its port", () => {
  const start = spawnSync(process.execPath, ["server/hosted-test.mjs"], {
    env: {
      RENDER_EXTERNAL_URL: "https://studio.example",
      STUDIO_GITHUB_CLIENT_ID: "mock-id",
      STUDIO_GITHUB_CLIENT_SECRET: " ",
      STUDIO_SESSION_SECRET: "too-short",
    },
    encoding: "utf8",
    timeout: 5000,
  });
  assert.equal(start.status, 1);
  assert.match(start.stderr, /STUDIO_GITHUB_CLIENT_SECRET, STUDIO_SESSION_SECRET, STUDIO_ACTIONS_TOKEN/);
  assert.doesNotMatch(start.stderr, /too-short|mock-id/);
});
