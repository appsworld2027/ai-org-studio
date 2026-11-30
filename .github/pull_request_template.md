# Pull request

Describe the change, scope, risk, validation and evidence.

## Mandatory branch integration register — Zero Unmerged Branch Policy

Read [BRANCH_MANAGEMENT.md](../BRANCH_MANAGEMENT.md). Fill before merge; record actual merge and parent verification in the durable task checkpoint after merge.

- Immediate parent/base and its starting SHA:
- Purpose/scope and ultimate authorized integration destination:
- Exact reviewed head SHA, full diff reviewed (including others' commits), latest parent synchronized:
- Conflicts and resolutions (or none):
- Pre-merge checks and evidence links (explain unrun/not-applicable):
- Required checks/reviews and protection satisfied:
- Task register (include every created/used branch):

| Branch | Parent | PR | Code reviewed | Tests before/after | Integration state / merge SHA |
| --- | --- | --- | --- | --- | --- |
| | | | | | IN PROGRESS |

Post-merge: verify actual merged PR, remote parent contents, merge SHA and parent checks; record results and reconcile all task branches. No COMPLETED report while outstanding changes or verification remain. Do not delete a branch without explicit founder authorization.
