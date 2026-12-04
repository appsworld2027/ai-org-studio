// Unit tests for the Studio's agent board logic. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseBacklog, stageOf, slugOf, buildBoard, feedFrom, appTarget } from "../server/status.mjs";

const fx = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}`, import.meta.url)));
const BACKLOG = `# Product backlog
- [x] coach-needs-you — Coach "Needs you" list on Today — M2-41
- [ ] needs-you-fees-overdue — Overdue fees in Needs you — M2-41
- [ ] parent-quick-signals — Parent quick signals — M2-06
`;
const issue = (n, title, labels, extra = {}) => ({ number: n, title, html_url: `https://g/${n}`, labels: labels.map((name) => ({ name })), ...extra });

test("parseBacklog reads done and open items with their roadmap ids", () => {
  const b = parseBacklog(BACKLOG);
  assert.equal(b.length, 3);
  assert.deepEqual(b[0], { slug: "coach-needs-you", title: 'Coach "Needs you" list on Today', ref: "M2-41", done: true });
  assert.equal(b[2].done, false);
});
test("slugOf reads issue titles and loop branch names", () => {
  assert.equal(slugOf("Discovery: Overdue fees [needs-you-fees-overdue]"), "needs-you-fees-overdue");
  assert.equal(slugOf("ai/contract-needs-you-fees-overdue"), "needs-you-fees-overdue");
  assert.equal(slugOf("ai/fix-needs-you-fees-overdue-12"), "needs-you-fees-overdue");
  assert.equal(slugOf("QA lab nightly: failing checks"), null);
});
test("stageOf maps all routed AI Org roles to the founder lifecycle", () => {
  assert.deepEqual(stageOf(["ai:discovery"]), { label: "ai:discovery", stage: "contract", who: "Maya, product manager", kind: "agent" });
  assert.equal(stageOf(["ai:founder-decision"]).kind, "founder");
  assert.deepEqual(stageOf(["ai:founder-test"]), { label: "ai:founder-test", stage: "demo", who: "Founder test", kind: "founder_test" });
  assert.deepEqual(stageOf(["ai:plan"]), { label: "ai:plan", stage: "plan", who: "Arjun, AI CPTO", kind: "agent" });
  assert.equal(stageOf(["ai:lane-a"]).who, "Kiran, project manager A");
  assert.equal(stageOf(["ai:lane-b"]).who, "Leela, project manager B");
  assert.equal(stageOf(["ai:design"]).stage, "design");
  assert.equal(stageOf(["ai:tests-review"]).who, "Quinn, test challenger");
  assert.equal(stageOf(["ai:tests-signoff"]).who, "Arjun, test sign-off");
  assert.equal(stageOf(["ai:database"]).who, "Tara, database specialist");
  assert.equal(stageOf(["ai:integration"]).who, "Ravi, integration specialist");
  assert.equal(stageOf(["ai:release-ops"]).who, "Sam, release operations");
  assert.equal(stageOf(["ai:delivery", "ai:release"]).label, "ai:release");
  assert.equal(stageOf(["ai:release"]).stage, "release");
  assert.equal(stageOf(["ai:release", "ai:blocked"]).kind, "blocked");
  assert.equal(stageOf(["bug"]), null);
});
test("buildBoard: backlog rows, the live item's stage, waiting-for-you, next item", () => {
  const b = buildBoard({ backlog: parseBacklog(BACKLOG), issues: [issue(42, "Discovery: Overdue fees [needs-you-fees-overdue]", ["ai:founder-decision"])], runs: [] });
  const row = b.rows.find((r) => r.slug === "needs-you-fees-overdue");
  assert.equal(row.stage, "approve"); assert.equal(row.kind, "founder");
  assert.equal(b.rows.find((r) => r.slug === "coach-needs-you").kind, "reported_done");
  assert.equal(b.waiting.length, 1);
  assert.equal(b.next.slug, "parent-quick-signals");
  assert.equal(b.working.length, 0);
});
test("buildBoard: furthest item wins (contract PR at release beats the discovery issue)", () => {
  const b = buildBoard({ backlog: parseBacklog(BACKLOG), issues: [
    issue(42, "Discovery: Overdue fees [needs-you-fees-overdue]", ["ai:tests"]),
    issue(50, "Contract: Overdue fees", ["ai:delivery", "ai:release"], { pull_request: {}, branch: "ai/contract-needs-you-fees-overdue" }),
  ], runs: [] });
  const row = b.rows.find((r) => r.slug === "needs-you-fees-overdue");
  assert.equal(row.stage, "release"); assert.equal(row.kind, "loop"); assert.equal(row.items.length, 2);
});
test("buildBoard: non-backlog loop items get their own row (e.g. a QA-lab fix)", () => {
  const b = buildBoard({ backlog: [], issues: [issue(43, "QA lab nightly: failing checks", ["ai:fix"])], runs: [] });
  assert.equal(b.rows.length, 1); assert.equal(b.rows[0].kind, "agent"); assert.equal(b.rows[0].who, "Dev, builder (fixing)");
});
test("merged PR is reported but not completed when its intended parent is not configured", () => {
  const merged = {
    number: 80, title: "Contract: Overdue fees",
    labels: [{ name: "ai:release" }],
    html_url: "https://g/80",
    head: { ref: "ai/contract-needs-you-fees-overdue", sha: "candidate" },
    base: { ref: "main" },
    merged_at: "2026-12-02T08:00:00Z",
    merge_commit_sha: "merge-80"
  };
  const b = buildBoard({
    backlog: parseBacklog(BACKLOG),
    mergedPulls: [merged],
    mergedChecks: { "merge-80": [{ name: "quality", status: "completed", conclusion: "success" }] }
  });
  const row = b.rows.find((item) => item.slug === "needs-you-fees-overdue");
  assert.equal(row.kind, "merged_unverified");
  assert.equal(row.integration.base, "main");
  assert.equal(row.integration.checks, "verified");
  assert.equal(row.integration.expectedBase, null);
  assert.equal(b.overview.completed, 0);
  assert.equal(b.overview.mergedUnverified, 1);
  assert.equal(b.next.slug, "needs-you-fees-overdue");
});

test("merged PR is completed only when exact merge checks pass and target matches configured parent", () => {
  const merged = {
    number: 81, title: "Contract: Overdue fees",
    labels: [{ name: "ai:release" }],
    html_url: "https://g/81",
    head: { ref: "ai/contract-needs-you-fees-overdue", sha: "candidate" },
    base: { ref: "MM/development" },
    merged_at: "2026-12-02T08:00:00Z",
    merge_commit_sha: "merge-81"
  };
  const b = buildBoard({
    backlog: parseBacklog(BACKLOG),
    mergedPulls: [merged],
    mergedChecks: { "merge-81": [
      { name: "quality", status: "completed", conclusion: "success" },
      { name: "optional", status: "completed", conclusion: "skipped" }
    ] },
    expectedBase: "MM/development"
  });
  const row = b.rows.find((item) => item.slug === "needs-you-fees-overdue");
  assert.equal(row.kind, "done");
  assert.equal(row.integration.state, "verified");
  assert.equal(b.overview.completed, 1);
  assert.equal(b.overview.mergedUnverified, 0);
});

test("merged PR with failed or pending post-merge checks stays unverified", () => {
  const merged = {
    number: 82, title: "Contract: Overdue fees",
    labels: [{ name: "ai:release" }],
    html_url: "https://g/82",
    head: { ref: "ai/contract-needs-you-fees-overdue", sha: "candidate" },
    base: { ref: "main" },
    merged_at: "2026-12-02T08:00:00Z",
    merge_commit_sha: "merge-82"
  };
  for (const checks of [
    [{ name: "quality", status: "completed", conclusion: "failure" }],
    [{ name: "quality", status: "in_progress", conclusion: null }],
    []
  ]) {
    const b = buildBoard({ mergedPulls: [merged], mergedChecks: { "merge-82": checks }, expectedBase: "main" });
    const row = b.rows[0];
    assert.equal(row.kind, "merged_unverified");
    assert.notEqual(row.integration.state, "verified");
    assert.equal(b.overview.completed, 0);
  }
});

test("open blocked issue remains blocked even if a matching PR has merged", () => {
  const merged = {
    number: 83, title: "Contract: Overdue fees",
    labels: [{ name: "ai:release" }],
    html_url: "https://g/83",
    head: { ref: "ai/contract-needs-you-fees-overdue", sha: "candidate" },
    base: { ref: "main" },
    merged_at: "2026-12-02T08:00:00Z",
    merge_commit_sha: "merge-83"
  };
  const b = buildBoard({
    issues: [issue(84, "Discovery: Overdue fees [needs-you-fees-overdue]", ["ai:blocked"])],
    mergedPulls: [merged],
    mergedChecks: { "merge-83": [{ name: "quality", status: "completed", conclusion: "success" }] },
    expectedBase: "main"
  });
  assert.equal(b.rows[0].kind, "blocked");
  assert.equal(b.rows[0].integration.state, "verified");
});

test("buildBoard: a running agent run is attributed to the item it works on", () => {
  const now = Date.parse("2026-11-23T10:40:00Z");
  const b = buildBoard({ backlog: parseBacklog(BACKLOG), now,
    issues: [issue(42, "Discovery: Overdue fees [needs-you-fees-overdue]", ["ai:tests"])],
    runs: [{ name: "AI agents", status: "in_progress", display_title: "Discovery: Overdue fees [needs-you-fees-overdue]", run_started_at: "2026-11-23T10:35:00Z", html_url: "https://r/1" },
           { name: "QA lab (personas + journeys + probes)", status: "in_progress", run_started_at: "2026-11-23T10:30:00Z", html_url: "https://r/2" },
           { name: "AI agents", status: "completed", display_title: "AI agents" }] });
  assert.deepEqual(b.working[0], { who: "Quinn, test author", what: "Overdue fees in Needs you", minutes: 5, url: "https://r/1", tool: "Unknown" });
  assert.equal(b.working[1].who, "QA lab"); assert.equal(b.working[1].minutes, 10);
  assert.equal(b.working.length, 2);
});
test("buildBoard: Demo Pack preview is picked up from a founder-test PR", () => {
  const b = buildBoard({ backlog: parseBacklog(BACKLOG), issues: [issue(50, "Contract: Overdue fees", ["ai:delivery", "ai:founder-test"], { pull_request: {}, branch: "ai/contract-needs-you-fees-overdue", head: { sha: "abc" } })],
    previews: { abc: "https://pp-git-x.vercel.app" }, protectedPreviews: { abc: true } });
  assert.deepEqual(b.demo, { feature: "Overdue fees in Needs you", url: "https://pp-git-x.vercel.app", number: 50 });
  assert.equal(b.rows.find((r) => r.slug === "needs-you-fees-overdue").kind, "founder_test");
  assert.deepEqual(appTarget({ productionUrl: "https://prod", demo: b.demo }), { kind: "preview", url: "https://pp-git-x.vercel.app", label: "Preview: Overdue fees in Needs you" });
});
test("founder-test label without an exact-SHA preview and protection receipt remains pending", () => {
  const b = buildBoard({ issues: [issue(51, "Feature [feature]", ["ai:founder-test"], { pull_request: {}, branch: "feature-branch", head: { sha: "abc" } })],
    previews: { "feature-branch": "https://stale.vercel.app" } });
  assert.equal(b.demo, null);
  assert.equal(b.previewPending, 1);
  assert.equal(b.rows[0].kind, "preview_pending");
  assert.equal(b.rows[0].deploy, null, "unprotected founder-test URL must not be exposed as the test deployment");
  assert.equal(appTarget({ productionUrl: "https://prod", previewPending: true }).kind, "preview_pending", "production must not be substituted for an unverified founder preview");
});

test("blocked founder-test PR still suppresses production fallback when preview protection is missing", () => {
  const b = buildBoard({
    issues: [issue(52, "Feature [feature]", ["ai:founder-test", "ai:blocked"], {
      pull_request: {}, branch: "feature-branch", head: { sha: "abc" }
    })],
    previews: { abc: "https://public-preview.example" }
  });
  assert.equal(b.rows[0].kind, "blocked", "the actual delivery blocker remains visible");
  assert.equal(b.previewProtectionPending, true);
  assert.equal(appTarget({ productionUrl: "https://prod", previewPending: b.previewProtectionPending }).kind, "preview_pending");
});

test("appTarget: production when no founder preview is pending, none when no Vercel (prototype only)", () => {
  assert.equal(appTarget({ productionUrl: "https://prod" }).kind, "production");
  assert.equal(appTarget({}).kind, "none");
  assert.equal(appTarget({ productionUrl: "https://prod", previewPending: true }).url, "");
});
test("feedFrom: agent and founder lines in plain words; Vercel bot noise dropped", () => {
  const f = feedFrom(fx("comments.json"));
  assert.ok(f.length >= 4);
  assert.ok(f.every((x) => !/\[vc\]/.test(x.text)));
  assert.ok(f.some((x) => x.text.startsWith("Kiran:")));
  assert.ok(f.some((x) => x.text === "Approval command posted"));
  assert.ok(f.every((x) => x.text.length <= 160));
});
test("real snapshot of Parent Plus (23 Nov) renders a sensible board", () => {
  const issues = fx("issues.json"), runs = fx("runs.json").workflow_runs;
  const backlog = parseBacklog(Buffer.from(fx("backlog.json").content, "base64").toString());
  const b = buildBoard({ backlog, issues, runs, now: Date.parse(runs[0].run_started_at) + 60000 });
  const fees = b.rows.find((r) => r.slug === "needs-you-fees-overdue");
  assert.equal(fees.stage, "tests"); assert.equal(fees.who, "Quinn, test author");
  assert.ok(b.rows.some((r) => /QA lab nightly/.test(r.title) && r.kind === "agent"));
  assert.equal(b.rows.find((r) => r.slug === "coach-needs-you").kind, "reported_done");
  assert.ok(b.working.length >= 1);
  // The 23-Nov run was dispatched by the loop with a generic title; two agents were busy, so it must not guess.
  assert.equal(b.working[0].who, "An AI agent"); assert.match(b.working[0].what, /Quinn.*Dev|Dev.*Quinn/);
});

test("founder overview reports observed delivery and exact workflow evidence", () => {
  const result = buildBoard({
    backlog: [{ slug: "done", title: "Completed", done: true }, { slug: "next", title: "Upcoming" }],
    issues: [
      { number: 1, title: "Choice", labels: ["ai:founder-decision"], assignees: [{ login: "owner" }] },
      { number: 2, title: "Blocked", labels: ["ai:founder-decision", "ai:blocked"] },
    ],
    runs: [
      { name: "Quality", status: "completed", conclusion: "failure", head_sha: "abc", html_url: "https://example.test/1" },
      { name: "Quality", status: "in_progress" },
    ],
  });
  assert.deepEqual(result.overview, { completed: 0, mergedUnverified: 0, reportedDone: 1, ongoing: 1, blocked: 1, upcoming: 1 });
  assert.deepEqual(result.decisions.map(({ number, assignees }) => [number, assignees]), [[1, ["owner"]]]);
  assert.deepEqual(result.quality, [{ name: "Quality", conclusion: "failure", commit: "abc", url: "https://example.test/1" }]);
});

import { toolFromSteps } from "../server/status.mjs";
test("toolFromSteps identifies the actual free provider before adapter/CLI names", () => {
  assert.equal(toolFromSteps([{ name: "Run agent with Claude Code", conclusion: "skipped" },
    { name: "Run agent with the free Groq model (Claude Code CLI via FCC)", status: "completed", conclusion: "success" },
    { name: "Run agent with Codex (experimental)", conclusion: "skipped" }]), "Free engine (Groq)");
  assert.equal(toolFromSteps([{ name: "Run agent with the free engine (Claude Code via FCC + NVIDIA NIM)", status: "completed", conclusion: "success" }]), "Free engine (NVIDIA NIM)");
  assert.equal(toolFromSteps([{ name: "Run agent with Codex (experimental)", status: "in_progress" }]), "Legacy subscription engine (unapproved)");
  assert.equal(toolFromSteps([]), "Unknown");
});

import { rosterFrom } from "../server/status.mjs";
test("rosterFrom: shows who works on what, who is idle, and the last tagged action", () => {
  const rows = [{ kind: "agent", who: "Dev, builder", title: "Fees overdue" }, { kind: "done", who: "Shipped", title: "Old" }];
  const working = [{ who: "Dev, builder", what: "Fees overdue", minutes: 7, tool: "Free engine (Groq)", url: "https://r" }];
  const comments = [{ body: "**[Quinn — QA]** All 6 tests passed", created_at: "2026-11-26T08:00:00Z", html_url: "https://c", user: { login: "github-actions[bot]" } }];
  const r = rosterFrom({ rows, working, comments });
  const by = (n) => r.find((x) => x.name === n);
  assert.deepEqual([by("Dev").state, by("Dev").feature, by("Dev").tool], ["working", "Fees overdue", "Free engine (Groq)"]);
  assert.equal(by("Maya").state, "idle");
  assert.equal(by("Quinn").last.via, "GitHub Actions"); assert.match(by("Quinn").last.text, /All 6 tests passed/);
  assert.equal(r.length, 11);
});
test("buildBoard: tests and deployment per feature", () => {
  const issues = [{ number: 9, title: "Fees [fees]", html_url: "https://i", labels: [{ name: "ai:review" }], pull_request: {}, branch: "ai/build-fees", head: { sha: "abc" } }];
  const b = buildBoard({ issues, previews: { abc: "https://pp.vercel.app" }, checks: { abc: [{ name: "q", status: "completed", conclusion: "success" }, { name: "a", status: "completed", conclusion: "failure" }] } });
  const row = b.rows[0];
  assert.deepEqual([row.tests.passed, row.tests.total, row.tests.failed], [1, 2, 1]);
  assert.equal(row.deploy, "https://pp.vercel.app");
});

test("staging app target only serves protected previews for the configured synthetic repository", () => {
  const productionUrl = "https://live.example.com/";
  const demo = { url: "https://preview.example.com/", feature: "Synthetic fixture" };
  const settings = { stagingPreviews: true, productionUrl };
  assert.equal(appTarget(settings).kind, "staging_preview_pending");
  assert.equal(appTarget({ ...settings, demo }).kind, "staging_preview_pending");
  assert.equal(appTarget({ ...settings, syntheticPreviewProduct: true }).kind, "staging_preview_pending");
  assert.equal(appTarget({ ...settings, syntheticPreviewProduct: true, demo }).url, demo.url);
  assert.equal(appTarget({ ...settings, syntheticPreviewProduct: true, demo: { ...demo, url: productionUrl } }).url, "");
});
