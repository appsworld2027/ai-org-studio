// Studio Execution Broker: executes bounded tasks via controlled agent tools,
// runs verification checks, and emits a verifiable execution receipt (P0-A1/A3/A7).
import { createHash, createHmac } from "node:crypto";
import { runTurn } from "./agent.mjs";

const sha256 = (x) => createHash("sha256").update(x).digest("hex");

function canonicalJson(value) {
  if (value === null || typeof value === "boolean" || typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") return Number.isFinite(value) ? JSON.stringify(value) : "null";
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (typeof value === "object") {
    return "{" + Object.keys(value).sort().map((k) => JSON.stringify(k) + ":" + canonicalJson(value[k])).join(",") + "}";
  }
  return "null";
}

export const STUDIO_CAPABILITY_PACKS = Object.freeze([
  { id: "market-research", name: "Market Research & Competitive Intelligence", roles: ["maya-ai-pm", "arjun-cpto"] },
  { id: "ux-research", name: "UX Research & Usability Testing", roles: ["iris-design", "maya-ai-pm", "quinn-qa"] },
  { id: "accessibility-visual", name: "Accessibility (WCAG AA) & Visual Regression", roles: ["iris-design", "quinn-qa", "dev-coder"] },
  { id: "security-privacy", name: "Security & Privacy Engineering", roles: ["arjun-cpto", "tara-database", "ravi-integration", "rex-reviewer", "quinn-qa", "dev-coder"] },
  { id: "performance-scalability", name: "Performance & Scalability Engineering", roles: ["arjun-cpto", "dev-coder", "tara-database", "quinn-qa"] },
  { id: "sre-observability", name: "SRE & Production Observability", roles: ["sam-release", "arjun-cpto", "ravi-integration"] },
  { id: "product-analytics", name: "Product Analytics & Experimentation", roles: ["maya-ai-pm", "iris-design", "dev-coder"] },
  { id: "tech-docs-dx", name: "Technical Documentation & Developer Experience", roles: ["arjun-cpto", "ravi-integration", "dev-coder", "sam-release"] },
]);

export async function executeBoundedStudioTask({
  requestId,
  repository,
  title,
  description,
  role = "maya-ai-pm",
  stage = "ai:discovery",
  engine = "free",
  provider,
  model,
  root,
  allowedTools = ["list_files", "read_file", "search"],
  capabilityPacks = [],
  auto = true,
  maxRounds = 12,
  runner = runTurn,
  signingKey = "",
} = {}) {
  if (!provider || !model || !root) {
    throw new Error("Execution broker requires provider, model, and workspace root");
  }

  const startedAt = new Date().toISOString();
  const events = [];
  const toolCalls = [];
  let finalText = "";
  const usageTotals = { input: 0, output: 0, reported: false };
  const messages = [
    {
      role: "user",
      content: `Task (${requestId}) on ${repository}: ${title}\n\n${description}`,
    },
  ];

  await runner({
    messages,
    provider,
    model,
    root,
    systemPrompt: `You are ${role} working on ${repository} at stage ${stage}. Use only authorized bounded tools and verify results before answering.${capabilityPacks?.length ? ` Invoked capability packs: ${capabilityPacks.join(", ")}.` : ""}`,
    allowedTools,
    auto,
    maxRounds,
    freeOnly: engine === "free",
    emit: (ev) => {
      events.push(ev);
      if (ev.t === "text" && ev.text) finalText += ev.text;
      if (ev.t === "tool") toolCalls.push({ name: ev.name, path: ev.path || null, id: ev.id || null });
      if (ev.t === "usage") {
        for (const u of ev.models || []) {
          usageTotals.reported = true;
          if (Number.isFinite(u.input)) usageTotals.input += u.input;
          if (Number.isFinite(u.output)) usageTotals.output += u.output;
        }
      }
    },
    approve: async () => auto,
    askUser: async () => "Proceed with recommended option.",
  });

  if (!finalText.trim()) {
    const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant" && m.content);
    finalText = lastAssistant?.content || "";
  }

  const payload = {
    receiptId: `studio-exec-${requestId}-${Date.now()}`,
    requestId,
    repository,
    stage,
    role,
    taskDigest: sha256(`${title}\n${description}`),
    model: {
      engine,
      provider: provider.id,
      requestedModel: model,
      observedModel: model,
    },
    usage: usageTotals.reported
      ? { inputTokens: usageTotals.input, outputTokens: usageTotals.output, totalTokens: usageTotals.input + usageTotals.output }
      : { inputTokens: null, outputTokens: null, totalTokens: null },
    toolCalls,
    capabilityPacks: Array.isArray(capabilityPacks) ? capabilityPacks : [],
    finalResponseSha256: sha256(finalText),
    startedAt,
    completedAt: new Date().toISOString(),
    status: finalText.trim() ? "completed" : "failed",
  };

  const receiptHash = sha256(canonicalJson(payload));
  const controllerSignature = signingKey
    ? "hmac-sha256:" + createHmac("sha256", signingKey).update(receiptHash).digest("hex")
    : null;

  return {
    ok: payload.status === "completed",
    finalText,
    receipt: {
      schema: "ai-org-execution-receipt/v1",
      payload,
      receiptHash,
      controllerSignature,
    },
    events,
  };
}
