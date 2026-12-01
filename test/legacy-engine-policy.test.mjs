import test from "node:test";
import assert from "node:assert/strict";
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
