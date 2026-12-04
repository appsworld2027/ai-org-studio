import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const AI_ORG_PIN = "599c3f779d010043c5f25c1c9bfb500f431049b6";

test("Studio manual worker dispatch uses the current AI Org revision without local admission gates", () => {
  const workflow = read(".github/workflows/ai-agents.yml");
  const usesLine = workflow.split("\n").find(line => line.includes("uses: appsworld2027/parent-plus-ai-org/.github/workflows/agent-worker.yml@"));
  const handbookLine = workflow.split("\n").find(line => line.includes("handbook_ref:"));
  assert.ok(usesLine, "missing immutable reusable-worker pin");
  assert.ok(handbookLine, "missing immutable handbook pin");
  assert.equal(usesLine.split("@")[1].trim(), AI_ORG_PIN);
  assert.equal(handbookLine.split(":")[1].trim(), AI_ORG_PIN);
  assert.ok(!workflow.includes("UNATTENDED_AGENTS"));
  assert.ok(!workflow.includes("github.event.repository.private"));
  assert.ok(workflow.includes("AI_ORG_PROVIDER_CREDENTIALS:"));
  assert.ok(workflow.includes("AI_ORG_HANDBOOK_SSH_KEY:"));
  assert.ok(!workflow.includes("AI_ORG_PROVIDER_ELIGIBILITY"));
  for (const key of ["NVIDIA_NIM_API_KEY","OPENAI_API_KEY","ANTHROPIC_API_KEY","CODEX_AUTH_JSON","CLAUDE_CODE_OAUTH_TOKEN"]) assert.ok(!workflow.includes(key), "unexpected agent credential: " + key);
});

test("Studio connectivity workflow is pinned to the same validated AI Org revision", () => {
  const workflow = read(".github/workflows/ai-org-connectivity.yml");
  const usesLine = workflow.split("\n").find(line => line.includes("uses: appsworld2027/parent-plus-ai-org/.github/workflows/handbook-connectivity.yml@"));
  const handbookLine = workflow.split("\n").find(line => line.includes("handbook_ref:"));
  assert.ok(usesLine);
  assert.ok(handbookLine);
  assert.equal(usesLine.split("@")[1].trim(), AI_ORG_PIN);
  assert.equal(handbookLine.split(":")[1].trim(), AI_ORG_PIN);
});
