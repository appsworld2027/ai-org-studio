import test from 'node:test';
import assert from 'node:assert/strict';
import { auditBranchInventory, toolForBranch, validateToolBranchName } from '../scripts/branch-policy.mjs';

test('branch naming is descriptive only; any valid GitHub branch name is accepted', () => {
  assert.equal(toolForBranch('ChatGPT/old-branch').id, 'chatgpt');
  assert.equal(validateToolBranchName('ChatGPT/old-branch').valid, true);
  assert.equal(validateToolBranchName('gemini-audit').valid, true);
  assert.equal(validateToolBranchName('Gemini-audit').valid, true);
  assert.equal(validateToolBranchName('Claude-workflow-fix').valid, true);
  assert.equal(validateToolBranchName('main').tool, null);
  assert.equal(validateToolBranchName('').valid, false);
});

test('branch inventory has no artificial per-tool count cap', () => {
  const branches = ['main', ...Array.from({ length: 20 }, (_, i) => `chatgpt-parallel-${i}`), 'gemini/studio-audit-remediation', 'feature/any-name'];
  const report = auditBranchInventory(branches);
  assert.equal(report.ok, true);
  assert.equal(report.totalBranches, 23);
  assert.equal(report.byTool.chatgpt.length, 20);
  assert.equal(report.byTool.Gemini.length, 1);
  assert.equal(report.limit, null);
  assert.deepEqual(report.violations, []);
  assert.deepEqual(report.invalidNames, []);
});