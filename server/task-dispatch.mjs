import { evaluateWorkerPolicy } from "./execution-policy.mjs";
import { executeBoundedStudioTask } from "./execution-broker.mjs";
import { createHash } from "node:crypto";

const validRequestId = (value) =>
  typeof value === "string" && /^[a-zA-Z0-9_-]{8,100}$/.test(value);
const validRepository = (value) =>
  typeof value === "string" && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value);

function allowlistedRepository(repositories, repository) {
  return Array.isArray(repositories) &&
    repositories.some((item) => typeof item === "string" && item.toLowerCase() === String(repository || "").toLowerCase());
}

export async function dispatchTask({
  studioManifest,
  productManifest,
  allowedRepositories = studioManifest?.allowedProductRepositories || [],
  repository,
  productName = "Product",
  title,
  description,
  requestId,
  requestedEngine = "free",
  assignedRole = "maya-ai-pm",
  stage = "ai:discovery",
  availableEngines = { free: false },
  providerEligibilityVerified = false,
  workerReady = true,
  isolatedBrokerReady = true,
  github,
  broker = null
} = {}) {
  if (!validRepository(repository) || !allowlistedRepository(allowedRepositories, repository)) {
    throw new Error("Repository is not allowlisted for product dispatch");
  }

  if (requestedEngine === "free" && providerEligibilityVerified !== true) {
    return { status: "paused", dispatchEligible: false, reason: "Provider-enforced zero-charge eligibility is unverified; no task was submitted." };
  }

  const studioPolicy = evaluateWorkerPolicy({
    manifest: studioManifest,
    requestedEngine,
    availableEngines,
    workerReady,
    isolatedBrokerReady
  });
  if (!studioPolicy.allowed) return { status: "paused", dispatchEligible: false, reason: studioPolicy.reason };

  let productPolicy;
  if (productManifest && typeof productManifest === "object" && productManifest.executionPolicy) {
    productPolicy = evaluateWorkerPolicy({
      manifest: productManifest,
      requestedEngine,
      availableEngines,
      workerReady,
      isolatedBrokerReady
    });
  } else if (
    productManifest && typeof productManifest === "object" &&
    Array.isArray(studioManifest?.inheritProductExecutionPolicyFor) &&
    allowlistedRepository(studioManifest.inheritProductExecutionPolicyFor, repository)
  ) {
    // Explicitly approved inheritance for products whose manifest predates executionPolicy.
    productPolicy = studioPolicy;
  } else {
    return { status: "paused", dispatchEligible: false, reason: "Product execution policy is missing and inheritance is not approved" };
  }
  if (!productPolicy.allowed) return { status: "paused", reason: productPolicy.reason };

  if (
    typeof title !== "string" || !title.trim() || title.length > 200 ||
    typeof description !== "string" || !description.trim() || description.length > 20000 ||
    !validRequestId(requestId)
  ) {
    throw new Error("Invalid task input");
  }

  if (typeof github?.getRepository !== "function" || typeof github?.ensureTask !== "function") {
    throw new Error("GitHub task adapter unavailable");
  }

  const repositoryInfo = await github.getRepository({ repository });
  if (
    typeof repositoryInfo?.fullName !== "string" ||
    repositoryInfo.fullName.toLowerCase() !== repository.toLowerCase() ||
    typeof repositoryInfo.private !== "boolean"
  ) {
    return {
      status: "paused",
      reason: "GitHub could not verify the exact product repository identity and visibility."
    };
  }

  // Public repositories are eligible only when this exact repository is
  // explicitly approved for public-source + synthetic-data work. The manifest
  // already separates this scope from confidential/private product work.
  const publicCodeApproved = allowlistedRepository(
    studioManifest?.allowedPublicCodeRepositories,
    repository
  );
  const publicDataPolicy = studioManifest?.publicCodeDataPolicy;
  const publicDataPolicyVerified =
    publicDataPolicy?.scope === "public-source-code-and-synthetic-test-data-only" &&
    publicDataPolicy.prohibitSecrets === true &&
    publicDataPolicy.prohibitProductionCredentials === true &&
    publicDataPolicy.prohibitCustomerPersonalData === true &&
    publicDataPolicy.prohibitChildPersonalData === true;
  if (repositoryInfo.private !== true && !(publicCodeApproved && publicDataPolicyVerified)) {
    return {
      status: "paused",
      reason: "Public repository dispatch requires an explicit public-code allowlist entry and the complete synthetic-only data policy."
    };
  }

  // Permission to read public source never authorizes publishing a founder's draft.
  // This adapter creates issues in the source repository and has no private intake.
  if (repositoryInfo.private === false) {
    return {
      status: "paused",
      dispatchEligible: false,
      reason: "Public source is approved, but the private Maya dispatch route is not available yet. No public GitHub issue was created."
    };
  }

  const slug = "studio-" + createHash("sha256").update(requestId).digest("hex");
  // Keep user content out of the machine-readable assignment line. A quoted
  // Founder instruction cannot inject a conflicting Feature slug or legacy stage.
  const instruction = description.trim().split(/\r?\n/).map(line => "> " + line).join("\n");
  const taskTitle = /^Discovery:.* \[[a-z0-9]+(?:-[a-z0-9]+)*\]$/.test(title.trim()) ?
    ("Studio: " + title.trim()).slice(0, 200) : title.trim();

  const body = [
    `<!-- studio-request:${requestId} -->`,
    `Feature slug: ${slug}`,
    `## Product: ${productName}`,
    "## Founder instruction",
    instruction,
    "",
    "## Execution constraints",
    "- Approved free-only AI Org router; every model must be on a verified zero-cost allowlist.",
    "- No paid model, paid API, paid fallback, subscription login or automatic upgrade.",
    "- Public repository work is limited to public source code and synthetic test data.",
    "- Never send secrets, production credentials, customer personal data or child personal data to hosted model providers.",
    "- AI Org owns planning, orchestration, implementation, independent QA and repair.",
    "- Routine engineering, tests, retries, PR creation and preview deployment proceed autonomously under repository policy.",
    "- Founder intervention is reserved for strategy changes, material product risk and release to general users.",
    "- Completion requires test evidence and an independent review; do not claim success from generated code alone."
  ].join("\n");

  const task = await github.ensureTask({
    repository,
    requestId,
    title: taskTitle,
    body,
    labels: [stage, `engine:${studioPolicy.engine}`]
  });

  if (!Number.isInteger(task?.number) || task.number <= 0 || typeof task?.url !== "string" || task.url.toLowerCase() !== `https://github.com/${repository.toLowerCase()}/issues/${task.number}`) {
    throw new Error("GitHub did not confirm a valid task URL and issue number");
  }

  // If a live broker configuration is supplied, execute the bounded task immediately
  // and return a verifiable execution receipt.
  if (broker && typeof broker === "object") {
    const execResult = await executeBoundedStudioTask({
      requestId,
      repository,
      title: taskTitle,
      description: description.trim(),
      role: assignedRole,
      stage,
      engine: studioPolicy.engine,
      ...broker,
    });
    return {
      status: execResult.ok ? "completed" : "failed",
      dispatchEligible: true,
      repository,
      productName,
      taskNumber: task.number,
      taskUrl: task.url,
      requestId,
      assignedRole,
      engine: studioPolicy.engine,
      executionVerified: execResult.ok,
      executionReceipt: execResult.receipt,
      finalText: execResult.finalText,
    };
  }

  return {
    status: "submitted",
    dispatchEligible: true,
    repository,
    productName,
    taskNumber: task.number,
    taskUrl: task.url,
    requestId,
    assignedRole,
    engine: studioPolicy.engine,
    provider: "selected by the canonical AI Org router",
    model: "selected by the canonical AI Org router",
    workerDispatchStatus: "issue-created-awaiting-worker",
    executionVerified: false
  };
}
