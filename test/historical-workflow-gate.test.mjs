import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("Studio discovery workflow no longer requires private visibility or unattended opt-in", () => {
  const workflow = readFileSync(new URL("../.github/workflows/ai-agents.yml", import.meta.url), "utf8");
  assert.ok(!workflow.includes("vars.UNATTENDED_AGENTS"));
  assert.ok(!workflow.includes("github.event.repository.private"));
  assert.ok(workflow.includes("agent-worker.yml@599c3f779d010043c5f25c1c9bfb500f431049b6"));
});
