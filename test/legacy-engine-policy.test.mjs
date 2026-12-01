import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { legacyEnginesEnabled } from "../server/legacy-engine-policy.mjs";

test("legacy Claude/Codex adapters are disabled in normal runtime", () => {
  assert.equal(legacyEnginesEnabled({}), false);
  assert.equal(legacyEnginesEnabled({ NODE_ENV: "development" }), false);
  assert.equal(legacyEnginesEnabled({ STUDIO_TEST_MODE: "true" }), false);
});

test("legacy adapters are available only to the isolated test harness", () => {
  assert.equal(legacyEnginesEnabled({ NODE_ENV: "test", STUDIO_TEST_MODE: "1" }), false);
  assert.equal(legacyEnginesEnabled({ NODE_ENV: "test", STUDIO_TEST_MODE: "1", STUDIO_E2E_FAKE_ENGINES: "1" }), true);
  assert.equal(legacyEnginesEnabled({ NODE_ENV: "development", STUDIO_TEST_MODE: "1", STUDIO_E2E_FAKE_ENGINES: "1" }), false);
});

test("production cannot enable legacy adapters, even with the test flag", () => {
  assert.equal(legacyEnginesEnabled({ NODE_ENV: "production", STUDIO_TEST_MODE: "1" }), false);
});

test("retired launcher refuses direct Claude/Codex execution", () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  for (const engine of ["claude", "codex"]) {
    const result = spawnSync("bash", [resolve(root, "bin/engine.sh"), engine], { encoding: "utf8" });
    assert.equal(result.status, 64);
    assert.match(result.stderr, /engines are disabled/i);
  }
});
