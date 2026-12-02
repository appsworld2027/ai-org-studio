import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { legacyEnginesEnabled } from "../server/legacy-engine-policy.mjs";
import { startClaude } from "../server/engines/claude.mjs";
import { startCodex } from "../server/engines/codex.mjs";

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

test("legacy process adapters reject outside the isolated fake E2E environment", () => {
  const previous = {
    nodeEnv: process.env.NODE_ENV,
    testMode: process.env.STUDIO_TEST_MODE,
    fakeMode: process.env.STUDIO_E2E_FAKE_ENGINES
  };
  try {
    process.env.NODE_ENV = "development";
    delete process.env.STUDIO_TEST_MODE;
    delete process.env.STUDIO_E2E_FAKE_ENGINES;
    assert.throws(() => startClaude({ cwd: process.cwd(), env: {}, emit() {} }), /disabled outside isolated fake E2E tests/);
    assert.throws(() => startCodex({ cwd: process.cwd(), env: {}, emit() {} }), /disabled outside isolated fake E2E tests/);
  } finally {
    if (previous.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous.nodeEnv;
    if (previous.testMode === undefined) delete process.env.STUDIO_TEST_MODE; else process.env.STUDIO_TEST_MODE = previous.testMode;
    if (previous.fakeMode === undefined) delete process.env.STUDIO_E2E_FAKE_ENGINES; else process.env.STUDIO_E2E_FAKE_ENGINES = previous.fakeMode;
  }
});
