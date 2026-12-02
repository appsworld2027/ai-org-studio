import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeStore } from "../server/store.mjs";
import { makeNotificationCenter } from "../server/notifications.mjs";
import { evaluateQualityEvidence } from "../server/quality-evidence.mjs";

test("notification center deduplicates repeated alerts, persists acknowledgement, and reopens on recurrence", () => {
  const dir = mkdtempSync(join(tmpdir(), "studio-notif-"));
  let tick = 0;
  const clock = () => `2026-12-02T18:00:0${tick++}Z`;
  try {
    const store = makeStore(dir);
    const center = makeNotificationCenter({ store, clock });

    const first = center.record({
      productId: "parent-plus",
      dedupKey: "quality-blocked:" + "a".repeat(40),
      kind: "quality-blocked",
      severity: "high",
      title: "Candidate blocked",
      detail: "QA failed",
      trustLabel: "blocked",
      candidateSha: "a".repeat(40),
    });
    assert.equal(first.deduplicated, false);
    assert.equal(first.notification.occurrences, 1);

    const second = center.record({
      productId: "parent-plus",
      dedupKey: "quality-blocked:" + "a".repeat(40),
      kind: "quality-blocked",
      severity: "high",
      title: "Candidate blocked",
      detail: "QA failed again",
      trustLabel: "blocked",
      candidateSha: "a".repeat(40),
    });
    assert.equal(second.deduplicated, true);
    assert.equal(second.notification.occurrences, 2);

    const listed = center.list({ productId: "parent-plus" });
    assert.equal(listed.unreadCount, 1);
    assert.equal(listed.notifications.length, 1);

    const acked = center.acknowledge({ productId: "parent-plus", id: first.notification.id, actor: "ankit" });
    assert.equal(acked.acknowledgedBy, "ankit");
    assert.equal(center.list({ productId: "parent-plus" }).unreadCount, 0);
    assert.equal(center.list({ productId: "parent-plus", includeAcknowledged: true }).notifications.length, 1);

    // Recurrence reopens unacknowledged notification cleanly without creating a duplicate row.
    const third = center.record({
      productId: "parent-plus",
      dedupKey: "quality-blocked:" + "a".repeat(40),
      kind: "quality-blocked",
      severity: "high",
      title: "Candidate still blocked",
      trustLabel: "blocked",
      candidateSha: "a".repeat(40),
    });
    assert.equal(third.deduplicated, true);
    assert.equal(third.notification.occurrences, 3);
    assert.equal(center.list({ productId: "parent-plus" }).unreadCount, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("ingestQualityEvaluation records stale/blocked/verified alerts with trust labels", () => {
  const dir = mkdtempSync(join(tmpdir(), "studio-notif-qual-"));
  try {
    const store = makeStore(dir);
    const center = makeNotificationCenter({ store });
    const sha = "c".repeat(40);
    const staleEval = evaluateQualityEvidence({
      candidateSha: sha,
      executionReceipt: { candidateSha: sha, model: "groq/openai/gpt-oss-120b", ok: true },
      qaReceipt: { candidateSha: "d".repeat(40), model: "groq/qwen/qwen3.8-27b", verdict: "PASS" },
    });
    const res = center.ingestQualityEvaluation({ productId: "demo", evaluation: staleEval });
    assert.equal(res.notification.kind, "receipt-stale");
    assert.equal(res.notification.trustLabel, "stale");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
