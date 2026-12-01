// Feedback & Correction Workflow — Studio ↔ AI Org integration
// Pure logic + GitHub API calls for the founder review inbox and correction tracking

import { ghJson, gh } from "./utils.mjs";

export const FEEDBACK_STATES = {
  DELIVERED: "delivered",           // ai:delivery label present
  FEEDBACK_GIVEN: "feedback_given", // founder posted /changes or /discuss
  FIX_IN_PROGRESS: "fix_in_progress", // ai:fix issue exists, Dev working
  QA_IN_PROGRESS: "qa_in_progress",   // ai:qa label, Quinn testing
  REVIEW_IN_PROGRESS: "review_in_progress", // ai:review label, Rex reviewing
  READY_FOR_TEST: "ready_for_test",   // ai:founder-test PR open, preview available
  ACCEPTED: "accepted",               // founder posted /approve
  SHIPPED: "shipped",                 // merged to main
  BLOCKED: "blocked",                 // ai:blocked label
  PREVIEW_PENDING: "preview_pending", // founder-test PR exists but no verified preview deployment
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
    const deployments = await getJson(`repos/${repo}/deployments?sha=${encodeURIComponent(sha)}&per_page=10`);
    for (const deployment of Array.isArray(deployments) ? deployments.slice(0, 10) : []) {
      if (!/preview/i.test(String(deployment.environment || "")) || !Number.isSafeInteger(deployment.id)) continue;
      const statuses = await getJson(`repos/${repo}/deployments/${deployment.id}/statuses?per_page=10`);
      const success = (Array.isArray(statuses) ? statuses : []).find(status =>
        status.state === "success" && safeHttps(status.environment_url)
      );
      if (success) return success.environment_url;
    }
  } catch { /* absence or inaccessible deployment evidence means no verified preview */ }
  return null;
}

export function getQASummary(comments, issueNumber) {
  const qaComments = comments.filter(c => {
    const body = c.body || "";
    return c.issue_url?.includes(`/issues/${issueNumber}`) &&
           (body.includes("QA") || body.includes("Quinn") || body.includes("ai-org:qa"));
  });
  if (!qaComments.length) return { status: "unknown", verified: false, summary: "No QA report found", details: [] };
  const latest = qaComments[0];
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
  const latest = reviewComments[0];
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

  for (const issue of issues.filter(item => item.state === "open")) {
    const labels = issue.labels.map(l => l.name);
    const slug = slugOf(issue.title);
    const isPR = !!issue.pull_request;
    const previewUrl = isPR ? await findPreviewUrl(p.repo, issue) : null;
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
      pullRequestUrl: isPR ? issue.html_url : null,
      qa,
      review,
      founderFeedback: founderFeedback ? { type: parseFounderCommand(founderFeedback.body).type, text: parseFounderCommand(founderFeedback.body).text, at: founderFeedback.created_at } : null,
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

  for (const issue of issues) {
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
      state: issue.state === "closed" ? FEEDBACK_STATES.SHIPPED : founderFeedback ? FEEDBACK_STATES.FEEDBACK_GIVEN : FEEDBACK_STATES.DELIVERED,
      previewUrl: null,
      pullRequestUrl: null,
      qa,
      review,
      founderFeedback: founderFeedback ? { type: parseFounderCommand(founderFeedback.body).type, text: parseFounderCommand(founderFeedback.body).text, at: founderFeedback.created_at } : null,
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
    const previewUrl = await findPreviewUrl(p.repo, pr);

    allDeliveries.push({
      id: pr.number,
      title: pr.title.replace(/\s*\[[a-z0-9-]+\]\s*$/, ""),
      slug,
      type: "pr",
      state: pr.merged_at ? FEEDBACK_STATES.SHIPPED : previewUrl ? FEEDBACK_STATES.READY_FOR_TEST : FEEDBACK_STATES.PREVIEW_PENDING,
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

export async function feedbackDeliveryDetail(p, number) {
  const R = `repos/${p.repo}`;
  const [issue, comments] = await Promise.all([
    ghJson(`${R}/issues/${number}`),
    ghJson(`${R}/issues/${number}/comments?sort=created&direction=asc&per_page=100`),
  ]);

  if (!issue) return { error: "Not found" };
  const pr = issue.pull_request ? await ghJson(`${R}/pulls/${number}`).catch(() => null) : null;
  const previewUrl = pr ? await findPreviewUrl(p.repo, pr) : null;

  const labels = issue.labels.map(l => l.name);
  const slug = slugOf(issue.title);
  const qa = getQASummary(comments, number);
  const review = getReviewVerdict(comments, number);

  const feedbackComments = comments.filter(c => parseFounderCommand(c.body));
  const fixComments = comments.filter(c => c.body.includes("ai-org:fix") || c.body.includes("ai:fix"));

  return {
    id: issue.number,
    title: issue.title.replace(/\s*\[[a-z0-9-]+\]\s*$/, ""),
    slug,
    body: issue.body,
    state: pr?.merged_at || (!pr && issue.state === "closed") ? FEEDBACK_STATES.SHIPPED :
           labels.includes("ai:founder-test") ? previewUrl ? FEEDBACK_STATES.READY_FOR_TEST : FEEDBACK_STATES.PREVIEW_PENDING :
           labels.includes("ai:blocked") ? FEEDBACK_STATES.BLOCKED :
           feedbackComments.length ? FEEDBACK_STATES.FEEDBACK_GIVEN : FEEDBACK_STATES.DELIVERED,
    labels,
    previewUrl,
    pullRequestUrl: pr?.html_url || (issue.pull_request ? issue.html_url : null),
    feedbackActionsEnabled: false,
    feedbackActionReason: "Feedback submission is paused until Studio can create and observe a canonical AI Org correction task. No worker dispatch is verified.",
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

export async function feedbackSubmit(p, { deliveryId, type, text, attachments = [] }) {
  const R = `repos/${p.repo}`;

  // Validate command type
  if (!["approve", "changes", "discuss"].includes(type)) {
    return { error: "Invalid feedback type. Use approve, changes, or discuss." };
  }

  // Post comment as founder (using gh CLI which uses founder's auth)
  const command = `/${type} ${text || ""}`.trim();
  try {
    await gh(["issue", "comment", String(deliveryId), "--body", command, "--repo", p.repo]);
  } catch (e) {
    return { error: `Failed to post feedback: ${e.message}` };
  }

  // If changes/discuss, also trigger Maya to create ai:fix issue
  if (["changes", "discuss"].includes(type)) {
    // Get delivery details to extract slug
    const delivery = await feedbackDeliveryDetail(p, deliveryId);
    if (delivery.slug) {
      // Create ai:fix issue via Maya (this would be done by the AI Org loop)
      // For now, we return info for the founder to know what happens next
      return {
        ok: true,
        message: "Feedback comment posted. Studio did not create or dispatch a correction task; wait for a canonical AI Org worker receipt before treating work as started.",
        nextStep: "Correction task creation and worker activation are not verified by this Studio action.",
        slug: delivery.slug
      };
    }
  }

  if (type === "approve") {
    return { ok: true, message: "Founder approval comment posted. This does not merge or release the feature; designated-parent integration, independent checks and release authorization remain separate gates.",
      nextStep: "Verify the exact candidate, parent-branch merge and authorized release evidence independently." };
  }

  return { ok: true };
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
    else if (labels.includes("ai:founder-test")) state = FEEDBACK_STATES.READY_FOR_TEST;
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
  else if (labels.includes("ai:founder-test")) state = FEEDBACK_STATES.READY_FOR_TEST;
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