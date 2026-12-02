# Studio branch integration register

Updated: 2 December 2026 (UTC)

Remote branch refs are counted even when their PRs are merged.

## Repository state at task start

- Repository: `appsworld2027/ai-org-studio`
- Default / receiving parent: `main`
- Main starting SHA: `6b5b73afe667fb92cac93d6594b1fcc17ceac03b`
- Remote ChatGPT branch refs observed: 4 (policy maximum: 3)
- Open PRs at task start: 0
- Remediation PR: [#56](https://github.com/appsworld2027/ai-org-studio/pull/56)
- Remaining Studio acceptance umbrella: [Issue #57](https://github.com/appsworld2027/ai-org-studio/issues/57)
- Cross-repository branch-policy reconciliation: [AI Org Issue #272](https://github.com/appsworld2027/parent-plus-ai-org/issues/272)
- Working branch: `chatgpt-studio-audit-fixes`
- Parent: `main`
- Starting SHA after a verified fast-forward to the parent: `6b5b73afe667fb92cac93d6594b1fcc17ceac03b`
- Purpose: consolidate Studio audit remediation, preview evidence correctness, backlog visibility and branch-policy enforcement.
- Intended destination: `main`
- Last code/test-validated remediation head: `5bb1851b6ae7453b3fdc58f71e7c239165226e17`
- PR #56 may have a later documentation-only head; use the live PR head SHA for merge verification.

## Existing branch reconciliation

| Branch | Prior PR | Head SHA at audit | Comparison to main | Status |
|---|---:|---|---|---|
| `chatgpt-studio-audit-fixes` | #53 | `0bd20ba22c8c13cc3f395df3c60df85f1f3c4216` before fast-forward | 0 ahead / 4 behind | Reused as the remediation branch; fast-forwarded to main SHA above |
| `chatgpt-studio-model-switch` | #55 | `f300696ef87b35bc3485c77f1efa75f75ab0f496` | 0 ahead / 1 behind | PR merged; no unique commits; retirement authorized and awaiting BrowserPair confirmation |
| `chatgpt-studio-quality-test` | #54 | `210341101ec0471c9146397dcb1c2ddf5cee7b87` | 0 ahead / 72 behind | PR merged; no unique commits; retirement authorized and awaiting BrowserPair confirmation |
| `chatgpt-sync-branch-policy` | #52 | `c68984002f514614c84bd28ec5ae5a3671814f0b` | 0 ahead / 74 behind | PR merged; no unique commits; retirement authorized and awaiting BrowserPair confirmation |

The three retirement candidates were compared against `main` immediately before requesting deletion. Each comparison returned `ahead_by = 0`; each corresponding PR reports a non-null `merged_at`. The browser task is paused at the platform's explicit destructive-action confirmation. No branch deletion is claimed until the remote inventory confirms it.

## Remediation branch completion gate

| Gate | Required evidence | Status |
|---|---|---|
| Parent recorded | `main` and exact starting SHA above | Passed |
| Work scope consolidated | One existing branch reused; no additional ChatGPT branch created | Passed |
| Tests before merge | Studio unit + browser CI on exact code head `887e6ae` | Passed: 247/247 unit tests; 37/37 browser checks; ST-07 and ST-41 passed; no browser errors (run #46808182550) |
| Independent review | Exact diff and acceptance checks | Pending final review of PR #56 |
| Merge into parent | PR #56 merged to `main` | Pending |
| Post-merge verification | Remote `main` contains changes and CI passes | Pending |
| Branch count | No more than three ChatGPT remote refs | Blocked: policy run #46802672880 correctly found four refs; three merged refs are awaiting BrowserPair confirmation |

## Current CI evidence

- Studio checks: [run #46808182550](https://github.com/appsworld2027/ai-org-studio/actions/runs/46808182550) — 247/247 unit tests and 37/37 browser E2E checks passed; ST-07 and ST-41 passed; no browser errors.
- Branch policy: [run #46808182540](https://github.com/appsworld2027/ai-org-studio/actions/runs/46808182540) — failed as intended because four ChatGPT remote refs remain (maximum three).
- GitLab mirror: [run #46808177607](https://github.com/appsworld2027/ai-org-studio/actions/runs/46808177607) — succeeded.
- S03 implementation: merged PRs are shown as `merged_unverified` unless exact merge SHA checks pass and the configured intended parent matches; see the decision log.

## Rules

- Do not create another ChatGPT branch in this repository while the count exceeds three.
- Do not delete a branch unless its PR is merged and the branch compares as zero commits ahead of the receiving parent.
- Keep the active remediation branch until its PR is merged and post-merge verification is complete.
- A PR, passing feature-branch tests or a merged commit alone does not complete the task; reconcile the remote branch register and post-merge checks.


## Latest remote reconciliation — 2 December 2026

This inventory supersedes the earlier task-start snapshot above. It was read from the live GitHub remote before this update. No remote branch was deleted.

| Branch | Head SHA | Comparison to current main `e251d7d6d5e6943d7dcc1998de72ac34627eb52d` | State / action |
|---|---|---:|---|
| `main` | `e251d7d6d5e6943d7dcc1998de72ac34627eb52d` | receiving parent | Current main; Studio checks #46934554699 and GitLab mirror #46934554737 succeeded |
| `Gemini-studio-p0-execution` | `6cf531cee872cf7458cea90112ab3bb1208cd124` | merged via PR #65; merge SHA is current main | Integrated; branch retained, not deleted |
| `chatgpt-full-studio-render` | `dc32255da2fa27a1ef1cc0cbb9199b3080dc257b` | 7 ahead / 8 behind | Unmerged idea-intake and draft-preservation changes; must be reviewed and integrated |
| `chatgpt-provider-neutral-status` | `ca409376d4342c780fe2a116eb7fdfe8738c78af` | 14 ahead / 9 behind | Unmerged hosted-test/pilot-correlation changes; review scope before integration |
| `chatgpt-studio-audit-fixes` | `a157be38a02334a152260177f0d0f997082ae6cb` | 16 ahead / 15 behind | PR #56 open; preview trust, backlog, branch governance and status fixes |

- Current remote ChatGPT refs: **3** (policy maximum: 3). No new ChatGPT branch may be created until a ref is integrated and the count is rechecked.
- Current remote Gemini refs: **1**; that branch is already integrated by PR #65 and is retained because no deletion is authorized in this task.
- PR #56 exact-head Studio checks #46808367334 previously passed 247/247 unit tests and 37/37 browser E2E checks. Its branch-policy run #46808367252 is historical and failed on the then-current count of four ChatGPT refs. The live count is now three; rerun the policy check before merging.
- All existing branch refs are preserved. Any future retirement requires a fresh zero-ahead comparison against the recorded parent and explicit founder authorization.
