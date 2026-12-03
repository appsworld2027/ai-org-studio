import test from "node:test";
import assert from "node:assert/strict";
import { auditBranchInventory, toolForBranch, validateToolBranchName } from "../scripts/branch-policy.mjs";

test("branch inventory counts every remote tool ref, including merged legacy refs", () => {
  const report = auditBranchInventory([
    "main",
    "chatgpt-studio-audit-fixes",
    "chatgpt-studio-model-switch",
    "chatgpt-studio-quality-test",
    "chatgpt-sync-branch-policy",
  ]);
  assert.equal(report.ok, false);
  assert.equal(report.byTool.chatgpt.length, 4);
  assert.deepEqual(report.violations[0], {
    tool: "chatgpt", count: 4, limit: 3,
    branches: [
      "chatgpt-studio-audit-fixes",
      "chatgpt-studio-model-switch",
      "chatgpt-studio-quality-test",
      "chatgpt-sync-branch-policy",
    ],
  });
});

test("exactly three tool branches pass and non-tool branches do not count", () => {
  const report = auditBranchInventory([
    "main", "release/2026", "chatgpt-a", "chatgpt-b", "chatgpt-c",
    "Gemini-review", "Claude-skill",
  ]);
  assert.equal(report.ok, true);
  assert.equal(report.byTool.chatgpt.length, 3);
  assert.equal(report.byTool.Gemini.length, 1);
  assert.equal(report.byTool.Claude.length, 1);
});

test("legacy tool branch spellings count but fail canonical naming", () => {
  assert.equal(toolForBranch("ChatGPT/old-branch").id, "chatgpt");
  assert.equal(validateToolBranchName("ChatGPT/old-branch").valid, false);
  assert.equal(validateToolBranchName("gemini-audit").valid, false);
  assert.equal(validateToolBranchName("Gemini-audit").valid, true);
  assert.equal(validateToolBranchName("Claude-workflow-fix").valid, true);
  assert.equal(validateToolBranchName("main").tool, null);
});

test("invalid branch purpose slugs fail", () => {
  assert.equal(validateToolBranchName("chatgpt-Uppercase").valid, false);
  assert.equal(validateToolBranchName("chatgpt-two_words").valid, false);
  assert.equal(validateToolBranchName("chatgpt-branch-policy").valid, true);
});
