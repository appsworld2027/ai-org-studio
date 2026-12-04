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

  // Studio owns founder intake and canonical issue creation. It must not duplicate
  // the AI Org worker's provider/billing admission gate before the task even exists.
  // The canonical worker verifies model eligibility before any inference.
  if (studioManifest?.executionPolicy?.enabled === false) {
    return { status: "paused", dispatchEligible: false, reason: "Studio task intake is disabled by its manifest." };
  }
  if (!productManifest || typeof productManifest !== "object") {
    return { status: "paused", dispatchEligible: false, reason: "Product manifest is unavailable." };
  }
  if (productManifest.executionPolicy?.enabled === false) {
    return { status: "paused", dispatchEligible: false, reason: "Product execution is explicitly disabled by its manifest." };
  }
  if (!productManifest.executionPolicy && !(
    Array.isArray(studioManifest?.inheritProductExecutionPolicyFor) &&
    allowlistedRepository(studioManifest.inheritProductExecutionPolicyFor, repository)
  )) {
    return { status: "paused", dispatchEligible: false, reason: "Product execution policy is missing and inheritance is not approved." };
  }

  // A direct bounded Studio broker call still requires its own engine admission.
  const studioPolicy = broker ? evaluateWorkerPolicy({
    manifest: studioManifest,
    requestedEngine,
    availableEngines,
    workerReady,
    isolatedBrokerReady
  }) : null;
  if (broker && !studioPolicy.allowed) {
    return { status: "paused", dispatchEligible: false, reason: studioPolicy.reason };
  }
  const productPolicy = broker && productManifest.executionPolicy
    ? evaluateWorkerPolicy({ manifest: productManifest, requestedEngine, availableEngines, workerReady, isolatedBrokerReady })
    : studioPolicy;
  if (broker && !productPolicy?.allowed) {
    return { status: "paused", dispatchEligible: false, reason: productPolicy?.reason || "Product execution policy is unavailable." };
  }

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
    "- Studio creates the canonical task; the AI Org worker selects and verifies its execution route before any model inference.",
    "- Studio issue creation is not proof of worker execution, provider eligibility or billing; verify the worker receipt separately.",
    "- Public repository work is limited to public source code and synthetic test data.",
    "- Never send secrets, production credentials, customer personal data or child personal data to hosted model providers.",
    "- AI Org owns planning, orchestration, implementation, independent QA and repair.",
    "- Routine engineering, tests, retries, PR creation and preview deployment proceed autonomously under repository policy.",
    " - Founder intervention is reserved for material strategy changes and risks requiring human-only authority; routine verified releases proceed autonomously.",
    "- Completion requires test evidence and an independent review; do not claim success from generated code alone."
  ].join("\n");

  const task = await github.ensureTask({
    repository,
    requestId,
    title: taskTitle,
    body,
    labels: broker ? [stage, `engine:${studioPolicy.engine}`] : [stage]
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
    engine: "router",
    provider: "selected by the canonical AI Org router",
    model: "selected by the canonical AI Org router",
    workerDispatchStatus: "issue-created-awaiting-worker",
    executionVerified: false
  };
}
