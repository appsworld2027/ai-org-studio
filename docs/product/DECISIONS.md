# AI Org Studio — Product Decisions

## 2026-12-04 — Founder direction: Maya intake must work against public product repositories

**Decision:** Maya intake and founder decisions may use a registered public product repository. Studio no longer requires signed recovery setup or a Studio-side worker/model eligibility receipt before creating the canonical AI Org task. Founder task content is recorded in the product repository issue tracker and is publicly visible for public repositories.

**Rationale:** Founder testing and usable Maya discovery take precedence over non-launch admission friction. Studio's worker preflight duplicated AI Org routing and created a hard block before a canonical task existed.

**Consequences:** Studio keeps the exact product repository allowlist and records task creation separately from worker execution. The AI Org worker remains the execution source of truth; Studio must not report model execution or a reply without canonical evidence. Remaining launch security, privacy, billing and recovery work is tracked as technical debt and must not silently reappear as a development-time admission gate. API credentials are never copied into issue text.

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

## 2026-12-02 — Founder-test previews require exact-candidate access-control proof

**Decision:** A successful HTTPS Preview deployment is necessary but not sufficient for founder testing. Studio must also verify access protection for the exact candidate before showing the preview as founder-ready.

**Rationale:** GitHub deployment status proves a deployment result, not who can access the URL. A public preview must not be mistaken for a founder-only test environment.

**Consequences:** Studio selects only the newest Preview deployment and newest deployment status for the exact head SHA. A newer failure invalidates older success. Without an independently verified protection receipt, the preview remains pending and Studio does not fall back to production.

## 2026-12-02 — Studio product backlog remains acceptance-evidence driven

**Decision:** Add a canonical backlog covering S01–S16 from the Feature Contract. No item is checked complete based only on partial implementation.

**Rationale:** The founder dashboard needs to expose the remaining product work without converting partial capabilities into false completion.

**Consequences:** The backlog is read by Studio's existing board parser and remains open until each feature's acceptance evidence is verified.

## 2026-12-02 — Automated branch inventory enforcement

**Decision:** Enforce the three-remote-branch limit per AI tool and canonical tool branch naming through GitHub Actions. Count all remote refs, including merged branches.

**Rationale:** Session-local branch discipline did not prevent cross-session branch accumulation.

**Consequences:** Branch inventory is checked on PRs and main pushes. Branch retirement remains a separate, verified operation and is never automated merely to satisfy the count.

## 2026-12-02 — A merged pull request is not verified completion by itself

**Decision:** Studio reads recent merged AI-managed pull requests and reports their exact merge commit, destination branch and post-merge check state. It marks a feature complete only when the product's configured intended `baseBranch` matches the PR destination and the exact merge commit has completed successful checks. Missing parent configuration, missing checks, pending checks or failed checks remain `merged_unverified`. An open blocked issue continues to override completion.

**Rationale:** Previously the founder board queried only open issues and PRs, so it could not distinguish a merged change from an unfinished feature. Treating a merge event or a green pre-merge PR check as completion would overstate delivery.

**Consequences:** The board now exposes merged-but-unverified work and keeps it actionable. Product records can carry an optional `baseBranch`; without it Studio deliberately does not infer the intended parent from the repository default branch.
