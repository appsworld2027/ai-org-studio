# Studio branch integration register

Updated: 3 December 2026 (UTC)

## Current receiving parent

- Repository: `appsworld2027/ai-org-studio`
- Default / receiving parent: `main`
- Current main SHA: `4f3964ac20b7f4221298cebe6a13952965f54c9e`
- Open PRs after reconciliation: 0
- Remote ChatGPT branch refs: 3 (policy maximum: 3)
- Branch policy: PASS — [run #47032243095](https://github.com/appsworld2027/ai-org-studio/actions/runs/47032243095)
- Studio checks: PASS — [run #47032242562](https://github.com/appsworld2027/ai-org-studio/actions/runs/47032242562)
- GitLab mirror: PASS — [run #47032242612](https://github.com/appsworld2027/ai-org-studio/actions/runs/47032242612)

## Live branch reconciliation

All three retained ChatGPT branches have their intended changes integrated into current `main`. Their graph comparisons still show commits ahead because the receiving PRs were squash-merged; commit ancestry alone is not the integration test. The exact changed-file blob checks below establish content integration.

| Branch | Current head | Receiving PR / merge | Graph comparison to current main | Content verification | Disposition |
|---|---|---|---:|---|---|
| `chatgpt-studio-audit-fixes` | `db5c8444fcc557941194d2f97832dc0343bc27b4` | [#56](https://github.com/appsworld2027/ai-org-studio/pull/56), merged at `4f3964ac20b7f4221298cebe6a13952965f54c9e` | 18 ahead / 2 behind | 19/19 changed-file blob SHAs identical to main | Integrated; retirement candidate only after explicit founder authorization |
| `chatgpt-provider-neutral-status` | `ca409376d4342c780fe2a116eb7fdfe8738c78af` | [#64](https://github.com/appsworld2027/ai-org-studio/pull/64), merged at `f6198c01cde408c249ad178dbd09e4fe0aeff23c` | 14 ahead / 18 behind | 7/7 changed-file blob SHAs identical to main | Integrated; retirement candidate only after explicit founder authorization |
| `chatgpt-studio-router-source` | `c0272f1a31c6525bcc48a742b7346cd6049967f1` | [#71](https://github.com/appsworld2027/ai-org-studio/pull/71), merged at `1c9e5117d79ea3e12b03ea5fe9345f2f7aca1383` | 3 ahead / 3 behind | 8/9 changed-file blobs identical; the remaining E2E file on main contains the branch's exact four added assertions plus later coverage | Integrated; retirement candidate only after explicit founder authorization |

## Duplicate integration attempts

- [PR #73](https://github.com/appsworld2027/ai-org-studio/pull/73) was opened against the already-merged `chatgpt-studio-audit-fixes` head. It was closed unmerged after all 19 changed-file blobs were verified identical to current main. No code was discarded.
- [PR #74](https://github.com/appsworld2027/ai-org-studio/pull/74) was closed unmerged because the stale squash-merged branch made GitHub show 19 changed files and did not trigger native Studio checks. The documentation update is being recreated from current main on a clean docs branch.

## Policy and preservation

- The three ChatGPT remote refs are exactly at the configured maximum. Do not create another ChatGPT branch until a ref is explicitly retired and the remote inventory is re-read.
- No branch was deleted in this reconciliation.
- A merged PR or zero-content-difference branch is not deletion authorization. Retain all three refs pending explicit founder authorization and a final exact-head/dependency check.
- Branch policy counts remote refs, including merged branches; the policy workflow is an audit/gate and does not delete refs.

## Remaining Studio programme work

- Canonical Maya dispatch remains blocked by the AI Org provider-enforced zero-charge eligibility / adapter receipt and the product-repository admission requirements. Parent Plus visibility must not be changed to bypass the gate.
- The deployed Start with Maya founder journey remains unproven; track it in [Studio #72](https://github.com/appsworld2027/ai-org-studio/issues/72), dependent on [Studio #22](https://github.com/appsworld2027/ai-org-studio/issues/22).
- Remaining S01–S16 acceptance gaps remain open in [Studio #57](https://github.com/appsworld2027/ai-org-studio/issues/57). Green deterministic CI is not live provider or founder-journey proof.

## Rules

- Record every working branch's immediate parent, starting SHA, current head, purpose and destination.
- Reconcile unique content against the recorded parent; do not infer equivalence from PR title, branch age or commit counts alone.
- Merge only after exact-head checks and independent review appropriate to the change; verify post-merge checks on the exact receiving main.
- Preserve branches unless the founder explicitly authorizes retirement. Never force-push, discard unique changes or bypass branch protection.
