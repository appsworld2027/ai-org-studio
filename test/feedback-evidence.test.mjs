import test from "node:test";
import assert from "node:assert/strict";
import { findPreviewUrl, verifiedFounderPreviewUrl, getQASummary, getReviewVerdict, feedbackUsage } from "../server/feedback.mjs";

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

test("only the latest successful HTTPS Preview status for the newest exact-head deployment is returned", async () => {
  const calls = [];
  const getJson = async (path) => {
    calls.push(path);
    if (path.includes("/deployments?")) return [
      { id: 1, sha: "abc123", environment: "Production", created_at: "2026-12-02T10:00:00Z" },
      { id: 2, sha: "abc123", environment: "Preview", created_at: "2026-12-02T10:01:00Z" }
    ];
    if (path.endsWith("/deployments/2/statuses?per_page=20")) return [
      { id: 11, state: "success", environment_url: "https://preview.example", created_at: "2026-12-02T10:02:00Z" },
      { id: 10, state: "failure", environment_url: "https://failed.example", created_at: "2026-12-02T10:01:30Z" }
    ];
    throw new Error("Unexpected deployment lookup");
  };
  const url = await findPreviewUrl("org/repo", { head: { sha: "abc123" } }, getJson);
  assert.equal(url, "https://preview.example");
  assert.equal(calls.length, 2, "production deployment must not be considered");
});

test("a newer failed status never falls back to an older successful status", async () => {
  const url = await findPreviewUrl("org/repo", { head: { sha: "abc123" } }, async (path) =>
    path.includes("/deployments?") ? [{ id: 2, sha: "abc123", environment: "Preview", created_at: "2026-12-02T10:00:00Z" }] :
      [{ id: 12, state: "failure", environment_url: "https://failed.example", created_at: "2026-12-02T10:02:00Z" },
       { id: 11, state: "success", environment_url: "https://old-success.example", created_at: "2026-12-02T10:01:00Z" }]);
  assert.equal(url, null);
});

test("a newer failed Preview deployment never falls back to an older successful deployment", async () => {
  const queried = [];
  const url = await findPreviewUrl("org/repo", { head: { sha: "abc123" } }, async (path) => {
    queried.push(path);
    if (path.includes("/deployments?")) return [
      { id: 1, sha: "abc123", environment: "Preview", created_at: "2026-12-02T10:00:00Z" },
      { id: 2, sha: "abc123", environment: "Preview", created_at: "2026-12-02T10:01:00Z" }
    ];
    if (path.endsWith("/deployments/2/statuses?per_page=20")) return [
      { id: 22, state: "failure", environment_url: "https://failed.example", created_at: "2026-12-02T10:02:00Z" }
    ];
    throw new Error("An older deployment must not be consulted");
  });
  assert.equal(url, null);
  assert.ok(!queried.some(path => path.includes("/deployments/1/statuses")));
});

test("missing, unsafe, unordered or wrong-SHA deployment evidence never becomes a preview link", async () => {
  const none = await findPreviewUrl("org/repo", { head: { sha: "abc123" } }, async () => []);
  assert.equal(none, null);
  const unsafe = await findPreviewUrl("org/repo", { head: { sha: "abc123" } }, async (path) =>
    path.includes("/deployments?") ? [{ id: 3, sha: "abc123", environment: "Preview" }] :
      [{ id: 31, state: "success", environment_url: "http://preview.example" }]);
  assert.equal(unsafe, null);
  const wrongSha = await findPreviewUrl("org/repo", { head: { sha: "abc123" } }, async (path) =>
    path.includes("/deployments?") ? [{ id: 4, sha: "different", environment: "Preview" }] :
      [{ id: 41, state: "success", environment_url: "https://preview.example" }]);
  assert.equal(wrongSha, null);
  const unordered = await findPreviewUrl("org/repo", { head: { sha: "abc123" } }, async (path) =>
    path.includes("/deployments?") ? [{ id: 5, sha: "abc123", environment: "Preview" }] :
      [{ state: "success", environment_url: "https://preview.example" }, { state: "failure", environment_url: "https://failed.example" }]);
  assert.equal(unordered, null);
  assert.equal(await findPreviewUrl("org/repo", {}, async () => []), null);
});

test("feedback usage does not fabricate zero tokens or zero cost", async () => {
  const usage = await feedbackUsage();
  assert.deepEqual(usage.agents, []);
  assert.match(usage.note, /not separately verified/);
  assert.doesNotMatch(JSON.stringify(usage), /tokensIn.*0|tokensOut.*0|cost.*0/);
});
test("founder-test preview requires a matching verified access-control receipt", () => {
  const sha = "abc123";
  const deploymentUrl = "https://preview.example";
  assert.equal(verifiedFounderPreviewUrl(sha, deploymentUrl, null), null, "no receipt means no founder preview");
  assert.equal(verifiedFounderPreviewUrl(sha, deploymentUrl, {
    verified: true, accessProtected: true, commitSha: sha, deploymentUrl
  }), deploymentUrl, "matching exact-SHA protected receipt permits the HTTPS preview");
  assert.equal(verifiedFounderPreviewUrl(sha, deploymentUrl, {
    verified: true, accessProtected: true, commitSha: "different", deploymentUrl
  }), null, "receipt for another candidate must not authorize this preview");
  assert.equal(verifiedFounderPreviewUrl(sha, deploymentUrl, {
    verified: true, accessProtected: true, commitSha: sha, deploymentUrl: "https://other.example"
  }), null, "receipt for another deployment URL must not authorize this preview");
  assert.equal(verifiedFounderPreviewUrl(sha, deploymentUrl, {
    verified: true, accessProtected: false, commitSha: sha, deploymentUrl
  }), null, "unprotected deployment must remain blocked");
  assert.equal(verifiedFounderPreviewUrl(sha, "http://preview.example", {
    verified: true, accessProtected: true, commitSha: sha, deploymentUrl: "http://preview.example"
  }), null, "only HTTPS deployments may be shown");
});

