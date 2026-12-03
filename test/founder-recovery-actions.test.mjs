import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { createFounderRecoveryActions, parseRecoveryIssuePage } from "../server/founder-recovery-actions.mjs";
import { handleFounderInbox } from "../server/founder-inbox-http.mjs";
import { makeHostedSignIn } from "../server/hosted-signin.mjs";

const plan = { id: "private-fixture", name: "Private fixture", repo: "example/private-fixture" };
const source = { private: true, full_name: plan.repo, id: 90 };
const key = Buffer.alloc(32, 45); // synthetic only
const instant = Date.parse("2026-12-03T05:45:00.013Z");
const issuerId = 43;
const founder = { id: 33 };
const headers = items => "HTTP/2.0 200 OK\r\nContent-Type: application/json\r\n\r\n" + JSON.stringify(items);
const unknown = { state: "unknown", executionVerified: false };

function fixture({ issues = [], repo = source, writer = issuerId } = {}) {
  const reads = [];
  const receiptRecovery = createFounderRecoveryActions({
    key, issuerId, now: () => instant, currentFounder: req => req.founder,
    git: async (path, { include = false } = {}) => {
      reads.push({path, include});
      if (path === "user") return { id: writer };
      if (path === "repos/" + plan.repo) return repo;
      assert(path.startsWith("repos/" + plan.repo + "/issues?"));
      assert(include);
      const url = new URL("https://example.test/" + path);
      assert.equal(url.searchParams.get("per_page"), "100");
      assert.equal(url.searchParams.get("state"), "all");
      return headers(issues);
    },
  });
  return { receiptRecovery, reads };
}

async function http(fixture, body, user = founder, submitOptions = null) {
  const req = Readable.from([Buffer.from(JSON.stringify(body))]);
  req.method = "POST";
  req.headers = { "content-type": "application/json" };
  req.founder = user;
  const out = {};
  const res = {
    writeHead: (status, h) => { out.status = status; out.headers = h; },
    end: json => { out.data = JSON.parse(json); },
  };
  await handleFounderInbox(req, res, submitOptions?.inbox ?? new Proxy({}, { get() { assert.fail("Recovery must not access or mutate the inbox"); } }), {
    receiptRecovery: fixture?.receiptRecovery,
    resolveProduct: id => id === plan.id ? plan : null,
    dispatch: submitOptions?.dispatch ?? (() => assert.fail("Recovery must never dispatch")),
    canDispatch: submitOptions?.canDispatch ?? (() => assert.fail("Recovery must not query any worker")),
  });
  assert.equal(out.headers["Cache-Control"], "no-store");
  return out;
}

test("HTTP recovery remains off without configuration and refuses a caller identity from input", async () => {
  const body = { action: "reserve-recovery", productId: plan.id, founderId: founder.id };
  assert.equal((await http(null, body)).status, 503);
  const f = fixture();
  assert.equal((await http(f, body, null)).status, 403);
  assert.deepEqual(f.reads, []);
});

test("verified reservation creates a server ID and a separate instance recovers only the exact issue link", async () => {
  const a = fixture();
  const receipt = await http(a, { action: "reserve-recovery", productId: plan.id, requestId: "client-chosen-id" });
  assert.equal(receipt.status, 201);
  assert.match(receipt.data.requestId, /^[a-f0-9-]{36}$/);
  assert.notEqual(receipt.data.requestId, "client-chosen-id");
  const id = receipt.data.requestId;
  const slug = createHash("sha256").update(id).digest("hex");
  const issue = { number: 77, state: "closed", user: { id: issuerId }, created_at: new Date(instant).toISOString(),
    html_url: "https://github.com/" + plan.repo + "/issues/77",
    body: "<!-- studio-request:" + id + " -->\nFeature slug: studio-" + slug + "\nDo not expose this fixture text" };
  const b = fixture({ issues: [issue] });
  const req = { action: "recover-receipt", productId: plan.id, ...receipt.data };
  const denied = await http(b, req, { id: 64 });
  assert.deepEqual(denied.data, unknown);
  assert(!b.reads.some(read => read.include));
  const found = await http(b, req);
  assert.deepEqual(found.data, { state: "confirmed", issueNumber: 77, issueUrl: issue.html_url, executionVerified: false });
});

test("blocks public sources, wrong writers, pagination ambiguity and excess requests", async () => {
  const body = { action: "reserve-recovery", productId: plan.id };
  assert.equal((await http(fixture({ repo: { ...source, private: false } }), body)).status, 403);
  assert.equal((await http(fixture({ writer: 999 }), body)).status, 503);
  assert.equal(parseRecoveryIssuePage(headers([])).complete, true);
  assert.equal(parseRecoveryIssuePage("HTTP/2 200\nLink: <next>; rel=next\n\n[]").complete, false);
  assert.throws(() => parseRecoveryIssuePage("[]"), /headers/i);
  assert.throws(() => parseRecoveryIssuePage("HTTP/2 206\n\n[]"), /status/i);
  const limited = fixture();
  for (let i = 0; i < 10; i++) assert.equal((await http(limited, body)).status, 201);
  const calls = limited.reads.length;
  assert.equal((await http(limited, body)).status, 429);
  assert.equal(limited.reads.length, calls);
});


test("enabled submission enforces the exact reservation before writing and never forwards the ticket", async () => {
  const f = fixture();
  const reserved = await http(f, { action: "reserve-recovery", productId: plan.id });
  assert.equal(reserved.status, 201);
  const writes = [];
  const dispatches = [];
  const opts = {
    inbox: {
      submit: task => { writes.push(task); return task; },
      update: (requestId, patch) => ({ ...writes.find(task => task.requestId === requestId), ...patch }),
    },
    canDispatch: async () => ({ enabled: true, products: [plan] }),
    dispatch: async data => {
      dispatches.push(data);
      return { status: "submitted", taskNumber: 9, taskUrl: "https://github.com/" + plan.repo + "/issues/9" };
    },
  };
  const request = { requestId: reserved.data.requestId, productId: plan.id, title: "Synthetic", description: "Fixture" };
  for (const [body, user] of [
    [request, founder],
    [{ ...request, ticket: reserved.data.ticket, requestId: "f17b553b-aa02-451b-8148-d92555777744" }, founder],
    [{ ...request, ticket: reserved.data.ticket }, { id: 99 }]
  ]) {
    const rejected = await http(f, body, user, opts);
    assert.equal(rejected.status, 423);
    assert.equal(rejected.data.receipt.disposition, "not-dispatched");
  }
  assert.deepEqual(writes, []);
  assert.deepEqual(dispatches, []);
  const accepted = await http(f, { ...request, ticket: reserved.data.ticket }, founder, opts);
  assert.equal(accepted.status, 201);
  assert.equal(accepted.data.task.requestId, request.requestId);
  assert.equal(writes.length, 1);
  assert.equal(dispatches.length, 1);
  assert.equal(writes[0].ticket, undefined);
  assert.equal(dispatches[0].task.ticket, undefined);
});

test("an OAuth session can reserve, verify and recover using its decimal founder ID", async () => {
  const auth = makeHostedSignIn({
    env: {
      RENDER_EXTERNAL_URL: "https://studio.example.test",
      STUDIO_GITHUB_CLIENT_ID: "fixture-client",
      STUDIO_GITHUB_CLIENT_SECRET: "fixture-secret",
      STUDIO_SESSION_SECRET: "s".repeat(32),
      STUDIO_GITHUB_USER_IDS: "33",
    },
    request: async () => ({ ok: true, json: async () => ({ access_token: "fixture-token" }) }),
    api: async () => ({ id: 33, login: "fixture-founder" }),
  });
  assert.equal(auth.configured, true);
  const start = auth.begin();
  const done = await auth.complete(
    { headers: { cookie: start["Set-Cookie"].split(";")[0] } },
    new URLSearchParams({ code: "fixture-code", state: new URL(start.Location).searchParams.get("state") }),
  );
  const cookie = done["Set-Cookie"].find(value => value.startsWith("__Host-studio-session=")).split(";")[0];
  const req = { headers: { cookie } };
  assert.equal(auth.user(req).id, "33");

  const account = auth.user(req);
  const first = fixture();
  const status = await http(first, { action: "reserve-recovery", productId: plan.id }, account);
  assert.equal(status.status, 201);
  const { requestId, ticket } = status.data;
  const proof = { productId: plan.id, requestId, ticket };
  const resolveProduct = id => id === plan.id ? plan : null;
  assert.equal(await first.receiptRecovery.verifySubmission({ founder: account }, proof, resolveProduct), true);
  assert.equal(await first.receiptRecovery.verifySubmission({ founder: { id: "033" } }, proof, resolveProduct), false);
  assert.equal(await first.receiptRecovery.verifySubmission({ founder: { id: "9007199254740992" } }, proof, resolveProduct), false);

  const slug = createHash("sha256").update(requestId).digest("hex");
  const issue = {
    number: 78, state: "open", user: { id: issuerId }, created_at: new Date(instant).toISOString(),
    html_url: "https://github.com/" + plan.repo + "/issues/78",
    body: "<!-- studio-request:" + requestId + " -->\nFeature slug: studio-" + slug
  };
  const restored = await http(fixture({ issues: [issue] }), { action: "recover-receipt", ...proof }, account);
  assert.deepEqual(restored.data, { state: "confirmed", issueNumber: 78, issueUrl: issue.html_url, executionVerified: false });
});
