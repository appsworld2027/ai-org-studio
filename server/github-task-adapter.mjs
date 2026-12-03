import { execFile } from "node:child_process";
import { promisify } from "node:util";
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
    if (!actor || typeof actor.login !== "string" || !actor.login.trim()) {
      throw new Error("GitHub write identity could not be verified");
    }
    return { login: actor.login, id: Number.isSafeInteger(actor.id) ? actor.id : null };
  }

  async function getIssueConversation({ repository, issueNumber } = {}) {
    assertRepository(repository);
    if (!validIssueNumber(issueNumber)) throw new Error("Invalid GitHub issue number");

    const [issue, comments] = await Promise.all([
      run(["api", `repos/${repository}/issues/${issueNumber}`]),
      run(["api", `repos/${repository}/issues/${issueNumber}/comments?per_page=100`])
    ]);
    if (
      !issue ||
      issue.number !== issueNumber ||
      typeof issue.html_url !== "string" ||
      issue.html_url.toLowerCase() !== expectedIssueUrl(repository, issueNumber).toLowerCase() ||
      !Array.isArray(comments)
    ) {
      throw new Error("GitHub did not confirm the exact founder conversation");
    }

    const labels = Array.isArray(issue.labels)
      ? issue.labels.map(label => typeof label === "string" ? label : label?.name || "").filter(Boolean)
      : [];
    const stage = labels.find(label => /^ai:[a-z-]+$/.test(label)) || "";
    const contractReady = comments.some(comment =>
      typeof comment?.body === "string" &&
      /<!--\s*ai-org:contract-ready\s+[a-z0-9._-]+\s*-->/i.test(comment.body)
    );
    const approvalReady = issue.state === "open" && stage === "ai:founder-decision" && contractReady;
    let actor = null;
    try { actor = await currentActor(); } catch { /* read-only conversation remains available */ }
    const actorAllowed = Boolean(actor && allowedLogins.has(actor.login.toLowerCase()));
    let permission = null;
    if (approvalReady && actorAllowed) {
      try { permission = await run(["api", `repos/${repository}/collaborators/${actor.login}/permission`]); }
      catch { /* do not enable a write action without permission evidence */ }
    }
    const founderPermission = ["admin", "write", "maintain"].includes(String(permission?.permission || "").toLowerCase());
    const canReply = approvalReady && actorAllowed && founderPermission;
    const replyDisabledReason = !approvalReady
      ? "Maya has not prepared a founder decision yet."
      : !actorAllowed
        ? "The Studio GitHub write identity is not an approved founder."
        : !founderPermission
          ? "The Studio GitHub identity lacks founder-capable repository permission; AI Org would not accept its command."
          : "";

    return {
      issue: {
        number: issue.number,
        title: String(issue.title || ""),
        state: String(issue.state || ""),
        url: issue.html_url
      },
      labels,
      stage,
      approvalReady,
      canReply,
      replyDisabledReason,
      actorLogin: actor?.login || "",
      comments: comments
        .filter(comment => comment && Number.isSafeInteger(comment.id))
        .map(comment => ({
          id: comment.id,
          author: String(comment.user?.login || "unknown"),
          authorType: String(comment.user?.type || ""),
          body: String(comment.body || "").slice(0, 20000),
          createdAt: String(comment.created_at || ""),
          url: typeof comment.html_url === "string" ? comment.html_url : ""
        }))
    };
  }

  async function addIssueComment({ repository, issueNumber, body } = {}) {
    assertRepository(repository);
    if (!validIssueNumber(issueNumber)) throw new Error("Invalid GitHub issue number");
    if (
      typeof body !== "string" ||
      body.length > 5000 ||
      !(body === "/approve" || /^\/changes\s+\S/.test(body))
    ) {
      throw new Error("Only a bounded /changes message or the explicit /approve action is allowed");
    }

    const conversation = await getIssueConversation({ repository, issueNumber });
    if (!conversation.canReply) {
      throw new Error("Maya has not prepared a founder decision, or the Studio GitHub identity is not an approved founder");
    }
    if (body === "/approve" && !conversation.approvalReady) {
      throw new Error("The feature contract is not ready for founder approval");
    }

    const permission = await run(["api", `repos/${repository}/collaborators/${conversation.actorLogin}/permission`]);
    if (!["admin", "write", "maintain"].includes(String(permission?.permission || "").toLowerCase())) {
      throw new Error("The Studio GitHub identity lacks a founder-capable repository permission; AI Org would not accept its command.");
    }

    const comment = await run([
      "api", "--method", "POST", `repos/${repository}/issues/${issueNumber}/comments`,
      "-f", `body=${body}`
    ]);
    const expectedPrefix = expectedIssueUrl(repository, issueNumber) + "#issuecomment-";
    if (
      !comment ||
      typeof comment.html_url !== "string" ||
      !comment.html_url.toLowerCase().startsWith(expectedPrefix.toLowerCase()) ||
      comment.user?.login?.toLowerCase() !== conversation.actorLogin.toLowerCase() ||
      !["OWNER", "MEMBER", "COLLABORATOR"].includes(String(comment.author_association || "").toUpperCase())
    ) {
      throw new Error("GitHub did not confirm the founder comment in the exact issue");
    }
    return {
      id: Number.isSafeInteger(comment.id) ? comment.id : null,
      author: String(comment.user.login),
      body: String(comment.body || body),
      createdAt: String(comment.created_at || ""),
      url: comment.html_url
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
