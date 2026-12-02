// Durable deduplicated founder notifications with explicit trust labels (S13, S15).
import { randomUUID } from "node:crypto";
import { TRUST_LABELS } from "./quality-evidence.mjs";

const KINDS = new Set([
  "quality-blocked",
  "receipt-stale",
  "ci-failed",
  "decision-pending",
  "dispatch-paused",
  "execution-verified",
]);
const SEVERITIES = new Set(["critical", "high", "medium", "info"]);
const FILE = "notifications.json";

export function makeNotificationCenter({ store, clock = () => new Date().toISOString(), maxPerProduct = 200 }) {
  if (!store) throw new Error("Notification store is required");

  const readAll = () => {
    const raw = store.readJson(FILE, {});
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  };

  function record({
    productId,
    dedupKey,
    kind,
    severity = "medium",
    title,
    detail = "",
    trustLabel = "reported",
    candidateSha = null,
    issueNumber = null,
  }) {
    if (!productId || !dedupKey) throw new Error("productId and dedupKey are required");
    if (!KINDS.has(kind)) throw new Error(`Unsupported notification kind: ${kind}`);
    if (!SEVERITIES.has(severity)) throw new Error(`Unsupported severity: ${severity}`);
    if (!TRUST_LABELS.has(trustLabel)) throw new Error(`Unsupported trust label: ${trustLabel}`);
    if (typeof title !== "string" || !title.trim()) throw new Error("Notification title is required");

    const now = clock();
    const all = readAll();
    const list = Array.isArray(all[productId]) ? all[productId] : [];
    const existing = list.find((item) => item.dedupKey === dedupKey);

    if (existing) {
      existing.occurrences = (existing.occurrences || 1) + 1;
      existing.lastSeenAt = now;
      existing.title = title.trim();
      existing.detail = String(detail || "");
      existing.severity = severity;
      existing.trustLabel = trustLabel;
      existing.candidateSha = candidateSha || existing.candidateSha || null;
      existing.issueNumber = issueNumber ?? existing.issueNumber ?? null;
      // If a previously acknowledged issue recurred with a worse or unverified state, keep history visible.
      if (existing.acknowledgedAt && kind !== "execution-verified") {
        existing.reopenedAt = now;
        existing.acknowledgedAt = null;
        existing.acknowledgedBy = null;
      }
      all[productId] = list.slice(0, maxPerProduct);
      store.writeJson(FILE, all);
      return { notification: existing, deduplicated: true };
    }

    const entry = {
      id: "notif_" + randomUUID().slice(0, 12),
      productId,
      dedupKey,
      kind,
      severity,
      title: title.trim(),
      detail: String(detail || ""),
      trustLabel,
      candidateSha: candidateSha || null,
      issueNumber: issueNumber ?? null,
      occurrences: 1,
      createdAt: now,
      lastSeenAt: now,
      acknowledgedAt: null,
      acknowledgedBy: null,
    };
    all[productId] = [entry, ...list].slice(0, maxPerProduct);
    store.writeJson(FILE, all);
    return { notification: entry, deduplicated: false };
  }

  function list({ productId, includeAcknowledged = false } = {}) {
    if (!productId) throw new Error("productId is required");
    const all = readAll();
    const items = Array.isArray(all[productId]) ? all[productId] : [];
    const filtered = includeAcknowledged ? items : items.filter((n) => !n.acknowledgedAt);
    return {
      productId,
      unreadCount: items.filter((n) => !n.acknowledgedAt).length,
      totalCount: items.length,
      notifications: filtered,
    };
  }

  function acknowledge({ productId, id, actor = "founder" } = {}) {
    if (!productId || !id) throw new Error("productId and id are required");
    const all = readAll();
    const items = Array.isArray(all[productId]) ? all[productId] : [];
    const target = items.find((n) => n.id === id);
    if (!target) return null;
    if (!target.acknowledgedAt) {
      target.acknowledgedAt = clock();
      target.acknowledgedBy = String(actor || "founder");
      store.writeJson(FILE, all);
    }
    return target;
  }

  function ingestQualityEvaluation({ productId, evaluation }) {
    if (!productId || !evaluation?.candidateSha) return null;
    const sha = evaluation.candidateSha;
    if (evaluation.trustLabel === "blocked") {
      const reasons = Object.values(evaluation.gates || {})
        .filter((g) => g.trustLabel === "blocked")
        .map((g) => g.reason)
        .join("; ");
      return record({
        productId,
        dedupKey: `quality-blocked:${sha}`,
        kind: evaluation.gates?.ci?.trustLabel === "blocked" ? "ci-failed" : "quality-blocked",
        severity: "high",
        title: `Candidate ${sha.slice(0, 7)} blocked`,
        detail: reasons || "Independent quality gate blocked",
        trustLabel: "blocked",
        candidateSha: sha,
      });
    }
    if (evaluation.trustLabel === "stale") {
      return record({
        productId,
        dedupKey: `receipt-stale:${sha}`,
        kind: "receipt-stale",
        severity: "medium",
        title: `Stale evidence for candidate ${sha.slice(0, 7)}`,
        detail: "One or more receipts do not match the current candidate SHA.",
        trustLabel: "stale",
        candidateSha: sha,
      });
    }
    if (evaluation.verified) {
      return record({
        productId,
        dedupKey: `execution-verified:${sha}`,
        kind: "execution-verified",
        severity: "info",
        title: `Candidate ${sha.slice(0, 7)} verified`,
        detail: "Exact-SHA execution, independent QA, independent review, and CI passed.",
        trustLabel: "verified",
        candidateSha: sha,
      });
    }
    return null;
  }

  return { record, list, acknowledge, ingestQualityEvaluation };
}
