// Exact-candidate quality evidence & trust-label projection (S09, S15).
// Separates verified exact-SHA receipts from reported text comments, stale SHAs, and unknown state.
import { createHmac, timingSafeEqual } from "node:crypto";
import { inferFamily } from "./team.mjs";

export const TRUST_LABELS = new Set(["verified", "reported", "stale", "unknown", "blocked"]);
const SHA_RE = /^[a-f0-9]{40}$|^[a-f0-9]{64}$/;

function canonicalJson(value) {
  if (value === null || typeof value === "boolean" || typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") return Number.isFinite(value) ? JSON.stringify(value) : "null";
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (typeof value === "object") {
    return "{" + Object.keys(value).sort().map((k) => JSON.stringify(k) + ":" + canonicalJson(value[k])).join(",") + "}";
  }
  return "null";
}

export function verifyHmacReceipt(receipt, signingKey = "") {
  if (!receipt || typeof receipt !== "object") return { ok: false, reason: "missing receipt" };
  if (!signingKey) return { ok: true, signed: false };
  const sig = String(receipt.controllerSignature || "");
  if (!sig.startsWith("hmac-sha256:")) return { ok: false, reason: "missing hmac signature" };
  const expected = "hmac-sha256:" + createHmac("sha256", signingKey).update(canonicalJson(receipt.payload ?? receipt)).digest("hex");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, reason: "invalid hmac signature" };
  }
  return { ok: true, signed: true };
}

function receiptModelFamily(receipt) {
  const p = receipt?.payload ?? receipt;
  if (!p) return "";
  return String(p.modelFamily || p.family || inferFamily(p.model || ""));
}

function receiptCandidateSha(receipt) {
  const p = receipt?.payload ?? receipt;
  return String(p?.candidateSha || p?.commitSha || p?.headSha || "").toLowerCase();
}

function checkReceipt({ label, receipt, candidateSha, builderFamily = "", requireDistinctFamily = false, signingKey = "" }) {
  if (!receipt) {
    return { gate: label, trustLabel: "unknown", ok: false, reason: `${label} receipt unavailable` };
  }
  const sigCheck = verifyHmacReceipt(receipt, signingKey);
  if (!sigCheck.ok) {
    return { gate: label, trustLabel: "blocked", ok: false, reason: `${label}: ${sigCheck.reason}` };
  }
  const p = receipt?.payload ?? receipt;
  const sha = receiptCandidateSha(receipt);
  if (!SHA_RE.test(sha) || sha !== candidateSha) {
    return {
      gate: label,
      trustLabel: "stale",
      ok: false,
      candidateSha: sha || null,
      reason: `${label} SHA mismatch (${sha || "missing"} !== ${candidateSha})`,
    };
  }
  const family = receiptModelFamily(receipt);
  if (requireDistinctFamily && (!family || !builderFamily || family === builderFamily)) {
    return {
      gate: label,
      trustLabel: "blocked",
      ok: false,
      family: family || null,
      reason: `${label} did not run on an independent model family from builder (${builderFamily || "unknown"})`,
    };
  }
  const verdict = String(p.verdict || p.outcome || p.status || "").toUpperCase();
  if (["REJECT", "CHANGES_REQUIRED", "FAIL", "FAILED", "ERROR"].includes(verdict) || p.passed === false || p.ok === false) {
    return {
      gate: label,
      trustLabel: "blocked",
      ok: false,
      family: family || null,
      verdict,
      reason: `${label} verdict rejected candidate (${verdict || "failed"})`,
    };
  }
  if (requireDistinctFamily && !["PASS", "APPROVE", "APPROVED", "PASSED"].includes(verdict) && p.passed !== true) {
    return {
      gate: label,
      trustLabel: "reported",
      ok: false,
      family: family || null,
      reason: `${label} has no explicit passing verdict`,
    };
  }
  return {
    gate: label,
    trustLabel: "verified",
    ok: true,
    family: family || null,
    model: p.model || null,
    candidateSha: sha,
  };
}

export function evaluateQualityEvidence({
  candidateSha,
  executionReceipt = null,
  qaReceipt = null,
  reviewReceipt = null,
  ciChecks = [],
  comments = [],
  signingKey = "",
} = {}) {
  const normalizedSha = String(candidateSha || "").toLowerCase();
  if (!SHA_RE.test(normalizedSha)) {
    return {
      candidateSha: candidateSha || null,
      trustLabel: "unknown",
      verified: false,
      reason: "Valid 40/64-char candidate SHA is required",
      gates: {},
      reportedComments: [],
      missingEvidence: ["candidateSha"],
    };
  }

  const execGate = checkReceipt({
    label: "execution",
    receipt: executionReceipt,
    candidateSha: normalizedSha,
    signingKey,
  });
  const builderFamily = execGate.family || receiptModelFamily(executionReceipt);

  const qaGate = checkReceipt({
    label: "qa",
    receipt: qaReceipt,
    candidateSha: normalizedSha,
    builderFamily,
    requireDistinctFamily: true,
    signingKey,
  });

  const reviewGate = checkReceipt({
    label: "review",
    receipt: reviewReceipt,
    candidateSha: normalizedSha,
    builderFamily,
    requireDistinctFamily: true,
    signingKey,
  });

  const normalizedCi = Array.isArray(ciChecks) ? ciChecks : [];
  const ciForSha = normalizedCi.filter((c) => String(c?.headSha || c?.sha || "").toLowerCase() === normalizedSha);
  const ciStale = normalizedCi.length > 0 && ciForSha.length === 0;
  const ciFailed = ciForSha.some((c) => ["failure", "cancelled", "timed_out", "action_required"].includes(String(c?.conclusion || "").toLowerCase()));
  const ciPassed = ciForSha.length > 0 && ciForSha.every((c) => String(c?.status || "completed").toLowerCase() === "completed" && String(c?.conclusion || "").toLowerCase() === "success");
  const ciGate = ciFailed
    ? { gate: "ci", trustLabel: "blocked", ok: false, reason: "CI check failed on candidate SHA" }
    : ciStale
      ? { gate: "ci", trustLabel: "stale", ok: false, reason: "Available CI checks belong to a different SHA" }
      : ciPassed
        ? { gate: "ci", trustLabel: "verified", ok: true, count: ciForSha.length }
        : { gate: "ci", trustLabel: "unknown", ok: false, reason: "No completed passing CI run for candidate SHA" };

  // Text comments can never establish verified QA/review — classify strictly as reported.
  const reportedComments = (Array.isArray(comments) ? comments : []).map((c, idx) => ({
    id: c?.id ?? idx + 1,
    author: String(c?.author || c?.user?.login || "unknown"),
    trustLabel: "reported",
    claimedVerdict: /\b(approve|pass)\b/i.test(String(c?.body || "")) ? "claimed-pass-unverified" : "note",
  }));

  const gates = { execution: execGate, qa: qaGate, review: reviewGate, ci: ciGate };
  const gateList = Object.values(gates);
  const missingEvidence = gateList.filter((g) => g.trustLabel === "unknown").map((g) => g.gate);

  let trustLabel = "verified";
  if (gateList.some((g) => g.trustLabel === "blocked")) trustLabel = "blocked";
  else if (gateList.some((g) => g.trustLabel === "stale")) trustLabel = "stale";
  else if (gateList.some((g) => g.trustLabel !== "verified")) {
    trustLabel = reportedComments.length > 0 ? "reported" : "unknown";
  }

  return {
    candidateSha: normalizedSha,
    trustLabel,
    verified: trustLabel === "verified",
    gates,
    reportedComments,
    missingEvidence,
  };
}
