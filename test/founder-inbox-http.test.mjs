import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { createFounderInbox } from "../server/founder-inbox.mjs";
import { handleFounderInbox } from "../server/founder-inbox-http.mjs";

const product = { id: "parent-plus", name: "Parent Plus", repo: "appsworld2027/Parent-plus-" };

function request(method, body) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  req.method = method;
  req.headers = method === "POST" ? { "content-type": "application/json" } : {};
  return req;
}

function response() {
  return {
    writeHead(status, headers) { this.statusCode = status; this.headers = headers; },
    end(body) { this.body = JSON.parse(body); }
  };
}

function inbox(t) {
  const dir = mkdtempSync(join(tmpdir(), "founder-inbox-http-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return createFounderInbox(dir);
}

const input = {
  requestId: "request_12345678",
  productId: "parent-plus",
  title: "Improve registration",
  description: "Review the registration journey."
};

test("GET exposes registered products and canonical dispatch state", async (t) => {
  const store = inbox(t);
  const res = response();
  await handleFounderInbox(request("GET"), res, store, {
    products: [product],
    resolveProduct: () => product,
    dispatch: async () => ({ status: "submitted" })
  });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.executionEnabled, true);
  assert.deepEqual(res.body.products, [product]);
});

test("GET keeps public product visible but disables confidential dispatch", async (t) => {
  const store = inbox(t);
  const res = response();
  await handleFounderInbox(request("GET"), res, store, {
    products: [product],
    dispatch: async () => ({ status: "submitted" }),
    canDispatch: async () => ({
      enabled: false,
      products: [],
      reason: "Parent Plus repository is public. Make it private before sending founder tasks."
    })
  });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.executionEnabled, false);
  assert.deepEqual(res.body.products, [product]);
  assert.match(res.body.executionReason, /repository is public/i);
});

test("POST creates one product-scoped GitHub task and persists the issue evidence", async (t) => {
  const store = inbox(t);
  let dispatched;
  const res = response();
  await handleFounderInbox(request("POST", input), res, store, {
    resolveProduct: id => id === product.id ? product : null,
    dispatch: async value => {
      dispatched = value;
      return {
        status: "submitted",
        taskNumber: 77,
        taskUrl: "https://github.com/appsworld2027/Parent-plus-/issues/77",
        assignedRole: "maya-ai-pm",
        engine: "free",
        provider: "groq",
        model: "selected by the canonical AI Org router"
      };
    }
  });
  assert.equal(res.statusCode, 201);
  assert.equal(dispatched.product.repo, product.repo);
  assert.equal(res.body.task.status, "submitted");
  assert.equal(res.body.task.workerDispatchStatus, "issue-created-awaiting-worker");
  assert.match(res.body.message, /worker execution is not yet verified/i);
  assert.equal(res.body.task.githubIssueNumber, 77);
  assert.equal(res.body.task.githubIssueUrl, "https://github.com/appsworld2027/Parent-plus-/issues/77");
  assert.equal(res.body.task.executionVerified, false);
});

test("POST blocks public repositories before storing or dispatching a task", async (t) => {
  const store = inbox(t);
  const res = response();
  let dispatched = false;
  await handleFounderInbox(request("POST", input), res, store, {
    resolveProduct: () => product,
    dispatch: async () => { dispatched = true; throw new Error("must not run"); },
    canDispatch: async () => ({
      enabled: false,
      products: [],
      reason: "Parent Plus repository is public. Make it private before sending founder tasks."
    })
  });
  assert.equal(res.statusCode, 423);
  assert.equal(res.body.executionEnabled, false);
  assert.match(res.body.message, /repository is public/i);
  assert.equal(dispatched, false);
  assert.equal(store.list().length, 0);
});

test("POST stores a blocked state when free-only policy denies dispatch", async (t) => {
  const store = inbox(t);
  const res = response();
  await handleFounderInbox(request("POST", input), res, store, {
    resolveProduct: () => product,
    dispatch: async () => ({ status: "paused", reason: "Groq free route is unavailable" })
  });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.task.status, "blocked");
  assert.equal(res.body.executionEnabled, false);
  assert.match(res.body.message, /Groq free route is unavailable/);
});

test("POST preserves a retryable local task when GitHub dispatch fails", async (t) => {
  const store = inbox(t);
  const res = response();
  await handleFounderInbox(request("POST", input), res, store, {
    resolveProduct: () => product,
    dispatch: async () => { throw new Error("gh auth status failed"); }
  });
  assert.equal(res.statusCode, 502);
  assert.equal(res.body.task.status, "dispatch_failed");
  assert.match(res.body.task.dispatchError, /gh auth status failed/);
});

test("POST requires a registered product when dispatch is enabled", async (t) => {
  const store = inbox(t);
  const res = response();
  await handleFounderInbox(request("POST", input), res, store, {
    resolveProduct: () => null,
    dispatch: async () => { throw new Error("must not run"); }
  });
  assert.equal(res.statusCode, 400);
  assert.equal(store.list().length, 0);
});

test("local-only mode is explicit and never claims execution", async (t) => {
  const store = inbox(t);
  const res = response();
  await handleFounderInbox(request("POST", {
    requestId: "request_12345678",
    title: "Improve registration",
    description: "Review the journey."
  }), res, store);
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.executionEnabled, false);
  assert.equal(res.body.task.status, "queued");
});

test("an idea can be saved and recovered while Maya dispatch is blocked", async (t) => {
  const store = inbox(t);
  const res = response();
  await handleFounderInbox(request("POST", { ...input, draftOnly: true }), res, store, {
    resolveProduct: () => product,
    dispatch: async () => assert.fail("a draft must not dispatch"),
    canDispatch: async () => assert.fail("a draft must not query dispatch eligibility"),
  });
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.task.status, "draft");
  assert.equal(res.body.task.executionVerified, false);
  assert.equal(store.get(input.requestId).description, input.description);
  assert.match(res.body.message, /Maya has not received it/);
});

test("a draft retry cannot present an existing submission as unsent", async (t) => {
  const store = inbox(t);
  store.submit({ ...input, product: product.name, repository: product.repo });
  store.update(input.requestId, { status: "submitted", githubIssueNumber: 12 });
  const res = response();
  await handleFounderInbox(request("POST", { ...input, draftOnly: true }), res, store, {
    resolveProduct: () => product,
    dispatch: async () => assert.fail("draft retry must not dispatch"),
  });
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.task.githubIssueNumber, 12);
  assert.doesNotMatch(res.body.error, /Maya has not received/);
});


test("GET returns the canonical Maya conversation for a submitted task", async (t) => {
  const store = inbox(t);
  store.submit({ ...input, product: product.name, repository: product.repo });
  store.update(input.requestId, {
    status: "submitted",
    githubIssueNumber: 77,
    githubIssueUrl: "https://github.com/appsworld2027/Parent-plus-/issues/77"
  });
  const req = request("GET");
  req.url = `/api/founder-inbox?requestId=${input.requestId}`;
  const res = response();
  await handleFounderInbox(req, res, store, {
    getConversation: async task => ({
      issue: { number: task.githubIssueNumber, state: "open" },
      stage: "ai:founder-decision",
      approvalReady: true,
      canReply: true,
      comments: [{ id: 1, author: "github-actions[bot]", body: "Maya's proposal" }]
    })
  });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.task.githubIssueNumber, 77);
  assert.equal(res.body.stage, "ai:founder-decision");
  assert.equal(res.body.approvalReady, true);
  assert.equal(res.body.comments[0].author, "github-actions[bot]");
});

test("GET makes clear that a saved draft has not reached Maya", async (t) => {
  const store = inbox(t);
  store.submit({ ...input, product: product.name, repository: product.repo, draftOnly: true });
  const req = request("GET");
  req.url = `/api/founder-inbox?requestId=${input.requestId}`;
  const res = response();
  let lookedUp = false;
  await handleFounderInbox(req, res, store, {
    getConversation: async () => { lookedUp = true; return {}; }
  });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.stage, "draft");
  assert.equal(res.body.canReply, false);
  assert.match(res.body.replyDisabledReason, /has not received/i);
  assert.equal(lookedUp, false);
});

test("POST sends founder revisions as the canonical /changes command", async (t) => {
  const store = inbox(t);
  store.submit({ ...input, product: product.name, repository: product.repo });
  store.update(input.requestId, { status: "submitted", githubIssueNumber: 77 });
  let posted = "";
  const res = response();
  await handleFounderInbox(request("POST", {
    action: "reply",
    requestId: input.requestId,
    message: "Please clarify the parent onboarding journey."
  }), res, store, {
    getConversation: async () => ({ approvalReady: true, canReply: true }),
    reply: async (_task, body) => { posted = body; return { id: 99, body }; }
  });
  assert.equal(res.statusCode, 201);
  assert.equal(posted, "/changes Please clarify the parent onboarding journey.");
  assert.equal(res.body.comment.id, 99);
  assert.match(res.body.message, /sent to Maya/i);
});

test("POST requires Maya's contract-ready founder decision before replying", async (t) => {
  const store = inbox(t);
  store.submit({ ...input, product: product.name, repository: product.repo });
  store.update(input.requestId, { status: "submitted", githubIssueNumber: 77 });
  let posted = false;
  const res = response();
  await handleFounderInbox(request("POST", {
    action: "reply",
    requestId: input.requestId,
    message: "Please change the scope."
  }), res, store, {
    getConversation: async () => ({
      approvalReady: false,
      canReply: false,
      replyDisabledReason: "Maya has not prepared a founder decision yet."
    }),
    reply: async () => { posted = true; }
  });
  assert.equal(res.statusCode, 423);
  assert.equal(posted, false);
});

test("POST approval is explicit and records only the founder decision, not execution", async (t) => {
  const store = inbox(t);
  store.submit({ ...input, product: product.name, repository: product.repo });
  store.update(input.requestId, { status: "submitted", githubIssueNumber: 77 });
  let posted = "";
  const res = response();
  await handleFounderInbox(request("POST", {
    action: "approve",
    requestId: input.requestId
  }), res, store, {
    getConversation: async () => ({ approvalReady: true, canReply: true }),
    reply: async (_task, body) => { posted = body; return { id: 100, body }; }
  });
  assert.equal(res.statusCode, 201);
  assert.equal(posted, "/approve");
  assert.equal(store.get(input.requestId).status, "approved");
  assert.equal(store.get(input.requestId).executionVerified, false);
  assert.match(res.body.message, /worker execution is not yet verified/i);
});

test("POST rejects founder-supplied AI Org command prefixes", async (t) => {
  const store = inbox(t);
  store.submit({ ...input, product: product.name, repository: product.repo });
  store.update(input.requestId, { status: "submitted", githubIssueNumber: 77 });
  const res = response();
  await handleFounderInbox(request("POST", {
    action: "reply",
    requestId: input.requestId,
    message: "/approve"
  }), res, store, {
    getConversation: async () => ({ approvalReady: true, canReply: true }),
    reply: async () => assert.fail("Studio must manage command prefixes")
  });
  assert.equal(res.statusCode, 400);
});
