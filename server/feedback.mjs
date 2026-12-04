// Feedback & Correction Workflow — Studio ↔ AI Org integration
// Pure logic + GitHub API calls for the founder review inbox and correction tracking

import { createHash } from "node:crypto";
import { ghJson } from "./utils.mjs";

export const FEEDBACK_STATES = {
  DELIVERED: "delivered",           // ai:delivery label present
  FEEDBACK_GIVEN: "feedback_given", // feedback command observed; actor and worker are not verified
  FIX_IN_PROGRESS: "fix_in_progress", // ai:fix issue exists; execution is not verified
  QA_IN_PROGRESS: "qa_in_progress",   // ai:qa label; QA run is not verified
  REVIEW_IN_PROGRESS: "review_in_progress", // ai:review label; independent verdict is not verified
  READY_FOR_TEST: "ready_for_test",   // exact-head HTTPS Preview plus matching verified access-control receipt is available
  ACCEPTED: "accepted",               // approval comment observed; merge/release is separate
  MERGED: "merged",                   // PR merged into its target; release is separate
  BLOCKED: "blocked",                 // ai:blocked label
  PREVIEW_PENDING: "preview_pending", // founder-test PR exists but preview access protection is not independently verified
  CLOSED_UNVERIFIED: "closed_unverified", // issue or PR closed; merge/integration not established
};

function slugOf(title = "") {
  return (title.match(/\[([a-z0-9-]+)\]\s*$/) || title.match(/^ai\/(?:contract|build|fix)-([a-z0-9-]+?)(?:-\d+)?$/) || [])[1] || null;
}

async function getRepoData(p) {
  const R = `repos/${p.repo}`;
  const [issues, pulls, comments] = await Promise.all([
    ghJson(`${R}/issues?state=all&per_page=100&labels=ai:delivery`),
    ghJson(`${R}/pulls?state=all&per_page=100`),
    ghJson(`${R}/issues/comments?sort=created&direction=desc&per_page=100`),
  ]);
  return { issues, pulls, comments };
}

function parseFounderCommand(body = "") {
  const trimmed = body.trim();
  if (/^\/approve\b/i.test(trimmed)) return { type: "approve", text: trimmed.replace(/^\/approve\b/i, "").trim() };
  if (/^\/changes\b/i.test(trimmed)) return { type: "changes", text: trimmed.replace(/^\/changes\b/i, "").trim() };
  if (/^\/discuss\b/i.test(trimmed)) return { type: "discuss", text: trimmed.replace(/^\/discuss\b/i, "").trim() };
  if (/^\/next\b/i.test(trimmed)) return { type: "next", text: trimmed.replace(/^\/next\b/i, "").trim() };
  if (/^\/stop\b/i.test(trimmed)) return { type: "stop", text: trimmed.replace(/^\/stop\b/i, "").trim() };
  return null;
}

function newestFirst(items) {
  if (!Array.isArray(items) || !items.length) return null;
  if (items.length === 1) return items;
  const hasTimes = items.every(item => Number.isFinite(Date.parse(item?.created_at || "")));
  const hasIds = items.every(item => Number.isSafeInteger(Number(item?.id)) && Number(item.id) > 0);
  if (!hasTimes && !hasIds) return null;
  return [...items].sort((a, b) => {
    if (hasTimes) {
      const byTime = Date.parse(b.created_at) - Date.parse(a.created_at);
      if (byTime) return byTime;
    }
    return Number(b.id) - Number(a.id);
  });
}

export async function findPreviewUrl(repo, pr, getJson = ghJson) {
  const sha = pr?.head?.sha;
  if (!sha) return null;
  const safeHttps = (value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !!url.hostname && !url.username && !url.password;
    } catch { return false; }
  };
  try {
    const deployments = await getJson(`repos/${repo}/deployments?sha=${encodeURIComponent(sha)}&per_page=20`);
    const candidates = (Array.isArray(deployments) ? deployments : []).filter(deployment =>
      /preview/i.test(String(deployment.environment || "")) &&
      deployment.sha === sha &&
      Number.isSafeInteger(deployment.id)
    );
    const latestDeployments = newestFirst(candidates);
    if (!latestDeployments?.length) return null;
    // Only the newest Preview deployment for this exact candidate is authoritative.
    // A failed newer deployment must not fall back to an older successful URL.
    const deployment = latestDeployments[0];
    const statuses = await getJson(`repos/${repo}/deployments/${deployment.id}/statuses?per_page=20`);
    const latestStatuses = newestFirst(statuses);
    if (!latestStatuses?.length) return null;
    const latest = latestStatuses[0];
    return latest.state === "success" && safeHttps(latest.environment_url) ? latest.environment_url : null;
  } catch { /* absence, stale evidence or inaccessible deployment means no verified preview */ }
  return null;
}

// A successful HTTPS deployment is not founder-test-ready without independent access-control proof
// bound to both the exact candidate SHA and exact deployment URL.
export function verifiedFounderPreviewUrl(candidateSha, deploymentUrl, accessControlReceipt = null) {
  if (!candidateSha || !deploymentUrl || !accessControlReceipt) return null;
  if (
    accessControlReceipt.verified !== true ||
    accessControlReceipt.accessProtected !== true ||
    accessControlReceipt.commitSha !== candidateSha ||
    accessControlReceipt.deploymentUrl !== deploymentUrl
  ) return null;
  try {
    const url = new URL(deploymentUrl);
    return url.protocol === "https:" && !!url.hostname && !url.username && !url.password ? deploymentUrl : null;
  } catch { return null; }
}

export function getQASummary(comments, issueNumber) {
  const qaComments = comments.filter(c => {
    const body = c.body || "";
    return c.issue_url?.includes(`/issues/${issueNumber}`) &&
           (body.includes("QA") || body.includes("Quinn") || body.includes("ai-org:qa"));
  });
  if (!qaComments.length) return { status: "unknown", verified: false, summary: "No QA report found", details: [] };
  const latest = [...qaComments].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))[0];
  return {
    status: "reported",
    verified: false,
    summary: "A QA-related comment exists. Studio has not verified an independent receipt bound to the exact candidate revision.",
    reportedText: latest.body.slice(0, 200),
    details: qaComments.map(c => ({ at: c.created_at, by: c.user?.login, text: c.body.slice(0, 300) }))
  };
}

export function getReviewVerdict(comments, issueNumber) {
  const reviewComments = comments.filter(c => {
    const body = c.body || "";
    return c.issue_url?.includes(`/issues/${issueNumber}`) &&
           (body.includes("Verdict") || body.includes("Rex") || body.includes("ai-org:review"));
  });
  if (!reviewComments.length) return { verdict: "pending", verified: false, summary: "No review report found" };
  const latest = [...reviewComments].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))[0];
  return {
    verdict: "reported",
    verified: false,
    summary: "A review-related comment exists. Studio has not verified reviewer independence, exact commit binding or a canonical review receipt.",
    reportedText: latest.body.slice(0, 200),
    at: latest.created_at,
    by: latest.user?.login
  };
}

export async function feedbackInbox(p) {
  const { issues, comments } = await getRepoData(p);
  const inbox = [];

  for (const issue of issues.filter(item => item.state === "open" && !item.pull_request)) {
    const labels = issue.labels.map(l => l.name);
    const slug = slugOf(issue.title);
    const previewUrl = null;
    const qa = getQASummary(comments, issue.number);
    const review = getReviewVerdict(comments, issue.number);
    const founderFeedback = comments.find(c =>
      c.issue_url?.includes(`/issues/${issue.number}`) &&
      parseFounderCommand(c.body)
    );

    inbox.push({
      id: issue.number,
      title: issue.title.replace(/\s*\[[a-z0-9-]+\]\s*$/, ""),
      slug,
      state: founderFeedback ? FEEDBACK_STATES.FEEDBACK_GIVEN : FEEDBACK_STATES.DELIVERED,
      previewUrl,
      pullRequestUrl: null,
      qa,
      review,
      founderFeedback: founderFeedback ? { type: parseFounderCommand(founderFeedback.body).type, text: parseFounderCommand(founderFeedback.body).text, at: founderFeedback.created_at, by: founderFeedback.user?.login } : null,
      labels,
      updatedAt: issue.updated_at,
      url: issue.html_url,
    });
  }

  return { inbox, count: inbox.length };
}

export async function feedbackDeliveries(p) {
  const { issues, pulls, comments } = await getRepoData(p);
  const allDeliveries = [];

  for (const issue of issues.filter(item => !item.pull_request)) {
    const labels = issue.labels.map(l => l.name);
    const slug = slugOf(issue.title);
    const qa = getQASummary(comments, issue.number);
    const review = getReviewVerdict(comments, issue.number);
    const founderFeedback = comments.find(c =>
      c.issue_url?.includes(`/issues/${issue.number}`) &&
      parseFounderCommand(c.body)
    );

    allDeliveries.push({
      id: issue.number,
      title: issue.title.replace(/\s*\[[a-z0-9-]+\]\s*$/, ""),
      slug,
      type: "issue",
      state: issue.state === "closed" ? FEEDBACK_STATES.CLOSED_UNVERIFIED : founderFeedback ? FEEDBACK_STATES.FEEDBACK_GIVEN : FEEDBACK_STATES.DELIVERED,
      previewUrl: null,
      pullRequestUrl: null,
      qa,
      review,
      founderFeedback: founderFeedback ? { type: parseFounderCommand(founderFeedback.body).type, text: parseFounderCommand(founderFeedback.body).text, at: founderFeedback.created_at, by: founderFeedback.user?.login } : null,
      labels,
      updatedAt: issue.updated_at,
      url: issue.html_url,
    });
  }

  const testPRs = pulls.filter(pr => pr.labels.some(l => l.name === "ai:founder-test"));
  for (const pr of testPRs) {
    const labels = pr.labels.map(l => l.name);
    const slug = slugOf(pr.title);
    const qa = getQASummary(comments, pr.number);
    const review = getReviewVerdict(comments, pr.number);
    const deploymentUrl = await findPreviewUrl(p.repo, pr);
    // Studio has no trusted access-control receipt provider yet; never expose an unprotected URL.
    const accessControlReceipt = null;
    const previewUrl = verifiedFounderPreviewUrl(pr.head?.sha, deploymentUrl, accessControlReceipt);

    allDeliveries.push({
      id: pr.number,
      title: pr.title.replace(/\s*\[[a-z0-9-]+\]\s*$/, ""),
      slug,
      type: "pr",
      state: pr.merged_at ? FEEDBACK_STATES.MERGED : pr.state === "closed" ? FEEDBACK_STATES.CLOSED_UNVERIFIED : previewUrl ? FEEDBACK_STATES.READY_FOR_TEST : FEEDBACK_STATES.PREVIEW_PENDING,
      previewUrl,
      pullRequestUrl: pr.html_url,
      qa,
      review,
      founderFeedback: null,
      labels,
      updatedAt: pr.updated_at,
      url: pr.html_url,
    });
  }

  return { deliveries: allDeliveries.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)) };
}

export async function feedbackDeliveryDetail(p, number, canCorrect = async () => false) {
  const R = `repos/${p.repo}`;
  const [issue, comments] = await Promise.all([
    ghJson(`${R}/issues/${number}`),
    ghJson(`${R}/issues/${number}/comments?sort=created&direction=asc&per_page=100`),
  ]);

  if (!issue) return { error: "Not found" };
  const pr = issue.pull_request ? await ghJson(`${R}/pulls/${number}`).catch(() => null) : null;
  const deploymentUrl = pr ? await findPreviewUrl(p.repo, pr) : null;
  // Studio has no trusted access-control receipt provider yet; never expose an unprotected URL.
  const accessControlReceipt = null;
  const previewUrl = pr ? verifiedFounderPreviewUrl(pr.head?.sha, deploymentUrl, accessControlReceipt) : null;

  const labels = issue.labels.map(l => l.name);
  const slug = slugOf(issue.title);
  const qa = getQASummary(comments, number);
  const review = getReviewVerdict(comments, number);

  const feedbackActionsEnabled = eligibleCorrectionDelivery(issue, number) && await canCorrect();
  const feedbackComments = comments.filter(c => parseFounderCommand(c.body));
  const fixComments = comments.filter(c => c.body.includes("ai-org:fix") || c.body.includes("ai:fix"));

  return {
    id: issue.number,
    title: issue.title.replace(/\s*\[[a-z0-9-]+\]\s*$/, ""),
    slug,
    body: issue.body,
    state: pr?.merged_at ? FEEDBACK_STATES.MERGED : (pr?.state === "closed" || (!pr && issue.state === "closed")) ? FEEDBACK_STATES.CLOSED_UNVERIFIED :
           labels.includes("ai:founder-test") ? previewUrl ? FEEDBACK_STATES.READY_FOR_TEST : FEEDBACK_STATES.PREVIEW_PENDING :
           labels.includes("ai:blocked") ? FEEDBACK_STATES.BLOCKED :
           feedbackComments.length ? FEEDBACK_STATES.FEEDBACK_GIVEN : FEEDBACK_STATES.DELIVERED,
    labels,
    previewUrl,
    pullRequestUrl: pr?.html_url || (issue.pull_request ? issue.html_url : null),
    feedbackActionsEnabled,
    feedbackActionReason: "Corrections require an open delivery in an approved private repository and founder access.",
    qa,
    review,
    feedbackHistory: feedbackComments.map(c => ({
      type: parseFounderCommand(c.body).type,
      text: parseFounderCommand(c.body).text,
      at: c.created_at,
      by: c.user?.login,
      raw: c.body
    })),
    fixHistory: fixComments.map(c => ({ text: c.body.slice(0, 500), at: c.created_at, by: c.user?.login })),
    allComments: comments.map(c => ({ body: c.body, at: c.created_at, by: c.user?.login })),
    url: issue.html_url,
  };
}

export async function feedbackFixes(p) {
  const R = `repos/${p.repo}`;
  const issues = await ghJson(`${R}/issues?state=open&per_page=50&labels=ai:fix`);
  const fixes = [];

  for (const issue of issues) {
    const labels = issue.labels.map(l => l.name);
    const slug = slugOf(issue.title);
    const comments = await ghJson(`${R}/issues/${issue.number}/comments?sort=created&direction=desc&per_page=20`);

    // Find the original feedback that triggered this fix
    const feedbackComment = comments.find(c => c.body.includes("ai-org:feedback"));
    // Find Maya's task breakdown
    const taskComment = comments.find(c => c.body.includes("ai-org:task"));
    // Find Dev's progress
    const devComments = comments.filter(c => c.body.includes("Dev:") || c.body.includes("ai-org:dev"));
    // Find Quinn's test results
    const qaComments = comments.filter(c => c.body.includes("Quinn:") || c.body.includes("ai-org:qa"));
    // Find Rex's review
    const reviewComments = comments.filter(c => c.body.includes("Rex:") || c.body.includes("ai-org:review"));

    let state = FEEDBACK_STATES.FIX_IN_PROGRESS;
    if (labels.includes("ai:qa")) state = FEEDBACK_STATES.QA_IN_PROGRESS;
    else if (labels.includes("ai:review")) state = FEEDBACK_STATES.REVIEW_IN_PROGRESS;
    else if (labels.includes("ai:founder-test")) state = FEEDBACK_STATES.PREVIEW_PENDING;
    else if (labels.includes("ai:blocked")) state = FEEDBACK_STATES.BLOCKED;

    fixes.push({
      id: issue.number,
      title: issue.title.replace(/\s*\[[a-z0-9-]+\]\s*$/, ""),
      slug,
      state,
      labels,
      feedback: feedbackComment ? { text: feedbackComment.body.slice(0, 300), at: feedbackComment.created_at } : null,
      task: taskComment ? { text: taskComment.body.slice(0, 500), at: taskComment.created_at } : null,
      devProgress: devComments.slice(0, 3).map(c => ({ text: c.body.slice(0, 300), at: c.created_at })),
      qaResults: qaComments.slice(0, 3).map(c => ({ text: c.body.slice(0, 300), at: c.created_at })),
      review: reviewComments[0] ? { text: reviewComments[0].body.slice(0, 300), at: reviewComments[0].created_at } : null,
      updatedAt: issue.updated_at,
      url: issue.html_url,
    });
  }

  return { fixes: fixes.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)) };
}

export async function feedbackFixDetail(p, number) {
  const R = `repos/${p.repo}`;
  const [issue, comments] = await Promise.all([
    ghJson(`${R}/issues/${number}`),
    ghJson(`${R}/issues/${number}/comments?sort=created&direction=asc&per_page=100`),
  ]);

  if (!issue) return { error: "Not found" };

  const labels = issue.labels.map(l => l.name);
  const slug = slugOf(issue.title);

  const feedbackComment = comments.find(c => c.body.includes("ai-org:feedback"));
  const taskComment = comments.find(c => c.body.includes("ai-org:task"));
  const devComments = comments.filter(c => c.body.includes("Dev:") || c.body.includes("ai-org:dev"));
  const qaComments = comments.filter(c => c.body.includes("Quinn:") || c.body.includes("ai-org:qa"));
  const reviewComments = comments.filter(c => c.body.includes("Rex:") || c.body.includes("ai-org:review"));

  let state = FEEDBACK_STATES.FIX_IN_PROGRESS;
  if (labels.includes("ai:qa")) state = FEEDBACK_STATES.QA_IN_PROGRESS;
  else if (labels.includes("ai:review")) state = FEEDBACK_STATES.REVIEW_IN_PROGRESS;
  else if (labels.includes("ai:founder-test")) state = FEEDBACK_STATES.PREVIEW_PENDING;
  else if (labels.includes("ai:blocked")) state = FEEDBACK_STATES.BLOCKED;

  return {
    id: issue.number,
    title: issue.title.replace(/\s*\[[a-z0-9-]+\]\s*$/, ""),
    slug,
    body: issue.body,
    state,
    labels,
    feedback: feedbackComment ? { raw: feedbackComment.body, at: feedbackComment.created_at } : null,
    task: taskComment ? { raw: taskComment.body, at: taskComment.created_at } : null,
    devProgress: devComments.map(c => ({ raw: c.body, at: c.created_at })),
    qaResults: qaComments.map(c => ({ raw: c.body, at: c.created_at })),
    review: reviewComments.map(c => ({ raw: c.body, at: c.created_at })),
    allComments: comments.map(c => ({ body: c.body, at: c.created_at, by: c.user?.login })),
    url: issue.html_url,
  };
}

export async function feedbackConflicts(p) {
  // Detect contradictory feedback across sessions
  // This is a placeholder - real implementation would analyze feedback history
  const R = `repos/${p.repo}`;
  const issues = await ghJson(`${R}/issues?state=all&per_page=100&labels=ai:fix`);

  const conflicts = [];
  for (const issue of issues) {
    const comments = await ghJson(`${R}/issues/${issue.number}/comments?per_page=50`);
    const feedbacks = comments
      .filter(c => parseFounderCommand(c.body))
      .map(c => ({ type: parseFounderCommand(c.body).type, text: parseFounderCommand(c.body).text, at: c.created_at }));

    // Simple conflict detection: multiple /changes with contradictory keywords
    const changes = feedbacks.filter(f => f.type === "changes");
    if (changes.length > 1) {
      const texts = changes.map(c => c.text.toLowerCase());
      const hasContradiction = texts.some((t, i) =>
        texts.slice(i+1).some(other =>
          (t.includes("red") && other.includes("blue")) ||
          (t.includes("show") && other.includes("hide")) ||
          (t.includes("add") && other.includes("remove")) ||
          (t.includes("enable") && other.includes("disable"))
        )
      );
      if (hasContradiction) {
        conflicts.push({
          fixId: issue.number,
          title: issue.title,
          slug: slugOf(issue.title),
          feedbacks: changes,
          detectedAt: new Date().toISOString(),
          verified: false,
          method: "keyword heuristic; requires founder/PM confirmation",
        });
      }
    }
  }

  return { conflicts };
}

export async function feedbackUsage() {
  return {
    note: "Per-agent feedback-workflow usage is not separately verified or attributed. No zero-cost or zero-token values are fabricated; use the Agent and model consumption panel for available aggregate records.",
    agents: []
  };
}

function eligibleCorrectionDelivery(issue, deliveryId) {
  return issue?.number === deliveryId && issue.state === "open" &&
    Array.isArray(issue.labels) && issue.labels.some(label => label?.name === (issue.pull_request ? "ai:founder-test" : "ai:delivery")) &&
    typeof issue.title === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slugOf(issue.title) || "");
}

export async function submitFeedbackCorrection({
  product, deliveryId, message, canDispatch, getDelivery, github
} = {}) {
  const respond = (status, data) => ({ status, data: { ...data, executionVerified: false } });
  const text = typeof message === "string" ? message.trim().replace(/\r\n?/g, "\n") : "";
  if (!Number.isSafeInteger(deliveryId) || deliveryId < 1 || !text || text.length > 10000) {
    return respond(400, { error: "Provide a delivery number and 1–10,000 characters of correction notes." });
  }
  if (await canDispatch?.() !== true) {
    return respond(423, { error: "Corrections require an approved private product repository." });
  }
  const delivery = await getDelivery(deliveryId);
  if (!eligibleCorrectionDelivery(delivery, deliveryId)) {
    return respond(409, { error: "The requested delivery is unavailable for correction." });
  }

  const repository = product.repo;
  const requestId = "feedback-" + createHash("sha256")
    .update(JSON.stringify([repository.toLowerCase(), deliveryId, text])).digest("hex");
  const slug = slugOf(delivery.title);
  const title = `Correction for #${deliveryId} [${slug}]`;
  const quotedFeedback = text.split("\n").map(line => "> " + line).join("\n");
  const task = await github.ensureTask({
    repository,
    requestId,
    title: title.length <= 200 ? title : `Correction for #${deliveryId}`,
    body: [
      `<!-- studio-request:${requestId} -->`,
      `Feature slug: ${slug}`,
      `<!-- ai-org:feedback-of #${deliveryId} -->`,
      "",
      "## Founder correction",
      quotedFeedback,
    ].join("\n"),
    labels: ["ai:fix", "engine:free"],
  });

  return respond(201, {
    ok: true,
    message: "Correction task recorded. Worker execution is awaiting evidence.",
    task: { taskNumber: task.number, taskUrl: task.url },
  });
}
