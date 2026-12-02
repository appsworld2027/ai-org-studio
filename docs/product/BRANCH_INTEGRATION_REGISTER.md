# Studio branch integration register

Updated: 2 December 2026 (UTC)

Remote branch refs are counted even when their PRs are merged.

## Repository state at task start

- Repository: `appsworld2027/ai-org-studio`
- Default / receiving parent: `main`
- Main starting SHA: `6b5b73afe667fb92cac93d6594b1fcc17ceac03b`
- Remote ChatGPT branch refs observed: 4 (policy maximum: 3)
- Open PRs at task start: 0
- Working branch: `chatgpt-studio-audit-fixes`
- Parent: `main`
- Starting SHA after a verified fast-forward to the parent: `6b5b73afe667fb92cac93d6594b1fcc17ceac03b`
- Purpose: consolidate Studio audit remediation, preview evidence correctness, backlog visibility and branch-policy enforcement.
- Intended destination: `main`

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
| Tests before merge | Studio unit + browser CI on the PR head | Pending |
| Independent review | Exact diff and acceptance checks | Pending |
| Merge into parent | PR merged to `main` | Pending |
| Post-merge verification | Remote `main` contains changes and CI passes | Pending |
| Branch count | No more than three ChatGPT remote refs | Blocked until retirement confirmation and inventory read-back |

## Rules

- Do not create another ChatGPT branch in this repository while the count exceeds three.
- Do not delete a branch unless its PR is merged and the branch compares as zero commits ahead of the receiving parent.
- Keep the active remediation branch until its PR is merged and post-merge verification is complete.
- A PR, passing feature-branch tests or a merged commit alone does not complete the task; reconcile the remote branch register and post-merge checks.
