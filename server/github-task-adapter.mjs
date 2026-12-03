import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { claimDispatch, dispatchFingerprint } from "./dispatch-fence.mjs";

const exec = promisify(execFile);

async function runGh(args) {
  const { stdout } = await exec("gh", args, {
    timeout: 30000,
    maxBuffer: 8 * 1024 * 1024,
    env: { ...process.env, GH_PAGER: "cat", GH_PROMPT_DISABLED: "1" }
  });
  return JSON.parse(stdout);
}

const validRequestId = (value) =>
  typeof value === "string" && /^[a-zA-Z0-9_-]{8,100}$/.test(value);
const validRepository = (value) =>
  typeof value === "string" && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value);

// Mirror the canonical AI Org verified discovery receipt format. An untrusted
// marker, stale branch, or ready report without the identical bot candidate
// must never enable a founder command.
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const shaPattern = /^[0-9a-f]{40}$/;
const candidateMarker = /(?:^|\n)<!-- ai-org:contract-candidate ([a-z0-9]+(?:-[a-z0-9]+)*) -->\s*$/;
const readyMarker = /(?:^|\n)Verified remote contract commit: \x60([0-9a-f]{40})\x60 \(candidate comment ([1-9][0-9]*)\)\.\n\n<!-- ai-org:contract-ready ([a-z0-9]+(?:-[a-z0-9]+)*) -->\s*$/;
const positiveId = n => Number.isSafeInteger(n) && n > 0;
const workflowBot = c => c?.user?.login === "github-actions[bot]" && c.user.type === "Bot";
const chronological = (a,b) => String(a.created_at || "").localeCompare(String(b.created_at || "")) || a.id-b.id;
const founderAssociation = c => ["OWNER","MEMBER","COLLABORATOR"].includes(c.author_association);
const founderCommand = body => String(body || "").split(/\r?\n/).map(l => l.trim()).find(Boolean)?.match(/^\/(approve|changes|stop)\b/i)?.[1]?.toLowerCase() || "";

function exactAssignmentSlug(issue, requestId) {
  const body = String(issue.body || "");
  const lines = body.split(/\r?\n/);
  if (lines[0] !== "<!-- studio-request:" + requestId + " -->") return "";
  const expected = "studio-" + createHash("sha256").update(requestId).digest("hex");
  const fields = [...body.matchAll(/^Feature slug:[ \t]*([^\r\n]*)\r?$/gm)].map(m=>m[1].trim());
  const legacy = body.match(/^Stage: discovery — backlog item \x60([a-z0-9]+(?:-[a-z0-9]+)*)\x60(?: \([^\r\n]*\))?\r?$/m)?.[1];
  const titleSlug = String(issue.title || "").match(/^Discovery:.* \[([a-z0-9]+(?:-[a-z0-9]+)*)\]$/)?.[1];
  return fields.length === 1 && fields[0] === expected && (!legacy || legacy === expected) &&
    (!titleSlug || titleSlug === expected) ? expected : "";
}

function verifiedReceipt(comment, comments, slug) {
  if (!slugPattern.test(slug) || !workflowBot(comment) || !positiveId(comment.id)) return null;
  const match = typeof comment.body === "string" && comment.body.match(readyMarker);
  if (!match || match[3] !== slug || Number(match[2]) >= comment.id) return null;
  const candidate = comments.find(c => String(c.id) === match[2]);
  const marker = typeof candidate?.body === "string" && candidate.body.match(candidateMarker);
  if (!workflowBot(candidate) || !marker || marker[1] !== slug || chronological(candidate, comment) >= 0) return null;
  const report = candidate.body.slice(0,marker.index).trim();
  if (!report) return null;
  const expected = report + "\n\nVerified remote contract commit: " + "\x60" + match[1] + "\x60" +
    " (candidate comment " + match[2] + ").\n\n<!-- ai-org:contract-ready " + slug + " -->";
  if (comment.body.trimEnd() !== expected) return null;
  return {head:match[1],slug,commentId:comment.id};
}

function currentContract(comments, slug, allowedLogins) {
  let receipt = null, pendingDecision = false;
  const seenHeads = new Set();
  for (const c of [...comments].sort(chronological)) {
    const verified = verifiedReceipt(c, comments, slug);
    if (verified && !seenHeads.has(verified.head)) {
      seenHeads.add(verified.head);
      receipt = verified;
      pendingDecision = false;
      continue;
    }
    // Commands after this receipt must be resolved by the controller before
    // another decision. A delivered comment is not proof of acceptance.
    if (receipt && allowedLogins.has(String(c.user?.login || "").toLowerCase()) &&
        founderAssociation(c) && founderCommand(c.body)) pendingDecision = true;
  }
  return {receipt,pendingDecision};
}

export function createGithubTaskAdapter({ run = runGh, allowedRepositories = [], allowedFounderLogins = [], claimDir } = {}) {
  function assertRepository(repository) {
    const allowlisted = Array.isArray(allowedRepositories) &&
      allowedRepositories.some((item) => typeof item === "string" && item.toLowerCase() === String(repository || "").toLowerCase());
    if (!validRepository(repository) || !allowlisted) {
      throw new Error("Repository is not allowlisted for Studio dispatch");
    }
  }

  async function getRepository({ repository } = {}) {
    assertRepository(repository);
    const info = await run(["api", `repos/${repository}`]);
    if (
      !info ||
      typeof info.private !== "boolean" ||
      typeof info.full_name !== "string" ||
      info.full_name.toLowerCase() !== repository.toLowerCase()
    ) {
      throw new Error("GitHub did not confirm product repository identity and visibility");
    }
    return { fullName: info.full_name, private: info.private };
  }

  const allowedLogins = new Set(
    (Array.isArray(allowedFounderLogins) ? allowedFounderLogins : [])
      .filter(value => typeof value === "string" && value.trim())
      .map(value => value.trim().toLowerCase())
  );

  const validIssueNumber = value => Number.isSafeInteger(value) && value > 0;
  const expectedIssueUrl = (repository, number) =>
    `https://github.com/${repository}/issues/${number}`;

  async function currentActor() {
    const actor = await run(["api", "user"]);
    if (actor?.type !== "User" || typeof actor.login !== "string" || !/^[A-Za-z0-9-]{1,39}$/.test(actor.login) || !positiveId(actor.id)) {
      throw new Error("GitHub write identity could not be verified");
    }
    return { login: actor.login, id: actor.id };
  }

  async function getIssueConversation({ repository, issueNumber, requestId } = {}) {
    assertRepository(repository);
    if (!validIssueNumber(issueNumber) || !validRequestId(requestId)) throw new Error("Invalid GitHub issue or request ID");

    const [issue, pages] = await Promise.all([
      run(["api", "repos/" + repository + "/issues/" + issueNumber]),
      run(["api", "--paginate", "--slurp", "repos/" + repository + "/issues/" + issueNumber + "/comments?per_page=100"])
    ]);
    if (!issue || issue.pull_request || issue.number !== issueNumber ||
        !["open", "closed"].includes(issue.state) ||
        typeof issue.html_url !== "string" ||
        issue.html_url.toLowerCase() !== expectedIssueUrl(repository, issueNumber).toLowerCase() ||
        !Array.isArray(pages) || !pages.every(Array.isArray)) {
      throw new Error("GitHub did not confirm the exact founder conversation");
    }
    const slug = exactAssignmentSlug(issue, requestId);
    if (!slug) throw new Error("GitHub did not confirm the exact Studio discovery assignment");
    const comments = pages.flat();
    if (!Number.isSafeInteger(issue.comments) || issue.comments !== comments.length ||
        comments.some(c => !positiveId(c?.id) || typeof c.body !== "string" || typeof c.created_at !== "string" ||
          !Number.isFinite(Date.parse(c.created_at)) ||
          String(c.html_url || "").toLowerCase() !== (expectedIssueUrl(repository, issueNumber) + "#issuecomment-" + c.id).toLowerCase()) ||
        new Set(comments.map(c=>c.id)).size !== comments.length) {
      throw new Error("GitHub conversation inventory is incomplete or changed; refresh before taking action");
    }

    const labels = Array.isArray(issue.labels)
      ? issue.labels.map(label => typeof label === "string" ? label : label?.name || "").filter(Boolean)
      : [];
    const stages = labels.filter(label => /^ai:[a-z-]+$/.test(label) && label !== "ai:blocked");
    const stage = stages.length === 1 ? stages[0] : "";
    const {receipt,pendingDecision} = currentContract(comments,slug,allowedLogins);
    let currentHeadVerified = false;
    if (receipt && shaPattern.test(receipt.head) && stage === "ai:founder-decision") {
      try {
        const ref = await run(["api", "repos/" + repository + "/git/ref/heads/ai/contract-" + slug]);
        currentHeadVerified = ref?.ref === "refs/heads/ai/contract-" + slug &&
          ref.object?.type === "commit" && ref.object.sha === receipt.head;
      } catch { /* missing branch or permission: remain read-only */ }
    }
    const engineLabels = labels.filter(label => label.startsWith("engine:"));
    const exactFreeEngine = engineLabels.length === 1 && engineLabels[0] === "engine:free";
    const approvalReady = issue.state === "open" && stage === "ai:founder-decision" &&
      exactFreeEngine && !labels.includes("ai:blocked") && currentHeadVerified && !pendingDecision;
    let actor = null;
    try { actor = await currentActor(); } catch { /* read-only conversation remains available */ }
    const actorAllowed = Boolean(actor && allowedLogins.has(actor.login.toLowerCase()));
    let permission = null;
    if (approvalReady && actorAllowed) {
      try { permission = await run(["api", "repos/" + repository + "/collaborators/" + actor.login + "/permission"]); }
      catch { /* do not enable a write action without permission evidence */ }
    }
    const founderPermission = Boolean(actor && permission?.user?.id === actor.id &&
      permission.user.login?.toLowerCase() === actor.login.toLowerCase() &&
      ["admin", "write", "maintain"].includes(String(permission?.permission || "").toLowerCase()));
    const canReply = approvalReady && actorAllowed && founderPermission;
    const replyDisabledReason = labels.includes("ai:blocked")
      ? "AI Org has blocked this issue. A founder decision is not available."
      : !exactFreeEngine
      ? "A unique free-only engine label is not verified; founder commands are disabled."
      : pendingDecision
      ? "A founder decision is already posted; wait for AI Org to reconcile it."
      : !approvalReady
      ? "Maya has not prepared a verified current founder decision yet."
      : !actorAllowed
      ? "The Studio GitHub write identity is not an approved founder."
      : !founderPermission
      ? "The Studio GitHub identity lacks verified founder-capable repository permission."
      : "";

    return {
      issue: {
        number: issue.number,
        title: String(issue.title || ""),
        state: issue.state,
        url: issue.html_url
      },
      labels,
      stage,
      approvalReady,
      canReply,
      decisionVersion: approvalReady ? receipt.head + ":" + receipt.commentId : "",
      replyDisabledReason,
      actorLogin: actor?.login || "",
      actorId: actor?.id ?? null,
      comments: [...comments].sort(chronological).map(comment => ({
        id: comment.id,
        author: String(comment.user?.login || "unknown"),
        authorType: String(comment.user?.type || ""),
        body: comment.body.slice(0, 20000),
        createdAt: comment.created_at,
        url: comment.html_url
      }))
    };
  }

  async function addIssueComment({ repository, issueNumber, requestId, body, decisionVersion } = {}) {
    assertRepository(repository);
    if (!validIssueNumber(issueNumber) || !validRequestId(requestId)) throw new Error("Invalid GitHub issue or request ID");
    if (typeof body !== "string" || body.length > 5000 ||
        !(body === "/approve" || /^\/changes[ \t]+\S/.test(body))) {
      throw new Error("Only a bounded /changes message or the explicit /approve action is allowed");
    }
    if (typeof decisionVersion !== "string" || !/^[a-f0-9]{40}:[1-9][0-9]*$/.test(decisionVersion)) {
      throw new Error("Verified founder decision version is required; refresh the conversation");
    }
    const conversation = await getIssueConversation({ repository, issueNumber, requestId });
    if (!conversation.canReply) {
      throw new Error(conversation.replyDisabledReason || "Founder decision is unavailable");
    }
    if (conversation.decisionVersion !== decisionVersion) {
      throw new Error("The feature contract changed; refresh and review the current founder decision");
    }

    // Never duplicate a POST after a timeout, restart, concurrent click, or
    // another Studio controller. Hold the cycle until a new verified receipt.
    const decisionKey = "decision:" + issueNumber + ":" + decisionVersion;
    const fingerprint = dispatchFingerprint("Founder decision", body, []);
    if (!claimDispatch(claimDir, repository, decisionKey, fingerprint)) {
      throw new Error("Founder decision already attempted; reconcile the GitHub conversation before retrying");
    }
    let comment;
    try {
      comment = await run(["api", "--method", "POST", "repos/" + repository + "/issues/" + issueNumber + "/comments",
        "-f", "body=" + body]);
    } catch {
      throw new Error("Founder decision outcome uncertain; refresh the GitHub conversation before taking further action");
    }
    if (!positiveId(comment?.id) ||
        String(comment.html_url || "").toLowerCase() !== (expectedIssueUrl(repository, issueNumber) + "#issuecomment-" + comment.id).toLowerCase() ||
        comment.user?.type !== "User" || comment.user?.id !== conversation.actorId ||
        comment.user?.login?.toLowerCase() !== conversation.actorLogin.toLowerCase() ||
        comment.body !== body || !founderAssociation(comment) ||
        !Number.isFinite(Date.parse(comment.created_at || ""))) {
      throw new Error("GitHub did not confirm the founder comment in the exact issue; reconcile before retrying");
    }
    return {
      id: comment.id, author: comment.user.login, body: comment.body,
      createdAt: comment.created_at, url: comment.html_url
    };
  }

  const inflight = new Map();

  async function findTaskRaw({ repository, requestId } = {}) {
    assertRepository(repository);
    if (!validRequestId(requestId)) throw new Error("Invalid request ID");

    const pages = await run([
      "api", "--paginate", "--slurp",
      `repos/${repository}/issues?state=all&per_page=100`
    ]);
    if (!Array.isArray(pages) || !pages.every(Array.isArray)) {
      throw new Error("Invalid GitHub response");
    }

    const marker = `<!-- studio-request:${requestId} -->`;
    const matches = pages.flat().filter((issue) =>
      !issue.pull_request &&
      typeof issue.body === "string" &&
      issue.body.split(/\r?\n/)[0] === marker
    );

    if (matches.length > 1) throw new Error("Duplicate GitHub tasks detected");
    if (!matches.length) return null;

    const issue = matches[0];
    if (!Number.isInteger(issue.number) || issue.number <= 0 || typeof issue.html_url !== "string") {
      throw new Error("Invalid GitHub issue response");
    }
    return issue;
  }

  function confirmedTask(issue, repository) {
    if (!Number.isInteger(issue?.number) || issue.number <= 0 || typeof issue.html_url !== "string" ||
        issue.html_url.toLowerCase() !== `https://github.com/${repository.toLowerCase()}/issues/${issue.number}`) {
      throw new Error("GitHub did not confirm issue creation in the exact repository");
    }
    return { number: issue.number, state: issue.state, url: issue.html_url };
  }

  async function findTask(input) {
    const issue = await findTaskRaw(input);
    return issue ? confirmedTask(issue, input.repository) : null;
  }

  async function ensureTask({ repository, requestId, title, body, labels = [] } = {}) {
    assertRepository(repository);
    if (!validRequestId(requestId)) throw new Error("Invalid request ID");
    if (typeof title !== "string" || !title.trim() || title.length > 200 ||
        typeof body !== "string" || !body.trim() || body.length > 30000 ||
        !Array.isArray(labels) || !labels.length ||
        !labels.every((label) => /^ai:[a-z-]+$/.test(label) || label === "engine:free") ||
        new Set(labels).size !== labels.length || labels.filter(label => /^ai:[a-z-]+$/.test(label)).length !== 1) {
      throw new Error("Invalid GitHub task payload");
    }

    if (body.split(/\r?\n/)[0] !== `<!-- studio-request:${requestId} -->`) {
      throw new Error("Task body must start with its exact request marker");
    }
    const key = repository.toLowerCase() + "/" + requestId;
    const fingerprint = dispatchFingerprint(title, body, labels);
    const current = inflight.get(key);
    if (current) {
      if (current.fingerprint !== fingerprint) throw new Error("Conflicting request ID reuse");
      return current.promise;
    }
    const confirmExisting = issue => {
      if (issue.title !== title.trim() || issue.body !== body) {
        throw new Error("Conflicting request ID reuse");
      }
      if (issue.state !== "closed" && !Array.isArray(issue.labels)) throw new Error("GitHub task stage labels are unverified");
      if (issue.state !== "closed" && !issue.labels.some(label => /^ai:[a-z-]+$/.test(typeof label === "string" ? label : label?.name || ""))) {
        throw new Error("GitHub task exists but has no confirmed AI Org stage label; reconcile before retrying");
      }
      if (issue.state !== "closed" && labels.includes("engine:free")) {
        const engines = issue.labels.map(label => typeof label === "string" ? label : label?.name || "").filter(label => label.startsWith("engine:"));
        if (engines.length !== 1 || engines[0] !== "engine:free") throw new Error("GitHub task has no unique confirmed free engine label; reconcile before retrying");
      }
      // Persist the fence even when recovering a pre-existing task.
      claimDispatch(claimDir, repository, requestId, fingerprint);
      return confirmedTask(issue, repository);
    };
    const submit = async () => {
      if (typeof claimDir !== "string" || !claimDir) throw new Error("Durable dispatch fence unavailable");
      const existing = await findTaskRaw({ repository, requestId });
      if (existing) return confirmExisting(existing);
      // Persist before the side effect. Two controllers sharing this store cannot
      // independently win the same key; restart never clears an attempted POST.
      if (!claimDispatch(claimDir, repository, requestId, fingerprint)) {
        const recovered = await findTaskRaw({ repository, requestId });
        if (recovered) return confirmExisting(recovered);
        throw new Error("GitHub issue creation outcome uncertain; reconcile before retrying");
      }
      const args = [
        "api", "--method", "POST", `repos/${repository}/issues`,
        "-f", `title=${title.trim()}`,
        "-f", `body=${body}`
      ];
      for (const label of labels) args.push("-f", `labels[]=${label}`);
      try {
        const issue = await run(args);
        const names = Array.isArray(issue?.labels) ? issue.labels.map(label => typeof label === "string" ? label : label?.name) : [];
        if (!labels.every(label => names.includes(label))) throw new Error("GitHub did not confirm requested AI Org stage labels");
        if (labels.includes("engine:free") && (names.filter(label => String(label).startsWith("engine:")).length !== 1 || !names.includes("engine:free"))) throw new Error("GitHub did not confirm one free engine label");
        return confirmedTask(issue, repository);
      } catch {
        // POST can create an issue even when the response is lost. Reconcile using
        // the canonical request marker, never issue a second POST here.
        const recovered = await findTaskRaw({ repository, requestId });
        if (recovered) return confirmExisting(recovered);
        throw new Error("GitHub issue creation outcome uncertain; reconcile before retrying");
      }
    };
    const promise = submit();
    inflight.set(key, { fingerprint, promise });
    try { return await promise; }
    finally { if (inflight.get(key)?.promise === promise) inflight.delete(key); }
  }

  return { getRepository, findTask, ensureTask, getIssueConversation, addIssueComment };
}

