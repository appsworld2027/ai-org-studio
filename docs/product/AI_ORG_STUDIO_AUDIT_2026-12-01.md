# AI Org Studio — Deep Product & Engineering Audit

**Date:** 1 December 2026  
**Repository:** `appsworld2027/ai-org-studio`  
**Audit baseline:** main `6937ebfcaa4955dd365ef9252a3401ed08ced350`  
**Working branch:** `chatgpt-studio-audit-fixes`, parent `main`, start SHA `6937ebfcaa4955dd365ef9252a3401ed08ced350`  
**Scope:** product-goal alignment, current feature implementation, canonical AI Org integration, evidence integrity, tests and programme-policy compliance.

## Executive verdict

**Studio is a useful control-room foundation, not yet a complete founder operating product.** It has a functioning local app, GitHub-derived work board, product/prototype preview, task intake, worker-policy view, local helper, Garage and meaningful deterministic test coverage. The central missing proof is the live, trusted connection from founder action through canonical AI Org execution to independently verified founder-ready preview.

The current main CI run [46712125347](https://github.com/appsworld2027/ai-org-studio/actions/runs/46712125347) passed 219/219 Node tests and 36/36 browser checks. Browser E2E uses stand-in engines and a fake GitHub adapter; it does not prove real model calls, live worker dispatch, multi-founder operation or production release.

## Verified repository state before remediation

- Main SHA: `6937ebfcaa4955dd365ef9252a3401ed08ced350`.
- Open PRs: 0.
- Remote branches: `main` and `chatgpt-sync-branch-policy`.
- Existing branch `chatgpt-sync-branch-policy` is already integrated through PR #52; compare showed main includes its commit.
- Main is marked protected by the branch API. Direct branch-protection details were not readable by this integration (403); no bypass attempted.
- Latest main CI run #46712125347 succeeded; unit log: 219 passed, 0 failed; browser log: 36/36 passed.
- Repository is public. The previous feature contract incorrectly called it private.

## Findings and fixes applied in this branch

| ID | Severity | Finding | Remediation |
|---|---|---|---|
| A01 | Critical policy | Normal Studio UI/API exposed subscription-backed Claude/Codex engines despite current no-Codex/no-paid-agent programme rules. E2E also allowed environment variables to opt into real CLIs. | Added a hard runtime policy: legacy engines are available only to isolated test mode, never in production; normal Studio defaults to the free local helper; removed real-CLI E2E overrides. Added policy tests. |
| A02 | High | Feedback QA and review comments were parsed as PASS/APPROVE without verifying independent actor, exact candidate SHA or canonical receipt. | Comments now display only as unverified reports. |
| A03 | High | A GitHub PR URL was returned and labelled as a product preview. | Preview URL now comes only from a successful HTTPS Preview deployment attached to the exact PR head; PR link is separate. |
| A04 | High | Feedback actions were shown although the server disabled writes; the old environment flag could re-enable a comment-only path that did not create a fix task. | Server now fails closed unconditionally; detail response and UI explain that canonical correction-task dispatch is not verified. |
| A05 | High | Feedback approval message promised merge to main, contrary to the immediate-parent branch policy and separate release authority. | Wording now says founder approval does not itself merge or release. |
| A06 | Medium | Feedback usage returned fake `TBD` models and zero tokens/cost. | Placeholder rows removed; usage remains unavailable/Unknown. |
| A07 | Medium | “All deliveries” queried only open issues/PRs. | Delivery read now includes closed records; inbox remains open-only. |
| A08 | Medium | Conflict detection was a simple keyword heuristic but UI called it a detected conflict. | UI and API now label these as potential, unverified conflicts. |
| A09 | High | Root feature contract and compliance guide still described founder-approved Claude/Codex subscriptions, paid-plan use and “never merge to main”; stale feedback contract described Codex/Claude Opus assignments. | Reconciled product, feedback and compliance contracts to the current Master Charter and zero-unmerged policy. |
| A10 | Medium | Manifest required founder approval before every merge, conflicting with no routine task approvals. | Updated approval rule to reserve founder authority for material strategy, spend, destructive/privacy/security risk and general-user release; retained `autoMerge:false`. |
| A11 | Medium | Apps dialog implied every AI/agent could use local connectors. | Clarified that the connectors are for the Studio local helper and do not authorize the canonical worker. |
| A12 | High | Main dashboard keyed previews by branch, accepted any successful deployment environment, and treated a checked backlog box as shipped. Founder activity feed also said “You approved” without identity proof. | Preview now requires a successful HTTPS Preview deployment bound to the exact PR head SHA; dashboard uses SHA keys; backlog completion is reported separately and not counted as verified completion; command feed reports the GitHub actor rather than assuming the founder. |

## Feature coverage against S01–S16

| Requirement | Audit result |
|---|---|
| S01 Home/dashboard | Partial — dashboard exists within Agents; not a complete cross-product home. |
| S02 Product overview | Partial — product picker and preview exist; local registry is not shared. |
| S03 Journey tracker | Partial — GitHub label/issue-derived stages; execution must be distinguished from assignment. |
| S04 Strategy | Not implemented in Studio; ChatGPT founder conversation remains primary. |
| S05 Decision inbox | Partial — local intake exists; canonical dispatch is held. |
| S06 Test/preview | Partial — frames exist; only exact successful Preview deployment qualifies. |
| S07 Feedback | Blocked — read/display only until canonical correction dispatch and receipts are integrated. |
| S08 Roles/lanes | Partial — roster/labels exist; actual 11-role and two-lane behavior not proven here. |
| S09 Quality | Partial — workflow runs visible; exact-candidate independent receipts are not consistently surfaced. |
| S10 Release health | Partial — run/deployment visibility; rollback/disable proof incomplete. |
| S11 Resources | Partial — aggregate usage where present; billing and per-feedback usage not established. |
| S12 Continuity | Partial — Garage exists; fresh-session and cross-founder recovery unproven. |
| S13 Notifications | Missing — polling/badges only. |
| S14 Shared founder view | Missing — no distinct Ankit/Manu identity and attribution. |
| S15 Trust labels | Partial — some unverified states shown; must be consistent across all panels. |
| S16 Multi-product trends | Missing — selector only; current canonical dispatch allowlist is limited. |

## Critical integration boundary

The canonical worker eligibility view correctly remains fail-closed. A local key or model choice is not a provider-enforced zero-charge receipt. Studio task creation is not proof that a worker started. The Parent Plus public repository does not meet the private-repository dispatch gate. This audit deliberately did not weaken the gate, change repository visibility, enable paid/subscription routes, or trigger a live worker.

## Remaining work (not silently claimed complete)

1. Complete AI Org free-worker eligibility and actual adapter qualification; then consume the trusted receipt in Studio.
2. Authorize an eligible product repository and prove one idempotent Studio → canonical AI Org task → worker receipt → exact candidate artifact lifecycle.
3. Complete feedback-to-correction task creation, actor attribution, duplicate prevention, attachments, QA/review receipts and restart recovery.
4. Build authenticated multi-founder shared decisions and view; do not infer identity from a shared key.
5. Add notifications, release health/rollback proof and multi-product trends only where they materially improve founder outcomes.
6. Review the local helper's OS-level command isolation and tunnel exposure as tracked security debt before any hosted/multi-user offering.

## Verification limitations

This audit is source- and hosted-CI-based. It did not use Codex, ChatGPT Work, paid model inference, production data, production credentials or live Parent Plus product writes. The GitHub branch-protection endpoint returned 403, so its detailed rule configuration is Unknown. No local Cloud Shell or interactive Chrome session was used. No new live AI Org worker was started. Test and merge results will be updated only after the branch CI and post-merge verification complete.
