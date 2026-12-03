# Mandatory Git Branch Management & Zero Unmerged Branch Policy

Founder directive — 30 November 2026. Mandatory for every AppsWorld repository, contributor, AI tool, agent, scheduled worker and development task. The canonical copy is https://github.com/appsworld2027/parent-plus-ai-org/blob/main/BRANCH_MANAGEMENT.md; this repository carries an offline copy. Read it at task start and again before completion. This rule applies alongside repository-specific protected paths, required checks/reviews, explicit release approval, data safety and platform permissions. It grants no extra deployment, branch deletion, force-push or security-bypass authority.

## AI tool branch names and limits

Use the case-sensitive prefix `chatgpt` for ChatGPT, `Gemini` for Gemini, and `Claude` for Claude. Every AI work branch must follow the prefix with a hyphen and a short, descriptive purpose, such as `chatgpt-branch-consolidation`, `Gemini-pilot-review`, or `Claude-workflow-fix`. Reuse an existing branch when its scope matches and avoid parallel branches for the same work. Count every remote branch belonging to the tool, including legacy names and merged branches whose refs still exist.

Each tool may have at most three remote branches in each repository. Before creating a branch, refresh the remote inventory and check the tool's count. At three, reuse or consolidate a branch before creating another. Above three, pause all other branch work for that tool and first merge its outstanding branches into their recorded receiving branch, verify the merged changes, and reconcile the inventory to three or fewer before resuming. Retire verified merged branches under the branch preservation policy. Record the count and evidence in the integration register.

The repository-level GitHub Actions workflow at `.github/workflows/branch-policy.yml` enforces canonical tool branch naming and counts every remote branch ref (including merged refs) on pull requests and pushes to `main`. It fails closed when any tool exceeds three refs. The workflow is an audit/gate only; it never deletes branches. Record retirements and exact comparison evidence in `docs/product/BRANCH_INTEGRATION_REGISTER.md`.

## 1. Core principle

Whenever you create or open a working branch for a task, you own integration into its designated parent/base. A task is NOT complete merely because code is written, tests pass on the feature branch, changes are committed/pushed, a PR exists, the parent was merged INTO the feature branch or the PR is awaiting approval/merge. The intended changes must be integrated into the parent and verified. Do not transfer integration housekeeping to the founder.

## 2. Parent identification

Before creating a branch, fetch the current remote and record its immediate parent, starting SHA, scope/purpose and intended integration destination in a task register (durable issue, PR or checkpoint). Do not assume main. For nested branches integrate child into immediate parent, then parent into its own parent recursively until the authorized intended integration destination is reached. A held integration/release branch is not promotion authority: document any remaining chain and keep the overarching task incomplete if its required destination has not been reached. Purpose-scoped work whose designated endpoint is an existing integration branch does not authorize shipping unrelated held work to main.

## 3. Mandatory integration workflow

1. **Inspect:** fetch latest remote refs; inspect all commits and complete diff against designated parent, added/changed/deleted files, clean/uncommitted working tree and other contributors' commits. Preserve meaningful code/fixes even in failing or inactive branches. For hosted connector-only edits (no local checkout), verify remote branch and exact diff; report local working-tree checks as not applicable, not performed.
2. **Synchronize:** incorporate latest parent changes using approved Git strategy. Do not force-push shared branches, overwrite contributor work, remove commits to simplify integration or blindly resolve conflicts. Recheck current remote tips before merging; review new divergence.
3. **Review and resolve:** review every commit and important change; understand both implementations; preserve valid functionality; examine architecture, dependencies, migrations, APIs, workflows and configs; check regressions. Investigate failing tests before discarding anything. Preserve and document conflict resolutions.
4. **Test before merge:** relevant unit, integration, end-to-end, lint, type checks, build and CI; validate compatibility with parent. Explicitly document not-applicable/unrun checks; compare any claimed pre-existing failure against parent with evidence. Do not silently ignore failures. Never bypass required CI, reviews, branch protection or approvals.
5. **Merge INTO parent:** create/update PR from working branch to designated immediate parent. Review intended exact head and target; use approved merge strategy. Synchronizing parent INTO feature is not integration. Respect required checks/reviews and platform rules.
6. **Verify after merge:** independently check PR actually merged; current remote parent contains intended changes; no meaningful commits/code lost; no unrelated overwrites; relevant tests rerun on integrated parent; nested branches reconciled. For squash/rebase verify merged PR and resulting file contents, not only ancestry. Record merge SHA, CI/run references and read-back. If parent advances concurrently, verify exact merge commit and current parent still contains intended changes.

## 4. Zero unmerged branch completion gate

Before each final report, reconcile every task branch created or used: **MERGED** (verified intended changes in designated parent), **ALREADY INTEGRATED** (verified no outstanding unique changes), or **BLOCKED** (document concrete issue and safe next action). A PR creation/passing feature-branch tests alone never qualifies. Task COMPLETED only when all task branches are merged or already integrated AND required post-merge verification passed. If any branch remains blocked/unintegrated or required checks are pending, report IN PROGRESS or BLOCKED. Never hide or claim completed merely to optimize reporting. Existing unrelated branches are not silently adopted/deleted; reconcile them separately with evidence.

## 5. Branch preservation policy

Never delete a branch without explicit founder authorization. Never discard an old/inactive/failing branch, close or abandon a PR without reviewing commits and preserving meaningful changes, or use branch cleanup as surrogate integration. Preserve important code, fixes, history and implementation decisions. Branch deletion and integration are separate. No force-push or bypass of requirements.

## 6. Mandatory branch integration register

Keep the durable register updated from task start through verification, including every branch created/used, parent, starting SHA, scope, intended integration destination, PR, review, validation, merge and post-merge evidence. Do not store secrets. Example (illustrative, not evidence):

| Branch | Parent branch | Purpose / start SHA | PR | Code reviewed | Tests before / after | Integration status / merge SHA |
| --- | --- | --- | --- | --- | --- | --- |
| feature-A | main | scope / SHA | link | yes/no | run links | MERGED / SHA |
| feature-B | feature-A | scope / SHA | link | yes/no | run links | BLOCKED / reason |

Before merging record proposed PR, expected head and pre-merge evidence. After merging write back the actual merge SHA, resulting parent evidence, post-merge checks and verified state in a durable task issue/PR/checkpoint. Do not assert a merge before it happens. The PR checklist supports pre-merge review; the final gate is necessarily a post-merge reconciliation.

## 7. Mandatory completion report

Report: (1) number of branches created/used; (2) successfully merged/already integrated count; (3) receiving parent for each; (4) PR links and merge commits; (5) conflicts and resolutions (or none); (6) tests before/after and any unrun scope; (7) outstanding branches/unresolved changes; (8) verified presence of intended changes in remote parent. Status **COMPLETED**, **IN PROGRESS** or **BLOCKED** only as defined above; explanation and actionable next step for blockers. Independently verify the Zero Unmerged Branch Gate before final completion.

No exceptions for model, tool, platform or contributor. Use authorized methods and escalate only concrete enforced blockers. This is a governance requirement, not a claim that GitHub can technologically enforce every external agent's final report. Keep existing GitHub checks and protections intact.
