import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { createFounderInbox } from "../server/founder-inbox.mjs";
import { handleFounderInbox } from "../server/founder-inbox-http.mjs";

const product = { id: "parent-plus", name: "Parent Plus", repo: "appsworld2027/Parent-plus-" };
const decisionVersion = "abcdef123456:77";
const eligible = async () => ({ enabled: true, products: [product] });
const readyConversation = async () => ({ approvalReady: true, canReply: true, decisionVersion });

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
  assert.deepEqual(res.body.receipt, { disposition: "not-dispatched", requestId: input.requestId, productId: product.id });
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
  assert.equal(res.body.canReply, false);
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
    decisionVersion,
    message: "Please clarify the parent onboarding journey."
  }), res, store, {
    canDispatch: eligible,
    getConversation: readyConversation,
    reply: async (_task, body) => { posted = body; return { id: 99, body }; }
  });
  assert.equal(res.statusCode, 201);
  assert.equal(posted, "/changes Please clarify the parent onboarding journey.");
  assert.equal(res.body.comment.id, 99);
  assert.match(res.body.message, /posted to the canonical AI Org issue/i);
  assert.equal(store.get(input.requestId).status, "revision-posted");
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
    decisionVersion,
    message: "Please change the scope."
  }), res, store, {
    canDispatch: eligible,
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

test("POST approval records the posted command, not controller acceptance or execution", async (t) => {
  const store = inbox(t);
  store.submit({ ...input, product: product.name, repository: product.repo });
  store.update(input.requestId, { status: "submitted", githubIssueNumber: 77 });
  let posted = "";
  const res = response();
  await handleFounderInbox(request("POST", {
    action: "approve",
    requestId: input.requestId,
    decisionVersion
  }), res, store, {
    canDispatch: eligible,
    getConversation: readyConversation,
    reply: async (_task, body, version) => { assert.equal(version, decisionVersion); posted = body; return { id: 100, body }; }
  });
  assert.equal(res.statusCode, 201);
  assert.equal(posted, "/approve");
  assert.equal(store.get(input.requestId).status, "approval-posted");
  assert.equal(store.get(input.requestId).decisionVersion, decisionVersion);
  assert.equal(store.get(input.requestId).executionVerified, false);
  assert.match(res.body.message, /controller acceptance and worker execution are not yet verified/i);
});

test("POST rejects founder-supplied AI Org command prefixes", async (t) => {
  const store = inbox(t);
  store.submit({ ...input, product: product.name, repository: product.repo });
  store.update(input.requestId, { status: "submitted", githubIssueNumber: 77 });
  const res = response();
  await handleFounderInbox(request("POST", {
    action: "reply",
    requestId: input.requestId,
    decisionVersion,
    message: "/approve"
  }), res, store, {
    canDispatch: eligible,
    getConversation: readyConversation,
    reply: async () => assert.fail("Studio must manage command prefixes")
  });
  assert.equal(res.statusCode, 400);
});

function submittedStore(t) {
  const store = inbox(t);
  store.submit({ ...input, product: product.name, repository: product.repo });
  store.update(input.requestId, { status: "submitted", githubIssueNumber: 77 });
  return store;
}

test("POST rechecks privacy and worker eligibility before posting either command", async (t) => {
  const store = submittedStore(t);
  const gates = [undefined, async () => ({ enabled: false, reason: "Repository is public" }), async () => ({ enabled: true, products: [{ ...product, repo: "other/repo" }] }), async () => { throw new Error("unavailable"); }];
  for (const action of ["approve", "reply"]) for (const canDispatch of gates) {
    const res = response();
    await handleFounderInbox(request("POST", { action, requestId: input.requestId, decisionVersion, message: "Revise scope" }), res, store, {
      canDispatch, getConversation: readyConversation, reply: async () => assert.fail("Blocked founder command must not be posted")
    });
    assert.equal(res.statusCode, 423);
  }
  assert.equal(store.get(input.requestId).status, "submitted");
});

test("GET marks conversation read-only when privacy or free eligibility cannot be verified", async (t) => {
  const store = submittedStore(t);
  const req = request("GET");
  req.url = `/api/founder-inbox?requestId=${input.requestId}`;
  const res = response();
  await handleFounderInbox(req, res, store, {
    canDispatch: async () => ({ enabled: false, reason: "Free eligibility is unverified" }), getConversation: readyConversation
  });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.canReply, false);
  assert.match(res.body.replyDisabledReason, /Free eligibility/);
});

test("POST rejects a stale or missing decision version and never posts a command", async (t) => {
  const store = submittedStore(t);
  for (const version of [undefined, "older:76"]) {
    const res = response();
    await handleFounderInbox(request("POST", { action: "approve", requestId: input.requestId, decisionVersion: version }), res, store, {
      canDispatch: eligible, getConversation: readyConversation, reply: async () => assert.fail("stale decision must not post")
    });
    assert.equal(res.statusCode, 409);
  }
});

test("POST prevents concurrent and repeated commands for the same contract", async (t) => {
  const store = submittedStore(t);
  let posted = 0;
  let allowReceipt;
  let postingStarted;
  const started = new Promise(resolve => { postingStarted = resolve; });
  const receipt = new Promise(resolve => { allowReceipt = resolve; });
  const options = {
    canDispatch: eligible, getConversation: readyConversation,
    reply: async () => { posted++; postingStarted(); await receipt; return { id: 100 }; }
  };
  const first = response();
  const pending = handleFounderInbox(request("POST", { action: "approve", requestId: input.requestId, decisionVersion }), first, store, options);
  await started;
  try {
    const second = response();
    await handleFounderInbox(request("POST", { action: "reply", requestId: input.requestId, decisionVersion, message: "Change scope" }), second, store, options);
    assert.equal(second.statusCode, 409);
    assert.equal(posted, 1);
  } finally { allowReceipt(); await pending; }
  assert.equal(first.statusCode, 201);
  const third = response();
  await handleFounderInbox(request("POST", { action: "approve", requestId: input.requestId, decisionVersion }), third, store, options);
  assert.equal(third.statusCode, 409);
  const req = request("GET");
  req.url = `/api/founder-inbox?requestId=${input.requestId}`;
  const detail = response();
  await handleFounderInbox(req, detail, store, options);
  assert.equal(detail.body.canReply, false);
});

test("POST preserves uncertain receipt and refuses an unverified repeat for the same contract", async (t) => {
  const store = submittedStore(t);
  const inputApproval = { action: "approve", requestId: input.requestId, decisionVersion };
  const first = response();
  await handleFounderInbox(request("POST", inputApproval), first, store, {
    canDispatch: eligible, getConversation: readyConversation, reply: async () => { throw new Error("network timeout"); }
  });
  assert.equal(first.statusCode, 502);
  assert.equal(store.get(input.requestId).status, "founder-command-receipt-uncertain");
  const second = response();
  await handleFounderInbox(request("POST", inputApproval), second, store, {
    canDispatch: eligible, getConversation: readyConversation, reply: async () => assert.fail("uncertain receipt cannot be repeated")
  });
  assert.equal(second.statusCode, 409);
  const newer = response();
  await handleFounderInbox(request("POST", { ...inputApproval, decisionVersion: "new-contract:88" }), newer, store, {
    canDispatch: eligible, getConversation: async () => ({ approvalReady: true, canReply: true, decisionVersion: "new-contract:88" }), reply: async () => ({ id: 101 })
  });
  assert.equal(newer.statusCode, 201);
});


test("mixed eligibility preserves draft capture for every registered product", async (t) => {
  const store = inbox(t);
  const other = { id: "studio", name: "Studio", repo: "appsworld2027/ai-org-studio" };
  const options = {
    products: [product, other],
    resolveProduct: id => [product, other].find(entry => entry.id === id),
    canDispatch: async () => ({ enabled: true, products: [{ ...other, repo: other.repo.toUpperCase() }] }),
    dispatch: async () => assert.fail("ineligible or draft request must not dispatch"),
  };
  const list = response();
  await handleFounderInbox(request("GET"), list, store, options);
  assert.deepEqual(list.body.products, [product, other]);
  assert.deepEqual(list.body.dispatchProductIds, [other.id]);
  const draft = response();
  await handleFounderInbox(request("POST", { ...input, draftOnly: true }), draft, store, options);
  assert.equal(draft.statusCode, 201);
  const denied = response();
  await handleFounderInbox(request("POST", input), denied, store, options);
  assert.equal(denied.statusCode, 423);
  assert.equal(store.list().length, 1);
  assert.equal(store.get(input.requestId).status, "draft");
});

test("matching product ID cannot authorize dispatch to a different repository", async (t) => {
  const store = inbox(t);
  const options = {
    products: [product],
    resolveProduct: () => product,
    canDispatch: async () => ({ enabled: true, products: [{ ...product, repo: "appsworld2027/different" }] }),
    dispatch: async () => assert.fail("repository identity must match"),
  };
  const get = response();
  await handleFounderInbox(request("GET"), get, store, options);
  assert.deepEqual(get.body.dispatchProductIds, []);
  assert.equal(get.body.executionEnabled, false);
  const post = response();
  await handleFounderInbox(request("POST", input), post, store, options);
  assert.equal(post.statusCode, 423);
  assert.equal(store.list().length, 0);
});


test("GET keeps hosted dispatch disabled until signed receipt recovery is configured", async (t) => {
  const store = inbox(t);
  const res = response();
  let eligibilityChecks = 0;
  await handleFounderInbox(request("GET"), res, store, {
    products: [product],
    resolveProduct: () => product,
    dispatch: async () => ({ status: "submitted" }),
    canDispatch: async () => { eligibilityChecks++; return eligible(); },
    requireReceiptRecovery: true,
    receiptRecovery: async () => ({ status: 200, data: {} })
  });
  assert.equal(res.statusCode, 200);
  assert.equal(eligibilityChecks, 0);
  assert.deepEqual(res.body.products, [product]);
  assert.equal(res.body.receiptRecoveryRequired, true);
  assert.equal(res.body.receiptRecoveryEnabled, false);
  assert.equal(res.body.executionEnabled, false);
  assert.deepEqual(res.body.dispatchProductIds, []);
  assert.match(res.body.executionReason, /signed receipt recovery/i);
});

test("POST blocks hosted dispatch without signed recovery before writing or dispatching", async (t) => {
  const store = inbox(t);
  let dispatched = false;
  const res = response();
  await handleFounderInbox(request("POST", input), res, store, {
    resolveProduct: () => product,
    dispatch: async () => { dispatched = true; return { status: "submitted" }; },
    canDispatch: eligible,
    requireReceiptRecovery: true
  });
  assert.equal(res.statusCode, 423);
  assert.equal(res.body.executionEnabled, false);
  assert.equal(res.body.receipt.disposition, "not-dispatched");
  assert.equal(res.body.receipt.requestId, input.requestId);
  assert.equal(store.list().length, 0);
  assert.equal(dispatched, false);
});

test("hosted conversations stay readable but cannot post decisions without signed recovery", async (t) => {
  const store = inbox(t);
  const task = store.submit({ ...input, product: product.name, repository: product.repo });
  store.update(task.requestId, {
    status: "submitted", githubIssueNumber: 77, githubIssueUrl: "https://github.com/" + product.repo + "/issues/77"
  });
  const before = store.get(task.requestId);
  const options = {
    requireReceiptRecovery: true,
    canDispatch: eligible,
    getConversation: readyConversation,
    reply: async () => assert.fail("hosted command must not be posted while recovery is off"),
  };
  const read = request("GET");
  read.url = "/api/founder-inbox?requestId=" + task.requestId;
  const shown = response();
  await handleFounderInbox(read, shown, store, options);
  assert.equal(shown.statusCode, 200);
  assert.equal(shown.body.approvalReady, true);
  assert.equal(shown.body.canReply, false);
  assert.match(shown.body.replyDisabledReason, /signed receipt recovery/i);

  for (const action of ["approve", "reply"]) {
    const blocked = response();
    await handleFounderInbox(request("POST", {
      action, requestId: task.requestId, decisionVersion, ...(action === "reply" ? { message: "Synthetic correction" } : {})
    }), blocked, store, options);
    assert.equal(blocked.statusCode, 423);
    assert.match(blocked.body.message, /signed receipt recovery/i);
  }
  assert.deepEqual(store.get(task.requestId), before);
});

test("GET preserves saved drafts when canonical task observation fails", async (t) => {
  const store = inbox(t);
  const draft = store.submit({ ...input, product: product.name, repository: product.repo, draftOnly: true });
  const res = response();
  await handleFounderInbox(request("GET"), res, store, {
    products: [product],
    canDispatch: async () => ({ enabled: false }),
    dispatch: async () => assert.fail("reading drafts must never dispatch"),
    observeTasks: async () => { throw new Error("GitHub unavailable"); },
  });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.tasks, [draft]);
  assert.equal(res.body.observationAvailable, false);
  assert.equal(res.body.executionEnabled, false);
});
