# AI Org Studio — Product Decisions

## 2026-12-01 — Studio remains a control room, not a competing agent engine

**Decision:** AI Org remains the single canonical execution/control plane. Studio is an optional founder-facing interface for product preview, status, decisions, quality evidence, resource visibility and continuity.

**Rationale:** A second local worker/orchestrator would create competing task state, model routing and release truth. The product goal is autonomous delivery by the governed AI Org, not a standalone Studio chat engine.

**Consequences:** Local model preferences remain advisory. Task creation, execution, independent verification, integration and release must be shown as distinct states.

## 2026-12-01 — Legacy subscription-backed engines disabled

**Decision:** Claude/Codex subscription adapters must not be exposed or invoked in normal Studio runtime. They remain only as fake-binary compatibility fixtures for isolated E2E tests. No real CLI opt-in is permitted.

**Rationale:** Current AppsWorld programme rules prohibit Codex/ChatGPT Work and paid/subscription-backed AI agent routes.

**Consequences:** Normal Studio defaults to the separate local helper; the helper is not a canonical AI Org agent. Test mode is guarded and production cannot enable it.

## 2026-12-01 — Feedback actions remain paused until canonical correction dispatch is verified

**Decision:** Do not expose working Accept/Changes/Discuss writes until Studio can create and observe an idempotent canonical correction task with a worker receipt.

**Rationale:** A comment-only action does not create a correction task. The previous UI implied that Maya would start work and that approval would merge to main, neither of which was verified.

**Consequences:** Delivery lists remain read/display-only. QA/review comments are labelled unverified reports. A PR link is never presented as a product preview.

## 2026-12-01 — Unknown usage and evidence must remain Unknown

**Decision:** Remove fabricated zero-token/zero-cost feedback rows and comment-text QA/review PASS inference.

**Rationale:** A missing measurement is not zero; a text comment is not an independent exact-candidate receipt.

**Consequences:** Studio shows actual measured values where available and explicit Unknown/Reported states elsewhere.

## 2026-12-01 — Routine work follows the canonical branch and approval policy

**Decision:** No task-level founder approval is required for routine reversible work. Founders retain authority for material strategy, new spend, destructive/privacy/security risks and general-user release. `autoMerge` remains false and actual branch protections/checks remain binding.

**Rationale:** Founder attention should not be consumed by routine task management, but removing approval friction must not bypass protected integration or release gates.

**Consequences:** Manifest wording is aligned to the Founder Operating Charter; merge to a designated parent is still required and independently verified.
