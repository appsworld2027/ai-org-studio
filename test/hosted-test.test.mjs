import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { once } from "node:events";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { makeHostedTest } from "../server/hosted-test.mjs";

test("approved testers can run offline checks while only the founder can submit pilot features", async t => {
  const origin = "https://studio.example";
  const dispatches = [];
  const intakeDispatches = [];
  const server = makeHostedTest({
    env: {
      RENDER_EXTERNAL_URL: origin,
      STUDIO_GITHUB_CLIENT_ID: "mock-client",
      STUDIO_GITHUB_CLIENT_SECRET: "mock-client-secret",
      STUDIO_SESSION_SECRET: "s".repeat(48),
      STUDIO_GITHUB_USER_IDS: "1,2,352282836",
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
        return identity === "mock-actions" ? Response.json({ login: "appsworld2027", id: 352282836 }) :
          Response.json({ login: "user-" + identity, id: Number(identity) });
      }
      if (pathname.endsWith("/quality.yml/runs")) return Response.json({ workflow_runs: [] });
      if (pathname.endsWith("/founder-intake.yml/dispatches")) {
        assert.equal(options.method, "POST");
        assert.equal(options.headers.Authorization, "Bearer mock-actions");
        intakeDispatches.push(JSON.parse(options.body));
        return Response.json({ workflow_run_id: 123 });
      }
      if (pathname.endsWith("/reminder-pilot.yml/runs")) {
        return Response.json({ workflow_runs: [
          { id: 128, display_title: "Reminder preview intake 999" },
          { id: 127, display_title: "Reminder preview intake 123", event: "workflow_run", head_branch: "main",
            path: ".github/workflows/reminder-pilot.yml", status: "completed", conclusion: "success" },
        ] });
      }
      if (/\/actions\/runs\/(123|124)$/.test(pathname)) {
        const id = Number(pathname.split("/").at(-1));
        return Response.json({ id, path: id === 123 ? ".github/workflows/founder-intake.yml" : ".github/workflows/quality.yml",
          event: "workflow_dispatch", head_branch: "main", actor: { id: 352282836 }, status: "completed", conclusion: "success" });
      }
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
  const owner = await signIn(352282836);
  const founderHeaders = { Cookie: owner.headers.getSetCookie()[1].split(";")[0], Origin: origin, "Content-Type": "application/json" };
  assert.equal((await http("/pilot/reminders")).status, 401);
  assert.equal((await http("/pilot/reminders/config", { headers: headers[0] })).status, 403);
  const pilotConfig = await http("/pilot/reminders/config", { headers: founderHeaders });
  assert.equal(pilotConfig.status, 200);
  const configBytes = Buffer.from(await pilotConfig.arrayBuffer());
  assert.equal(JSON.parse(configBytes).defaultFilter, "all");
  const evidence = JSON.parse(readFileSync(new URL("../docs/pilot-evidence/reminder-filter/evidence.json", import.meta.url)));
  assert.equal(createHash("sha256").update(configBytes).digest("hex"), evidence.independentReview.candidateSha256);
  assert.equal(evidence.independentReview.verdict, "APPROVE");
  assert.match(await (await http("/pilot/reminders", { headers: founderHeaders })).text(), /Your reminder list/);
  const submit = (body, headers = founderHeaders) => http("/api/features", { method: "POST", headers, body });
  assert.equal((await submit('{"idea":"valid"}', headers[0])).status, 403);
  assert.equal((await submit('{"idea":"valid"}', { ...founderHeaders, Origin: "https://elsewhere.example" })).status, 403);
  assert.equal((await submit("{")).status, 400);
  assert.equal((await submit('{"idea":" "}')).status, 400);
  assert.equal((await submit(JSON.stringify({ idea: "x".repeat(12000) }))).status, 413);
  const started = await submit(JSON.stringify({ idea: " Filter reminders ", product_repo: "elsewhere/repository" }));
  assert.equal(started.status, 202);
  assert.deepEqual(await started.json(), { id: 123, url: "https://github.com/appsworld2027/parent-plus-ai-org/actions/runs/123" });
  assert.deepEqual(intakeDispatches, [{ ref: "main", return_run_details: true,
    inputs: { idea: "Filter reminders", product_repo: "appsworld2027/disposable-pilot-repo" } }]);
  assert.equal((await http("/api/features/123", { headers: headers[1] })).status, 403);
  assert.equal((await http("/api/features/124", { headers: founderHeaders })).status, 404);
  const featureStatus = await http("/api/features/123", { headers: founderHeaders });
  assert.equal(featureStatus.status, 200);
  const recorded = await featureStatus.json();
  assert.equal(recorded.conclusion, "success");
  assert.equal(recorded.pilot.id, 127);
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
