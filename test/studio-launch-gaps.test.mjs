import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { makeHostedTest } from "../server/hosted-test.mjs";
import { resolveReleaseCommit } from "../server/release-commit.mjs";
import { submitFeedbackCorrection } from "../server/feedback.mjs";

test("hosted-test supports dual founder IDs via STUDIO_FOUNDER_USER_IDS while preserving tester isolation", async (t) => {
  const origin = "https://studio.example";
  const server = makeHostedTest({
    env: {
      RENDER_EXTERNAL_URL: origin,
      RENDER_GIT_COMMIT: "ab323bd077691c9c39343ca66e0713eacdaec220",
      STUDIO_GITHUB_CLIENT_ID: "mock-client",
      STUDIO_GITHUB_CLIENT_SECRET: "mock-client-secret",
      STUDIO_SESSION_SECRET: "s".repeat(48),
      STUDIO_GITHUB_USER_IDS: "1,352282836,999000111",
      STUDIO_FOUNDER_USER_IDS: "352282836,999000111",
      STUDIO_ACTIONS_TOKEN: "mock-actions",
    },
    request: async (url, options) => {
      const { pathname } = new URL(url);
      if (pathname === "/login/oauth/access_token") {
        return Response.json({ access_token: options.body.get("code") });
      }
      if (pathname === "/user") {
        const identity = options.headers.Authorization.replace("Bearer ", "");
        return identity === "mock-actions"
          ? Response.json({ login: "appsworld2027", id: 352282836 })
          : Response.json({ login: "user-" + identity, id: Number(identity) });
      }
      if (pathname.endsWith("/quality.yml/runs")) return Response.json({ workflow_runs: [] });
      if (pathname.endsWith("/founder-intake.yml/dispatches")) return Response.json({ workflow_run_id: 555 });
      return new Response(null, { status: 404 });
    },
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const base = "http://127.0.0.1:" + server.address().port;
  const http = (path, options) => fetch(base + path, { redirect: "manual", ...options });

  const health = await http("/healthz");
  assert.equal(health.status, 200);
  assert.equal(health.headers.get("x-studio-commit"), "ab323bd077691c9c39343ca66e0713eacdaec220");

  const signIn = async (id) => {
    const begin = await http("/auth/github");
    const redirect = new URL(begin.headers.get("location"));
    const state = redirect.searchParams.get("state");
    const stateCookie = begin.headers.getSetCookie()[0].split(";")[0];
    const approval = await http(`/auth/github/callback?state=${state}&code=${id}`, { headers: { Cookie: stateCookie } });
    return { Cookie: approval.headers.getSetCookie()[1].split(";")[0], Origin: origin, "Content-Type": "application/json" };
  };

  const testerHeaders = await signIn(1);
  const secondFounderHeaders = await signIn(999000111);

  const testerQuality = await (await http("/api/quality", { headers: testerHeaders })).json();
  assert.equal(testerQuality.canSubmitFeature, false);
  assert.equal(testerQuality.commitSha, "ab323bd077691c9c39343ca66e0713eacdaec220");

  const founderQuality = await (await http("/api/quality", { headers: secondFounderHeaders })).json();
  assert.equal(founderQuality.canSubmitFeature, true);

  const pilotRes = await http("/pilot/reminders", { headers: secondFounderHeaders });
  assert.equal(pilotRes.status, 200);

  const submitRes = await http("/api/features", {
    method: "POST",
    headers: secondFounderHeaders,
    body: JSON.stringify({ idea: "Dual founder test" }),
  });
  assert.equal(submitRes.status, 202);
});

test("resolveReleaseCommit validates commit SHA without exposing secrets", () => {
  assert.equal(
    resolveReleaseCommit({ RENDER_GIT_COMMIT: "ab323bd077691c9c39343ca66e0713eacdaec220" }),
    "ab323bd077691c9c39343ca66e0713eacdaec220"
  );
  assert.equal(resolveReleaseCommit({ RENDER_GIT_COMMIT: "not-a-sha;rm -rf" }, { fallbackGit: false }), null);
});

test("submitFeedbackCorrection fails closed when dispatch/privacy/recovery gates are unmet and dispatches idempotently when eligible", async () => {
  const blocked = await submitFeedbackCorrection({
    product: { id: "demo", name: "Demo", repo: "appsworld2027/demo-private" },
    deliveryId: 42,
    message: "Fix mobile button overlap",
    requestId: "fb_req_12345678",
    canDispatch: async () => ({ enabled: false, products: [], reason: "Repository is public." }),
    requireReceiptRecovery: true,
    receiptRecoveryAvailable: false,
  });
  assert.equal(blocked.status, 423);
  assert.equal(blocked.data.executionVerified, false);

  let ensured = null;
  const ok = await submitFeedbackCorrection({
    product: { id: "demo", name: "Demo", repo: "appsworld2027/demo-private" },
    deliveryId: 42,
    message: "Fix mobile button overlap",
    requestId: "fb_req_12345678",
    canDispatch: async () => ({ enabled: true, products: [{ id: "demo", name: "Demo", repo: "appsworld2027/demo-private" }] }),
    requireReceiptRecovery: false,
    receiptRecoveryAvailable: false,
    studioManifest: {
      allowedProductRepositories: ["appsworld2027/demo-private"],
      executionPolicy: { enabled: true, allowedEngines: ["free"], allowPaidFallback: false },
    },
    productManifest: {
      executionPolicy: { enabled: true, allowedEngines: ["free"], allowPaidFallback: false },
    },
    github: {
      getRepository: async () => ({ fullName: "appsworld2027/demo-private", private: true }),
      ensureTask: async (args) => {
        ensured = args;
        return { number: 88, url: "https://github.com/appsworld2027/demo-private/issues/88" };
      },
    },
  });
  assert.equal(ok.status, 201);
  assert.equal(ok.data.task.taskNumber, 88);
  assert.equal(ok.data.executionVerified, false);
  assert.deepEqual(ensured.labels, ["ai:fix", "engine:free"]);
  assert.match(ensured.body, /<!-- ai-org:feedback-of #42 -->/);
});
