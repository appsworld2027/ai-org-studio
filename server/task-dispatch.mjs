import { evaluateWorkerPolicy } from "./execution-policy.mjs";
import { executeBoundedStudioTask } from "./execution-broker.mjs";

export async function dispatchTask({
  manifest,
  repository,
  title,
  description,
  requestId,
  requestedEngine = "free",
  assignedRole = "maya-ai-pm",
  stage = "ai:discovery",
  availableEngines = {},
  workerReady = true,
  isolatedBrokerReady = true,
  github,
  broker = null,
} = {}) {
  const policy = evaluateWorkerPolicy({
    manifest,
    requestedEngine,
    availableEngines,
    workerReady,
    isolatedBrokerReady,
  });

  if (!policy.allowed || !policy.dispatchEligible) {
    return {
      status: "paused",
      dispatchEligible: false,
      reason: policy.reason,
    };
  }

  if (repository !== "appsworld2027/ai-org-studio") {
    throw new Error("Repository is outside the pilot scope");
  }

  if (
    typeof title !== "string" ||
    !title.trim() ||
    title.length > 200 ||
    typeof description !== "string" ||
    !description.trim() ||
    description.length > 20000 ||
    typeof requestId !== "string" ||
    !/^[a-zA-Z0-9_-]{8,100}$/.test(requestId)
  ) {
    throw new Error("Invalid task input");
  }

  if (typeof github?.ensureTask !== "function") {
    throw new Error("GitHub task adapter unavailable");
  }

  const task = await github.ensureTask({
    repository,
    requestId,
    title: title.trim(),
    body: [
      `<!-- studio-request:${requestId} -->`,
      "## Founder instruction",
      description.trim(),
      "",
      "## Execution constraints",
      `- Authorized engine: ${policy.engine}.`,
      "- No silent paid fallback.",
      "- No automatic merge or production deployment.",
      "- Independent QA and evidence required."
    ].join("\n"),
    labels: [stage, `engine:${policy.engine}`]
  });

  if (
    !Number.isInteger(task?.number) ||
    task.number <= 0
  ) {
    throw new Error("GitHub did not confirm a task");
  }

  // If a live broker configuration is supplied, execute the bounded task immediately
  // and return a verifiable execution receipt.
  if (broker && typeof broker === "object") {
    const execResult = await executeBoundedStudioTask({
      requestId,
      repository,
      title: title.trim(),
      description: description.trim(),
      role: assignedRole,
      stage,
      engine: policy.engine,
      ...broker,
    });
    return {
      status: execResult.ok ? "completed" : "failed",
      dispatchEligible: true,
      repository,
      taskNumber: task.number,
      requestId,
      assignedRole,
      engine: policy.engine,
      executionVerified: execResult.ok,
      executionReceipt: execResult.receipt,
      finalText: execResult.finalText,
    };
  }

  return {
    status: "submitted",
    dispatchEligible: true,
    repository,
    taskNumber: task.number,
    requestId,
    assignedRole,
    engine: policy.engine,
    executionVerified: false
  };
}
