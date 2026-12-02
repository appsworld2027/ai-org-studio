// Agent → model matching. Each agent's job description says what it needs most; each model has strengths;
// the best available model wins. One hard rule: a reviewer never uses the same model family as the builder it checks.
// Pure logic (unit-tested). Drives both Studio UI and AI Org routing with user options & dynamic models.

// What each AI Org role needs most (weights 0-3). Unknown roles are read from their job description text.
export const ROLE_NEEDS = {
  "maya-ai-pm": { reasoning: 3, writing: 3, product: 3 },
  "arjun-cpto": { reasoning: 3, coding: 3, review: 2, product: 2 },
  "dev-coder": { coding: 3, toolUse: 3, speed: 1 },
  "tara-database": { coding: 3, reasoning: 3, toolUse: 2 },
  "ravi-integration": { coding: 3, toolUse: 3, reasoning: 2 },
  "quinn-qa": { review: 3, coding: 2, toolUse: 3, reasoning: 2 },
  "rex-reviewer": { review: 3, reasoning: 3, coding: 2 },
  "iris-design": { writing: 3, product: 3, coding: 1, reasoning: 2 },
  "kiran-pjm-a": { speed: 3, writing: 2, reasoning: 1 },
  "leela-pjm-b": { speed: 3, writing: 2, reasoning: 1 },
  "sam-release": { speed: 2, toolUse: 3, reasoning: 2 },
};
// Builder → the roles that judge its work (must differ in model family).
export const CHECKS = {
  "dev-coder": ["quinn-qa", "rex-reviewer"],
  "tara-database": ["quinn-qa", "rex-reviewer"],
  "ravi-integration": ["quinn-qa", "rex-reviewer"],
};

// Background AI Org agents are free-model only by default. This pool mirrors governance/AUTONOMY_POLICY.json;
// user-configured optional engines live separately in USER_ENGINE_MODELS and are only admitted when explicitly enabled.
// Scores 0-3 are working capability estimates, not benchmark claims.
export const ENGINE_MODELS = [
  { id: "free:gpt-oss-120b", name: "GPT-OSS 120B (Groq free tier)", engine: "free", family: "gpt-oss", model: "openai/gpt-oss-120b", cost: 0, s: { reasoning: 2, coding: 3, review: 1, writing: 2, product: 2, toolUse: 3, speed: 2 } },
  { id: "free:qwen-3.8-27b", name: "Qwen 3.8 27B (Groq free tier)", engine: "free", family: "qwen", model: "qwen/qwen3.8-27b", cost: 0, s: { reasoning: 2, coding: 2, review: 3, writing: 2, product: 2, toolUse: 2, speed: 2 } },
];

export const USER_ENGINE_MODELS = [
  { id: "claude:opus", name: "Claude Opus (your Claude plan)", engine: "claude", family: "claude", cost: 1, s: { reasoning: 3, coding: 3, review: 3, writing: 3, product: 3, toolUse: 3, speed: 1 } },
  { id: "claude:sonnet", name: "Claude Sonnet (your Claude plan)", engine: "claude", family: "claude", cost: 1, s: { reasoning: 2, coding: 3, review: 2, writing: 2, product: 2, toolUse: 3, speed: 2 } },
  { id: "claude:haiku", name: "Claude Haiku (your Claude plan)", engine: "claude", family: "claude", cost: 1, s: { reasoning: 1, coding: 2, review: 1, writing: 2, product: 1, toolUse: 2, speed: 3 } },
  { id: "codex:default", name: "Codex (your ChatGPT plan)", engine: "codex", family: "codex", cost: 1, s: { reasoning: 3, coding: 3, review: 3, writing: 2, product: 2, toolUse: 3, speed: 1 } },
  { id: "free:nemotron", name: "Nemotron 3 Ultra (free, NVIDIA)", engine: "free", family: "nemotron", model: "nvidia_nim/nvidia/nemotron-3-ultra-550b-a55b", cost: 0, s: { reasoning: 2, coding: 2, review: 1, writing: 2, product: 1, toolUse: 2, speed: 3 } },
  { id: "free:mistral", name: "Mistral Large 4 (free, NVIDIA)", engine: "free", family: "mistral", model: "nvidia_nim/mistralai/mistral-large-4-1t-a52b", cost: 0, s: { reasoning: 2, coding: 2, review: 2, writing: 2, product: 1, toolUse: 2, speed: 2 } },
  { id: "free:gemma-4-31b", name: "Gemma 4 31B (free, OpenRouter)", engine: "free", family: "gemma", model: "openrouter/google/gemma-4-31b-it:free", cost: 0, s: { reasoning: 2, coding: 2, review: 2, writing: 3, product: 2, toolUse: 2, speed: 3 } },
  { id: "free:gemini-flash", name: "Gemini Flash (free tier)", engine: "free", family: "gemini", model: "gemini/gemini-2.5-flash", cost: 0, s: { reasoning: 2, coding: 2, review: 2, writing: 3, product: 2, toolUse: 2, speed: 3 } },
];

export function inferFamily(id = "") {
  const s = String(id).toLowerCase();
  for (const f of ["claude", "codex", "nemotron", "mistral", "gpt-oss", "qwen", "gemma", "gemini", "deepseek", "ernie", "llama", "glm"]) {
    if (s.includes(f)) return f;
  }
  return s;
}

// Read needs from a job description when the role is not in the table (any product, any custom agent).
export function needsFromText(text = "") {
  const t = text.toLowerCase(), n = {};
  const add = (k, v) => { n[k] = Math.max(n[k] || 0, v); };
  if (/product|requirement|contract|prd|user|founder/.test(t)) { add("product", 2); add("writing", 2); add("reasoning", 2); }
  if (/code|implement|build|fix|database|migration|api|integration/.test(t)) { add("coding", 3); add("toolUse", 2); }
  if (/test|qa|verify|review|audit|security/.test(t)) { add("review", 3); add("reasoning", 1); }
  if (/design|ui|ux|prototype/.test(t)) { add("product", 2); add("writing", 1); }
  if (/route|relay|status|coordinate|release|schedule/.test(t)) { add("speed", 2); }
  return Object.keys(n).length ? n : { reasoning: 1, coding: 1, speed: 1 };
}
export const score = (needs, m) => Object.entries(needs).reduce((a, [k, w]) => a + w * (m.s?.[k] || 0), 0) * 10 - (m.cost ?? 0);

// A local provider key is configuration only. It never establishes canonical worker eligibility.
export function canonicalWorkerModelAvailability(workerPolicy, localKeyConfigured = false) {
  const dispatchEligible = workerPolicy?.dispatchEligible === true;
  return {
    dispatchEligible,
    keyConfigured: localKeyConfigured === true,
    status: dispatchEligible ? "verified" : "unverified",
    available: Object.fromEntries(ENGINE_MODELS.map((model) => [model.id, dispatchEligible])),
  };
}

// available: { [modelId]: true } — advisory local availability, not GitHub runtime evidence.
// Overrides must respect the canonical independent author/reviewer model seats and model-family separation.
const BUILDER_ID = "free:gpt-oss-120b", REVIEWER_ID = "free:qwen-3.8-27b";
const REVIEWERS = new Set(Object.values(CHECKS).flat());
function requiredSeatModel(slug) {
  if (Object.hasOwn(CHECKS, slug)) return BUILDER_ID;
  if (REVIEWERS.has(slug)) return REVIEWER_ID;
  return null; // other roles and custom agents remain advisory
}
export function plan({ agents, available = {}, overrides = {}, dynamicModels = [], preferredEngine = "", includeUserEngines = false }) {
  const useExtendedCatalog = Boolean(includeUserEngines || (Array.isArray(dynamicModels) && dynamicModels.length > 0));
  const catalog = [...ENGINE_MODELS];
  if (useExtendedCatalog) {
    for (const um of USER_ENGINE_MODELS) {
      if (!catalog.some((m) => m.id === um.id)) catalog.push(um);
    }
    for (const dm of dynamicModels || []) {
      if (!dm || !dm.id || catalog.some((m) => m.id === dm.id)) continue;
      catalog.push({
        id: dm.id,
        name: dm.name || dm.id,
        engine: dm.engine || "free",
        family: dm.family || inferFamily(dm.id),
        model: dm.model || dm.id,
        cost: Number.isFinite(dm.cost) ? dm.cost : 0,
        s: dm.s || { reasoning: 2, coding: 2, review: 2, writing: 2, product: 2, toolUse: 2, speed: 2 },
      });
    }
  }

  const pool = catalog.filter((m) => available[m.id]);
  const rows = [];
  for (const a of agents) {
    const needs = ROLE_NEEDS[a.slug] || needsFromText(`${a.role} ${a.description}`);
    const seat = useExtendedCatalog ? null : requiredSeatModel(a.slug);
    const ranked = pool
      .filter((m) => !seat || m.id === seat)
      .map((m) => ({
        m,
        sc: score(needs, m) + (preferredEngine && m.engine === preferredEngine ? 25 : 0),
      }))
      .sort((x, y) => y.sc - x.sc || x.m.cost - y.m.cost);
    rows.push({ ...a, needs, ranked, seat, pick: null, why: "", acceptedOverride: false });
  }
  const by = Object.fromEntries(rows.map((r) => [r.slug, r]));
  const WORDS = { reasoning: "thinking", writing: "writing", product: "product sense", coding: "coding", toolUse: "using tools", review: "careful review", speed: "speed" };
  const top = (k) => Object.entries(k).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([n]) => WORDS[n] || n).join(" and ");
  // 1) builders first (their choice constrains the checkers), then everyone else
  const order = [...rows.filter((r) => CHECKS[r.slug]), ...rows.filter((r) => !CHECKS[r.slug])];
  for (const r of order) {
    if (!r.ranked.length) {
      r.why = r.seat === REVIEWER_ID ? "Independent reviewer model unavailable; review must pause, not use the builder."
        : r.seat === BUILDER_ID ? "Approved builder model unavailable; build must pause." : "No AI connected for this agent yet.";
      continue;
    }
    const requested = overrides[r.slug];
    const ov = requested && r.ranked.find(x => x.m.id === requested)?.m;
    const builders = Object.entries(CHECKS).filter(([, checkers]) => checkers.includes(r.slug)).map(([b]) => by[b]?.pick).filter(Boolean);
    const differs = (m) => !builders.some((b) => b.id === m.id || ((b.family || inferFamily(b.id)) === (m.family || inferFamily(m.id))));
    if (ov && differs(ov)) { r.pick = ov; r.why = "Your choice."; r.acceptedOverride = true; }
    else {
      const pickOk = r.ranked.find((x) => differs(x.m));
      if (!pickOk) { r.why = "Independent reviewer model unavailable; review must pause."; continue; }
      r.pick = pickOk.m;
      r.why = `Best for ${top(r.needs)}${builders.length ? "; a different model from the builder, so it does not share its blind spots" : ""}.`;
      if (requested) r.why = "Override rejected (unavailable or incompatible with this seat). " + r.why;
    }
    r.fallback = r.ranked.find((x) => x.m.id !== r.pick.id && differs(x.m))?.m || null;
  }
  return rows.map(({ ranked, ...r }) => ({
    slug: r.slug,
    name: r.name,
    role: r.role,
    needs: r.needs,
    pick: r.pick && { id: r.pick.id, name: r.pick.name, engine: r.pick.engine, family: r.pick.family || inferFamily(r.pick.id) },
    fallback: r.fallback ? { id: r.fallback.id, name: r.fallback.name } : null,
    why: r.why,
    overridden: r.acceptedOverride,
    allowedModelIds: ranked.map((x) => x.m.id),
  }));
}

// Parse an AI Org role file (org/agents/<slug>.md front matter).
export function parseAgent(text = "", slug = "") {
  const fm = (text.match(/^---\n([\s\S]*?)\n---/) || [])[1] || "";
  const meta = Object.fromEntries(fm.split("\n").filter((l) => l.includes(":")).map((l) => [l.slice(0, l.indexOf(":")).trim(), l.slice(l.indexOf(":") + 1).trim()]));
  return { slug: meta.slug || slug, name: meta.name || slug, role: meta.role || "", description: meta.description || "" };
}
