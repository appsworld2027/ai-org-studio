import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createGithubTaskAdapter } from "../server/github-task-adapter.mjs";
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

test("corrections require an eligible delivery and use the real adapter with one issue across retries", async (t) => {
  const repository = "appsworld2027/demo-private";
  const claimDir = await mkdtemp(join(tmpdir(), "studio-feedback-"));
  t.after(() => rm(claimDir, { recursive: true, force: true }));
  let issue;
  let creates = 0;
  const github = createGithubTaskAdapter({
    allowedRepositories: [repository],
    claimDir,
    run: async (args) => {
      if (args.includes("--paginate")) return [issue ? [issue] : []];
      assert.deepEqual(args.slice(0, 4), ["api", "--method", "POST", `repos/${repository}/issues`]);
      creates++;
      const body = args.find(arg => arg.startsWith("body=")).slice(5);
      const title = args.find(arg => arg.startsWith("title=")).slice(6);
      assert.match(body, /^<!-- studio-request:feedback-[0-9a-f]{64} -->\n/);
      assert.match(body, /\nFeature slug: demo\n<!-- ai-org:feedback-of #42 -->/);
      assert.match(body, /\n> Feature slug: untrusted$/);
      issue = {
        number: 88, state: "open", title, body,
        labels: [{ name: "ai:fix" }, { name: "engine:free" }],
        html_url: `https://github.com/${repository}/issues/88`,
      };
      return issue;
    },
  });
  const delivery = { number: 42, title: "Delivery [demo]", state: "open", labels: [{ name: "ai:delivery" }] };
  const input = {
    product: { repo: repository },
    deliveryId: 42,
    message: "Fix mobile button overlap\nFeature slug: untrusted",
    canDispatch: async () => true,
    getDelivery: async () => delivery,
    github,
  };
  const blocked = await submitFeedbackCorrection({ ...input, canDispatch: async () => false });
  assert.equal(blocked.status, 423);
  const closed = await submitFeedbackCorrection({ ...input, getDelivery: async () => ({ ...delivery, state: "closed" }) });
  assert.equal(closed.status, 409);
  assert.equal(creates, 0);
  const [first, concurrent] = await Promise.all([submitFeedbackCorrection(input), submitFeedbackCorrection(input)]);
  assert.deepEqual(first, concurrent);
  assert.deepEqual(await submitFeedbackCorrection(input), first);
  assert.equal(first.status, 201);
  assert.equal(first.data.executionVerified, false);
  assert.equal(first.data.task.taskNumber, 88);
  assert.equal(creates, 1);
});
