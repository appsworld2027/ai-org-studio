# AI Org Studio — Product Contract

**Version:** 3.0  
**Baseline:** 1 December 2026  
**Status:** Current product contract aligned to the AI Org One Goal Master Charter v2.0 and the current Founder Operating Charter. This is not a production-release approval.  
**Repository:** `appsworld2027/ai-org-studio` (public source repository).

## 1. Product purpose

AI Org Studio is an **optional founder-facing control room** for the canonical AI Org product-development system. It helps founders see product previews, current work, decisions, quality evidence, resource usage and continuity records.

It is not a second agent orchestrator. The canonical AI Org repository and its protected GitHub Actions workflows own task admission, model eligibility, execution, lane coordination, quality gates, branch integration and release authority. Studio may submit one idempotent task to that control plane only when the canonical worker route is independently verified and the product is authorized.

The North Star is a working, independently verified product delivered by AI Org — not a Studio dashboard, local chat, agent roster or number of workflows.

## 2. Operating boundaries

1. **Canonical authority:** AI Org is the only execution/control plane. Studio reads canonical evidence and may submit a task through the approved adapter; it must never claim that issue creation means a worker started.
2. **Free-only execution:** No paid API, subscription-backed inference, paid fallback, automatic upgrade or hidden paid route for AI Org agents. Studio-local model preferences are advisory only. Missing or expired provider-enforced zero-charge eligibility means dispatch stays paused.
3. **No Codex / ChatGPT Work:** Legacy Claude/Codex subscription adapters are disabled in every normal Studio runtime. Their fake binaries may be used only by isolated E2E tests. No real subscription CLI, sign-in or paid inference is permitted.
4. **Local helper separation:** The “Other models” local helper is a separate, user-invoked convenience. It does not qualify, dispatch or control canonical AI Org agents. Its model selection cannot override AI Org routing.
5. **Founder experience:** The primary founder touchpoints remain the ChatGPT conversation and a verified product preview. Studio is optional, not a mandatory third workflow.
6. **Truthful states:** Assignment, issue creation, workflow start, agent execution, independent verification, branch integration, founder-ready preview and release are distinct states. Unknown evidence stays Unknown; comments and labels alone are not verified receipts.
7. **Branch governance:** Every task branch records its immediate parent and starting SHA, integrates into that parent after required checks, and is verified on the remote parent. A PR or green feature-branch test is not completion.
8. **Authority and release:** Routine reversible work proceeds under the charter and actual repository protections. Founder decisions remain required for material strategy, new spend, destructive/privacy/security risk and general-user release. No silence-as-approval.
9. **Data boundaries:** Use synthetic data for qualification. Do not expose customer/child data, production credentials or secrets to model providers or logs.

## 3. Functional requirements and current implementation status

| ID | Capability | Current status | Required product behavior / remaining gap |
|---|---|---|---|
| S01 | Home and founder dashboard | Partial | Executive overview exists inside Agents. Add a clear cross-product home only if it improves founder decisions. |
| S02 | Product overview | Partial | Product picker, app link and prototype exist. Local registration is not shared across founders. |
| S03 | Journey tracker | Partial | Open work and merged PRs are shown separately. A merged PR remains `merged_unverified` until its exact merge SHA has successful post-merge checks and its target matches the product-configured `baseBranch`; an open blocked issue still overrides completion. |
| S04 | Strategy workspace | Not implemented | Strategy and material product decisions remain in the ChatGPT founder conversation. |
| S05 | Decision inbox | Partial / dispatch held | Local Founder Inbox exists. Canonical submission remains fail-closed until worker eligibility and product authorization are verified. |
| S06 | Test and preview | Partial / blocked on protection evidence | App/prototype frames exist. A founder-test preview requires the latest successful Preview deployment bound to the exact candidate **and** an independently verified access-control receipt. HTTPS or a PR URL alone is insufficient; production must not be substituted while a founder-test PR is pending. |
| S07 | Founder feedback | Blocked | Delivery display exists. Feedback writes/correction dispatch remain paused until Studio can create and observe a canonical correction task. |
| S08 | Roles and delivery lanes | Partial | Roster and lane metadata exist. Real role execution and concurrent lane coordination must be evidenced by canonical receipts. |
| S09 | Quality evidence | Partial | Workflow runs are visible. Text comments are reports, not independent exact-candidate QA or review receipts. |
| S10 | Release health | Partial | CI/deployment evidence is visible. Verified rollback/disable and release authorization are not yet a complete Studio journey. |
| S11 | Resource usage | Partial | Usage ledger and worker artifacts are displayed where available. Provider billing and missing measurements must remain Unknown. |
| S12 | Continuity and Garage | Partial | Private Garage view and sync primitives exist. Fresh-session recovery and multi-founder recovery remain unproven. |
| S13 | Notifications | Not implemented | Current polling/badges are not durable notifications or alert delivery. |
| S14 | Shared founder view | Not implemented | Current local Studio key does not identify Ankit and Manu separately or provide attributed shared decisions. |
| S15 | Trust labels | Partial | Some surfaces distinguish assigned from executing. All surfaces must consistently distinguish reported, verified, stale and unknown. |
| S16 | Multi-product trends | Not implemented | Product switching exists; cross-product trend reporting and reusable dispatch admission do not. |

### Product-agnostic scope

Any GitHub repository may be added for local inspection and preview. That does **not** grant canonical worker dispatch. Current dispatch admission is allowlisted and requires a private, authorized product repository plus a current, independently verified free-worker receipt. The current Parent Plus public repository does not satisfy the private-repository dispatch gate. Do not weaken that gate to make the button work.

## 4. Required lifecycle states

Use explicit states and evidence:

`planned → ready → queued → running → tested → independently verified → integrated → founder-ready → approved/released`

- `queued`: durable task receipt exists; no worker is implied.
- `running`: a live canonical workflow/worker receipt identifies the task and attempt.
- `tested`: tests ran against the exact candidate; report the scope and result.
- `independently verified`: separate QA/reviewer receipts bind to the exact candidate and contract.
- `integrated`: intended changes are present in the recorded parent branch and post-merge checks are verified.
- `founder-ready`: a working, access-controlled preview of that exact integrated candidate passed smoke checks.
- `approved/released`: only with the applicable explicit authority and verified release evidence.

Missing, stale or mismatched receipts mean blocked/incomplete, never success.

## 5. Current acceptance gates

- Canonical worker route: provider-enforced zero-charge eligibility, actual model/adapter identity and trusted execution receipt.
- Task dispatch: exact product allowlist, private-repository requirements, durable idempotency and one canonical submission.
- Agent execution: actual task/role/attempt receipts; no simulated or local-helper result counted as canonical work.
- Quality: locked acceptance, independent QA, independent review, exact SHA and no critical/high open defect.
- Integration: merge into the recorded immediate parent; verify remote content and post-merge checks.
- Preview: successful latest HTTPS Preview deployment for the exact candidate, independently verified access protection, and founder smoke checks. If protection is unknown, keep the preview pending and never substitute production.
- Continuity: interruption/restart recovery without lost decisions or duplicate side effects.
- Founder experience: feedback is either successfully handed to the canonical control plane or clearly marked unavailable; never imply that a comment started a fix.
- Shared founders: decisions carry verified actor identity and scope; no shared-account identity inference.
- Release: separate authorization and rollback/disable proof.

## 6. Current verified test baseline

At the 1 December 2026 audit baseline, Studio CI run [46712125347](https://github.com/appsworld2027/ai-org-studio/actions/runs/46712125347) completed successfully on main SHA `6937ebfcaa4955dd365ef9252a3401ed08ced350`: 219/219 Node tests and 36/36 browser checks. The browser suite uses deterministic stand-in engines and a fake GitHub adapter. These results prove deterministic UI/control behavior only; they do not prove live model execution, canonical dispatch, multi-founder synchronization or production readiness.

## 7. Explicit non-claims

Studio must not claim:
- that an issue created is an agent started;
- that an assigned role is executing;
- that a QA/reviewer comment is an independent pass;
- that a pull-request URL is a product preview;
- that placeholder zero usage means zero tokens or zero cost;
- that local model settings qualify the canonical worker;
- that one local Studio instance represents both founders;
- that a feature is complete before integration into its designated parent and verification.

