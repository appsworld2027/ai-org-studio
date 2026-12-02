import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { evaluateQualityEvidence } from "../server/quality-evidence.mjs";

const SHA = "a".repeat(40);
const OTHER_SHA = "b".repeat(40);
const KEY = "test-signing-key";

function sign(payload) {
  const sorted = JSON.stringify(
    Object.fromEntries(Object.keys(payload).sort().map((k) => [k, payload[k]]))
  );
  return {
    payload,
    controllerSignature: "hmac-sha256:" + createHmac("sha256", KEY).update(sorted).digest("hex"),
  };
}

test("evaluateQualityEvidence verifies exact-SHA independent QA and review receipts", () => {
  const result = evaluateQualityEvidence({
    candidateSha: SHA,
    signingKey: KEY,
    executionReceipt: sign({ candidateSha: SHA, model: "groq/openai/gpt-oss-120b", status: "completed", ok: true }),
    qaReceipt: sign({ candidateSha: SHA, model: "groq/qwen/qwen3.8-27b", verdict: "PASS" }),
    reviewReceipt: sign({ candidateSha: SHA, model: "openrouter/google/gemma-4-31b-it:free", verdict: "APPROVE" }),
    ciChecks: [{ headSha: SHA, status: "completed", conclusion: "success" }],
  });
  assert.equal(result.verified, true);
  assert.equal(result.trustLabel, "verified");
  assert.deepEqual(result.missingEvidence, []);
});

test("rejects text comments claiming PASS/APPROVE as reported-only, never verified", () => {
  const result = evaluateQualityEvidence({
    candidateSha: SHA,
    comments: [{ id: 1, author: "bot", body: "Verdict: APPROVE and PASS" }],
  });
  assert.equal(result.verified, false);
  assert.equal(result.trustLabel, "reported");
  assert.equal(result.reportedComments[0].trustLabel, "reported");
  assert.equal(result.reportedComments[0].claimedVerdict, "claimed-pass-unverified");
});

test("flags mismatched SHA receipts as stale and same-family reviewer as blocked", () => {
  const stale = evaluateQualityEvidence({
    candidateSha: SHA,
    executionReceipt: { candidateSha: SHA, model: "groq/openai/gpt-oss-120b", ok: true },
    qaReceipt: { candidateSha: OTHER_SHA, model: "groq/qwen/qwen3.8-27b", verdict: "PASS" },
    reviewReceipt: { candidateSha: SHA, model: "groq/qwen/qwen3.8-27b", verdict: "APPROVE" },
    ciChecks: [{ headSha: SHA, status: "completed", conclusion: "success" }],
  });
  assert.equal(stale.verified, false);
  assert.equal(stale.trustLabel, "stale");
  assert.equal(stale.gates.qa.trustLabel, "stale");

  const sameFamily = evaluateQualityEvidence({
    candidateSha: SHA,
    executionReceipt: { candidateSha: SHA, model: "claude:opus", family: "claude", ok: true },
    qaReceipt: { candidateSha: SHA, model: "claude:sonnet", family: "claude", verdict: "PASS" },
    reviewReceipt: { candidateSha: SHA, model: "groq/qwen/qwen3.8-27b", verdict: "APPROVE" },
    ciChecks: [{ headSha: SHA, status: "completed", conclusion: "success" }],
  });
  assert.equal(sameFamily.verified, false);
  assert.equal(sameFamily.trustLabel, "blocked");
  assert.match(sameFamily.gates.qa.reason, /independent model family/i);
});

test("tampered HMAC signature is blocked fail-closed", () => {
  const bad = evaluateQualityEvidence({
    candidateSha: SHA,
    signingKey: KEY,
    executionReceipt: {
      payload: { candidateSha: SHA, model: "groq/openai/gpt-oss-120b", ok: true },
      controllerSignature: "hmac-sha256:" + "0".repeat(64),
    },
  });
  assert.equal(bad.verified, false);
  assert.equal(bad.trustLabel, "blocked");
  assert.match(bad.gates.execution.reason, /invalid hmac signature/i);
});
