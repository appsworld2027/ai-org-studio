// Release health, verified rollback/disable state (S10), and delivery lane conflict checks (S08).
const SHA_RE = /^[a-f0-9]{40}$/;

export function projectReleaseHealth({
  targetSha,
  deployments = [],
  rollbackTargetSha = null,
  rollbackVerified = false,
  featureFlags = [],
} = {}) {
  const sha = String(targetSha || "").toLowerCase();
  if (!SHA_RE.test(sha)) {
    return {
      targetSha: targetSha || null,
      trustLabel: "unknown",
      healthy: false,
      rollbackReady: false,
      flags: [],
      history: [],
      reason: "Exact 40-char target SHA is required",
    };
  }

  const normalizedDeployments = Array.isArray(deployments) ? deployments : [];
  const exactRuns = normalizedDeployments.filter((d) => String(d?.sha || d?.commitSha || "").toLowerCase() === sha);
  const latest = exactRuns[0] || null;
  const staleOnly = normalizedDeployments.length > 0 && exactRuns.length === 0;

  let trustLabel = "unknown";
  let healthy = false;
  let reason = "No deployment or smoke record for target SHA";

  if (staleOnly) {
    trustLabel = "stale";
    reason = "Deployment records exist only for other commits";
  } else if (latest) {
    const status = String(latest.status || "").toLowerCase();
    const smokePassed = latest.smokePassed === true;
    const accessVerified = latest.accessVerified === true;
    if (status === "failed" || status === "rolled_back" || latest.smokePassed === false) {
      trustLabel = "blocked";
      reason = status === "rolled_back" ? "Release rolled back after health failure" : "Deployment or health smoke check failed";
    } else if (status === "success" && smokePassed && accessVerified) {
      trustLabel = "verified";
      healthy = true;
      reason = "Exact-SHA deployment, access check, and smoke test verified";
    } else {
      trustLabel = "reported";
      reason = "Deployment reported without complete smoke and access-control proof";
    }
  }

  const normalizedRollbackSha = String(rollbackTargetSha || "").toLowerCase();
  const rollbackReady = Boolean(SHA_RE.test(normalizedRollbackSha) && normalizedRollbackSha !== sha && rollbackVerified === true);
  const flags = (Array.isArray(featureFlags) ? featureFlags : []).map((f) => ({
    key: String(f?.key || ""),
    enabled: Boolean(f?.enabled),
    killSwitchVerified: Boolean(f?.killSwitchVerified),
    trustLabel: f?.killSwitchVerified ? "verified" : "reported",
  })).filter((f) => f.key);

  return {
    targetSha: sha,
    trustLabel,
    healthy,
    rollbackReady,
    rollbackTargetSha: SHA_RE.test(normalizedRollbackSha) ? normalizedRollbackSha : null,
    flags,
    history: normalizedDeployments.slice(0, 20),
    reason,
  };
}

export function evaluateDeliveryLanes({ lanes = [], tasks = [] } = {}) {
  const laneEntries = Array.isArray(lanes) ? lanes : [];
  const pathOwners = new Map();
  const conflicts = [];

  for (const lane of laneEntries) {
    const id = String(lane?.id || lane?.name || "").trim();
    if (!id) continue;
    for (const file of lane.ownedPaths || []) {
      const normalized = String(file || "").trim().replace(/^\/+/, "");
      if (!normalized) continue;
      const prior = pathOwners.get(normalized);
      if (prior && prior !== id) {
        conflicts.push({ path: normalized, lanes: [prior, id], trustLabel: "blocked" });
      } else {
        pathOwners.set(normalized, id);
      }
    }
  }

  const activeAttempts = (Array.isArray(tasks) ? tasks : []).map((t) => ({
    taskId: String(t?.taskId || ""),
    role: String(t?.role || ""),
    lane: String(t?.lane || "unassigned"),
    attempt: Number.isInteger(t?.attempt) && t.attempt > 0 ? t.attempt : 1,
    leaseHolder: t?.leaseHolder ? String(t.leaseHolder) : null,
    receiptVerified: Boolean(t?.receiptVerified),
    trustLabel: t?.receiptVerified ? "verified" : t?.leaseHolder ? "reported" : "unknown",
  })).filter((t) => t.taskId);

  return {
    ok: conflicts.length === 0,
    trustLabel: conflicts.length > 0 ? "blocked" : activeAttempts.some((a) => !a.receiptVerified) ? "reported" : activeAttempts.length ? "verified" : "unknown",
    conflicts,
    lanes: laneEntries.map((l) => ({
      id: String(l?.id || l?.name || ""),
      owner: String(l?.owner || ""),
      ownedPaths: Array.isArray(l?.ownedPaths) ? l.ownedPaths : [],
    })),
    activeAttempts,
  };
}
