import test from "node:test";
import assert from "node:assert/strict";
import { makeFounderQuality } from "../server/founder-quality.mjs";

test("the owner can dispatch only offline AI Org quality on main", async () => {
  const calls = [];
  const quality = makeFounderQuality({
    gh: async args => calls.push(args),
    ghJson: async path => path === "user"
      ? { login: "appsworld2027" }
      : { workflow_runs: [{ id: 7, status: "completed" }] }
  });
  assert.deepEqual(await quality.start(), { status: 202, previousRunId: 7 });
  assert.equal((await quality.start()).status, 409);
  assert.deepEqual(calls, [[
    "workflow", "run", "quality.yml", "--repo", "appsworld2027/parent-plus-ai-org",
    "--ref", "main", "-f", "offline_fcc_probe=true"
  ]]);
});

test("non-owner and active workflow requests do not dispatch", async () => {
  for (const [login, status] of [["other", 403], ["appsworld2027", 409]]) {
    const quality = makeFounderQuality({
      gh: async () => assert.fail("unexpected dispatch"),
      ghJson: async path => path === "user" ? { login } : { workflow_runs: [{ id: 7, status: "queued" }] }
    });
    assert.equal((await quality.start()).status, status);
  }
});

test("reports the canonical evidence link and the actual individual job results", async () => {
  const quality = makeFounderQuality({
    ghJson: async path => path.includes("workflows")
      ? { workflow_runs: [{ id: 7, status: "completed", conclusion: "success", head_sha: "a".repeat(40) }] }
      : { jobs: [{ name: "quality", conclusion: "success" }, { name: "offline-adapter-probe", conclusion: "skipped" }] }
  });
  const { run } = await quality.status();
  assert.equal(run.url, "https://github.com/appsworld2027/parent-plus-ai-org/actions/runs/7");
  assert.equal(run.checks.quality, "success");
  assert.equal(run.checks["offline-adapter-probe"], "skipped");
});
