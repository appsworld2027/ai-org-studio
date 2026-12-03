import { createHash } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { createFounderReceiptRecovery } from "../server/founder-receipt-recovery.mjs";

const key = Buffer.alloc(32, 23); // synthetic fixture only
const context = {
  founderId: 11, issuerId: 12, repositoryId: 13, productId: "studio-fixture",
  requestId: "5796b2b9-46fa-4698-9503-9036116d10ae", repository: "synthetic/private-fixture"
};
const start = Date.parse("2026-12-03T05:45:00.125Z");
const unknown = { state: "unknown", executionVerified: false };
const repo = { private: true, id: context.repositoryId, full_name: context.repository };
const issue = {
  number: 42, state: "open", user: { id: context.issuerId },
  html_url: "https://github.com/synthetic/private-fixture/issues/42",
  body: "<!-- studio-request:" + context.requestId + " -->\nFeature slug: studio-" +
    createHash("sha256").update(context.requestId).digest("hex") + "\nPrivate fixture context",
  created_at: "2026-12-03T05:45:00Z"
};
const page = { complete: true, items: [issue] };

function fixture({ clock = start + 100, repository = repo, issues = page, signingKey = key } = {}) {
  const reads = [];
  const recovery = createFounderReceiptRecovery({
    key: signingKey, now: () => clock,
    readRepository: async (target) => { reads.push(["repository", target]); if (repository instanceof Error) throw repository; return repository; },
    readIssuePage: async (target, query) => { reads.push(["issues", target, query]); if (issues instanceof Error) throw issues; return issues; }
  });
  return { recovery, reads };
}

test("recovers the same canonical issue after restart with only the original ticket", async () => {
  const old = fixture();
  const ticket = old.recovery.issueTicket(context);
  const fresh = fixture({ clock: start + 1000 });
  assert.deepEqual(await fresh.recovery.recover({ ticket, context }), {
    state: "confirmed", issueNumber: 42, issueUrl: issue.html_url, executionVerified: false
  });
  assert.deepEqual(old.reads, []);
  assert.deepEqual(fresh.reads, [
    ["repository", context.repository],
    ["issues", context.repository, { since: "2026-12-03T05:45:00.000Z", limit: 100 }]
  ]);
  assert(!JSON.stringify(await fresh.recovery.recover({ ticket, context })).includes("Private fixture context"));
});

test("does not perform any lookup for stale, invalid, wrong-account or wrong-target proofs", async () => {
  const f = fixture();
  const ticket = f.recovery.issueTicket(context);
  const bad = [
    { ticket: null, context },
    { ticket: ticket.replace(/^./, (c) => c === "a" ? "b" : "a"), context },
    { ticket, context: { ...context, founderId: 44 } },
    { ticket, context: { ...context, issuerId: 15 } },
    { ticket, context: { ...context, productId: "unrelated" } },
    { ticket, context: { ...context, repository: "synthetic/other" } },
    { ticket, context: { ...context, repositoryId: 15 } },
    { ticket, context: { ...context, requestId: "f17b553b-aa02-451b-8148-d92555777744" } }
  ];
  for (const values of bad) assert.deepEqual(await f.recovery.recover(values), unknown);
  assert.deepEqual(f.reads, []);
  for (const later of [fixture({ clock: start + 8 * 86400000 }), fixture({ signingKey: Buffer.alloc(32, 99) })]) {
    assert.deepEqual(await later.recovery.recover({ ticket, context }), unknown);
    assert.deepEqual(later.reads, []);
  }
});

test("requires the exact private repository identity on every recovery attempt", async () => {
  const ticket = fixture().recovery.issueTicket(context);
  for (const repository of [{ ...repo, private: false }, { ...repo, id: 99 }, { ...repo, full_name: "synthetic/other" }, new Error("offline")]) {
    const f = fixture({ repository });
    assert.deepEqual(await f.recovery.recover({ ticket, context }), unknown);
    assert.deepEqual(f.reads, [["repository", context.repository]]);
  }
});

test("rejects untrusted, malformed, older, duplicate and incomplete issue evidence", async () => {
  const ticket = fixture().recovery.issueTicket(context);
  const cases = [
    { complete: true, items: [] },
    { complete: false, items: [issue] },
    { complete: true, items: Array(100).fill({}) },
    { complete: true, items: [issue, { ...issue, number: 43 }] },
    ...[
      { ...issue, user: { id: 21 } },
      { ...issue, html_url: "https://github.com/synthetic/wrong/issues/42" },
      { ...issue, pull_request: {} },
      { ...issue, body: issue.body + "\nFeature slug: extra" },
      { ...issue, created_at: "2026-12-03T05:44:59Z" }
    ].map(item => ({ complete: true, items: [item] })),
    new Error("offline")
  ];
  for (const issues of cases) {
    const f = fixture({ issues });
    assert.deepEqual(await f.recovery.recover({ ticket, context }), unknown);
    assert.equal(f.reads.length, 2);
  }
});
