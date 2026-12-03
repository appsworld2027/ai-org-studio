import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { authorizeExecution, evaluateWorkerPolicy } from "../server/execution-policy.mjs";

const freeOnlyManifest = {
  executionPolicy: {
    enabled: true,
    allowedEngines: ["free"],
    allowPaidFallback: false
  }
};

const multiEngineManifest = {
  executionPolicy: {
    enabled: true,
    allowedEngines: ["free", "claude", "codex"],
    allowPaidFallback: false
  }
};

const availableEngines = {
  free: true,
  claude: true,
  codex: true
};

test("Missing policy fails closed", () => {
  assert.equal(authorizeExecution().allowed, false);
});

test("Disabled execution cannot launch agents", () => {
  assert.equal(authorizeExecution({
    manifest: {
      executionPolicy: {
        ...freeOnlyManifest.executionPolicy,
        enabled: false
      }
    },
    availableEngines
  }).allowed, false);
});

test("Authorized free engine can run", () => {
  const result = authorizeExecution({
    manifest: freeOnlyManifest,
    availableEngines
  });

  assert.equal(result.allowed, true);
  assert.equal(result.engine, "free");
  assert.equal(result.fallback, false);
});

for (const engine of ["claude", "codex", "unknown"]) {
  test(`Engine ${engine} is blocked when not in manifest.allowedEngines`, () => {
    assert.equal(authorizeExecution({
      manifest: freeOnlyManifest,
      requestedEngine: engine,
      availableEngines
    }).allowed, false);
  });
}

test("User-configured subscription engines run when authorized and available without silent fallback", () => {
  for (const engine of ["free", "claude", "codex"]) {
    const res = authorizeExecution({
      manifest: multiEngineManifest,
      requestedEngine: engine,
      availableEngines
    });
    assert.equal(res.allowed, true);
    assert.equal(res.engine, engine);
    assert.equal(res.fallback, false);
  }
});

test("Unavailable engine never silently falls back", () => {
  assert.equal(authorizeExecution({
    manifest: freeOnlyManifest,
    availableEngines: {
      free: false,
      claude: true,
      codex: true
    }
  }).allowed, false);

  assert.equal(authorizeExecution({
    manifest: multiEngineManifest,
    requestedEngine: "claude",
    availableEngines: {
      free: true,
      claude: false,
      codex: true
    }
  }).allowed, false);
});

test("Unsafe fallback configuration and unsupported engines are rejected", () => {
  assert.equal(authorizeExecution({
    manifest: {
      executionPolicy: {
        ...freeOnlyManifest.executionPolicy,
        allowPaidFallback: true
      }
    },
    availableEngines
  }).allowed, false);

  assert.equal(authorizeExecution({
    manifest: {
      executionPolicy: {
        enabled: true,
        allowedEngines: ["free", "unknown-paid-engine"],
        allowPaidFallback: false
      }
    },
    availableEngines
  }).allowed, false);
});

test("evaluateWorkerPolicy reflects real readiness instead of hardcoded denial", () => {
  const ready = evaluateWorkerPolicy({
    manifest: multiEngineManifest,
    requestedEngine: "claude",
    availableEngines,
    workerReady: true,
    isolatedBrokerReady: true
  });
  assert.equal(ready.dispatchEligible, true);
  assert.equal(ready.engine, "claude");

  const unisolated = evaluateWorkerPolicy({
    manifest: multiEngineManifest,
    requestedEngine: "free",
    availableEngines,
    workerReady: true,
    isolatedBrokerReady: false
  });
  assert.equal(unisolated.dispatchEligible, false);
  assert.match(unisolated.reason, /isolated/i);
});

test("the real Studio manifest enables Groq free-only execution", () => {
  const actual = JSON.parse(readFileSync(new URL("../.ai-org/manifest.json", import.meta.url), "utf8"));
  assert.equal(actual.executionPolicy.enabled, true);
  assert.deepEqual(actual.executionPolicy.allowedEngines, ["free"]);
  assert.equal(actual.executionPolicy.allowPaidFallback, false);
  assert.equal(actual.executionPolicy.provider, "groq");
  assert.equal(actual.executionPolicy.models.builder, "groq/openai/gpt-oss-120b");
  assert.equal(actual.executionPolicy.models.reviewer, "groq/qwen/qwen3.8-27b");
});
