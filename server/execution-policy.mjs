const DENIED = {
  allowed: false,
  action: "pause"
};

export const SUPPORTED_ENGINES = new Set(["free", "claude", "codex", "gemini", "ollama"]);

export function authorizeExecution({
  manifest,
  requestedEngine = "free",
  availableEngines = {}
} = {}) {
  const policy = manifest?.executionPolicy;

  if (policy?.enabled !== true) {
    return {
      ...DENIED,
      reason: "Background execution is disabled"
    };
  }

  if (
    policy.allowPaidFallback !== false ||
    !Array.isArray(policy.allowedEngines) ||
    policy.allowedEngines.length === 0 ||
    policy.allowedEngines.some((e) => typeof e !== "string" || !SUPPORTED_ENGINES.has(e))
  ) {
    return {
      ...DENIED,
      reason: "Unsafe execution policy"
    };
  }

  if (!policy.allowedEngines.includes(requestedEngine)) {
    return {
      ...DENIED,
      reason: "Requested engine is not authorized"
    };
  }

  if (availableEngines[requestedEngine] !== true) {
    return {
      ...DENIED,
      reason: `${requestedEngine === "free" ? "Free" : requestedEngine} engine unavailable; no fallback permitted`
    };
  }

  return {
    allowed: true,
    action: "run",
    engine: requestedEngine,
    fallback: false
  };
}

export function evaluateWorkerPolicy({
  manifest,
  requestedEngine = "free",
  availableEngines = {},
  workerReady = true,
  isolatedBrokerReady = true
} = {}) {
  const auth = authorizeExecution({ manifest, requestedEngine, availableEngines });
  if (!auth.allowed) {
    return {
      ...auth,
      dispatchEligible: false,
      workerReady: Boolean(workerReady),
      isolatedBrokerReady: Boolean(isolatedBrokerReady)
    };
  }
  if (!workerReady || !isolatedBrokerReady) {
    return {
      allowed: false,
      action: "pause",
      dispatchEligible: false,
      engine: auth.engine,
      fallback: false,
      workerReady: Boolean(workerReady),
      isolatedBrokerReady: Boolean(isolatedBrokerReady),
      reason: !isolatedBrokerReady
        ? "Isolated tool broker is not ready"
        : "Worker runtime is not ready"
    };
  }
  return {
    ...auth,
    dispatchEligible: true,
    workerReady: true,
    isolatedBrokerReady: true
  };
}
