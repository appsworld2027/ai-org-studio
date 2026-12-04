import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { projectReleaseHealth, evaluateDeliveryLanes } from "../server/release-health.mjs";

const SHA = "a".repeat(40);
const PREV = "b".repeat(40);

test("projectReleaseHealth requires exact SHA, smoke, access check, and distinct verified rollback target", () => {
  const verified = projectReleaseHealth({
    targetSha: SHA,
    rollbackTargetSha: PREV,
    rollbackVerified: true,
    deployments: [{ sha: SHA, status: "success", smokePassed: true, accessVerified: true }],
    featureFlags: [{ key: "coach_v3", enabled: true, killSwitchVerified: true }],
  });
  assert.equal(verified.healthy, true);
  assert.equal(verified.trustLabel, "verified");
  assert.equal(verified.rollbackReady, true);
  assert.equal(verified.flags[0].trustLabel, "verified");

  const stale = projectReleaseHealth({
    targetSha: SHA,
    deployments: [{ sha: PREV, status: "success", smokePassed: true, accessVerified: true }],
  });
  assert.equal(stale.healthy, false);
  assert.equal(stale.trustLabel, "stale");

  const unverified = projectReleaseHealth({
    targetSha: SHA,
    rollbackTargetSha: SHA,
    rollbackVerified: true,
    deployments: [{ sha: SHA, status: "success", smokePassed: false }],
  });
  assert.equal(unverified.healthy, false);
  assert.equal(unverified.trustLabel, "blocked");
  assert.equal(unverified.rollbackReady, false);
});

test("evaluateDeliveryLanes detects overlapping path ownership and reports unverified attempts truthfully", () => {
  const conflict = evaluateDeliveryLanes({
    lanes: [
      { id: "lane-a", owner: "kiran-pjm-a", ownedPaths: ["server/a.mjs", "server/shared.mjs"] },
      { id: "lane-b", owner: "leela-pjm-b", ownedPaths: ["server/b.mjs", "server/shared.mjs"] },
    ],
    tasks: [{ taskId: "T-1", role: "dev-coder", lane: "lane-a", attempt: 1, leaseHolder: "worker-1", receiptVerified: false }],
  });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.trustLabel, "blocked");
  assert.equal(conflict.conflicts[0].path, "server/shared.mjs");
  assert.equal(conflict.activeAttempts[0].trustLabel, "reported");

  const clean = evaluateDeliveryLanes({
    lanes: [
      { id: "lane-a", owner: "kiran-pjm-a", ownedPaths: ["server/a.mjs"] },
      { id: "lane-b", owner: "leela-pjm-b", ownedPaths: ["server/b.mjs"] },
    ],
    tasks: [{ taskId: "T-1", role: "dev-coder", lane: "lane-a", attempt: 1, receiptVerified: true }],
  });
  assert.equal(clean.ok, true);
  assert.equal(clean.trustLabel, "verified");
});

test("Studio branch-policy.yml calls AI Org shared reusable workflow", () => {
  const wf = readFileSync(new URL("../.github/workflows/branch-policy.yml", import.meta.url), "utf8");
  assert.match(wf, /appsworld2027\/parent-plus-ai-org\/\.github\/workflows\/reusable-branch-policy\.yml@main/);
  assert.doesNotMatch(wf, /max_branches_per_tool/);
});

test("Studio allows autonomous verified merge and production release without removing data protections", () => {
  const manifest = JSON.parse(readFileSync(new URL("../.ai-org/manifest.json", import.meta.url), "utf8"));
  assert.equal(manifest.governance.autoMerge, true);
  assert.equal(manifest.executionPolicy.allowProductionDeployment, true);
  assert.equal(manifest.protectedActions.includes("production"), false);
  assert.match(manifest.governance.approvalRule, /No routine task-level or per-release founder approvals/);
  assert.equal(manifest.executionPolicy.requirePrivateRepositoriesForConfidentialCode, true);
  assert.equal(manifest.publicCodeDataPolicy.prohibitSecrets, true);
  assert.equal(manifest.publicCodeDataPolicy.prohibitProductionCredentials, true);
  assert.equal(manifest.publicCodeDataPolicy.prohibitCustomerPersonalData, true);
  assert.equal(manifest.publicCodeDataPolicy.prohibitChildPersonalData, true);
});
