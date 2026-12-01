import test from "node:test";
import assert from "node:assert/strict";
import { findPreviewUrl, getQASummary, getReviewVerdict, feedbackUsage } from "../server/feedback.mjs";

test("QA comments are reported, never promoted to verified PASS", () => {
  const comments = [{ issue_url: "https://api.github.com/repos/org/repo/issues/42", body: "Quinn: 12 passed, 0 failed", created_at: "2026-12-01T00:00:00Z", user: { login: "someone" } }];
  const qa = getQASummary(comments, 42);
  assert.equal(qa.status, "reported");
  assert.equal(qa.verified, false);
  assert.match(qa.summary, /exact candidate revision/);
  assert.equal(getQASummary([], 42).status, "unknown");
  const older = { ...comments[0], created_at: "2026-11-30T00:00:00Z", body: "Quinn: older report" };
  const newer = { ...comments[0], created_at: "2026-12-01T00:00:00Z", body: "Quinn: latest report" };
  assert.equal(getQASummary([older, newer], 42).reportedText, "Quinn: latest report");
});

test("review comments are reported, never promoted to independent approval", () => {
  const comments = [{ issue_url: "https://api.github.com/repos/org/repo/issues/42", body: "Rex Verdict: APPROVE", created_at: "2026-12-01T00:00:00Z", user: { login: "someone" } }];
  const review = getReviewVerdict(comments, 42);
  assert.equal(review.verdict, "reported");
  assert.equal(review.verified, false);
  assert.match(review.summary, /reviewer independence/);
  assert.equal(getReviewVerdict([], 42).verdict, "pending");
});

test("only a successful HTTPS Preview deployment is returned as a founder-test URL", async () => {
  const calls = [];
  const getJson = async (path) => {
    calls.push(path);
    if (path.includes("/deployments?")) return [
      { id: 1, sha: "abc123", environment: "Production" },
      { id: 2, sha: "abc123", environment: "Preview" }
    ];
    if (path.endsWith("/deployments/2/statuses?per_page=10")) return [
      { state: "failure", environment_url: "https://failed.example" },
      { state: "success", environment_url: "https://preview.example" }
    ];
    throw new Error("Unexpected deployment lookup");
  };
  const url = await findPreviewUrl("org/repo", { head: { sha: "abc123" } }, getJson);
  assert.equal(url, "https://preview.example");
  assert.equal(calls.length, 2, "production deployment must not be considered");
});

test("missing, unsuccessful or unsafe deployments never become preview links", async () => {
  const none = await findPreviewUrl("org/repo", { head: { sha: "abc123" } }, async () => []);
  assert.equal(none, null);
  const unsafe = await findPreviewUrl("org/repo", { head: { sha: "abc123" } }, async (path) =>
    path.includes("/deployments?") ? [{ id: 3, sha: "abc123", environment: "Preview" }] :
      [{ state: "success", environment_url: "http://preview.example" }]);
  assert.equal(unsafe, null);
  const wrongSha = await findPreviewUrl("org/repo", { head: { sha: "abc123" } }, async (path) =>
    path.includes("/deployments?") ? [{ id: 4, sha: "different", environment: "Preview" }] :
      [{ state: "success", environment_url: "https://preview.example" }]);
  assert.equal(wrongSha, null);
  assert.equal(await findPreviewUrl("org/repo", {}, async () => []), null);
});

test("feedback usage does not fabricate zero tokens or zero cost", async () => {
  const usage = await feedbackUsage();
  assert.deepEqual(usage.agents, []);
  assert.match(usage.note, /not separately verified/);
  assert.doesNotMatch(JSON.stringify(usage), /tokensIn.*0|tokensOut.*0|cost.*0/);
});
