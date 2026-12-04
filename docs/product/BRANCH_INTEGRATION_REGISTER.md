# Studio branch integration register

Updated: 4 December 2026 (UTC)

## Studio audit integration

| Working branch | Parent | Starting SHA | Integration evidence |
|---|---|---|---|
| `gemini/studio-audit-remediation` | `main` | `ab323bd077691c9c39343ca66e0713eacdaec220` | [PR #93](https://github.com/appsworld2027/ai-org-studio/pull/93) was synced with `444985979dabfec068ef37d0231276f2690558a7` without conflicts. Review found a correction-task request rejected by the real adapter. The revised path tests the adapter contract, retries and the Studio HTTP endpoint. GitHub checks the exact PR head. |
| `chatgpt-enable-autonomous-verified-release` | `main` | See [PR #96](https://github.com/appsworld2027/ai-org-studio/pull/96) | Merge `63d2aaf3d92bfc7fdc93bcff544ffb4cef7b2417` matched the branch tip's tree. After checks passed, GitHub renamed the branch to `Delete/chatgpt-enable-autonomous-verified-release` at `b74f1cd9486dd32d2e09f8363f1b30073b85fdee`. [GitLab mirror](https://github.com/appsworld2027/ai-org-studio/actions/runs/47386367731) passed. |

## Previous reconciliation snapshot

- Repository: `appsworld2027/ai-org-studio`
- Default / receiving parent: `main`
- Current main SHA: `29e796d03e2a87a090e3951118607eedc64f564e`
- Open PRs: 1 unrelated Gemini audit PR, [#93](https://github.com/appsworld2027/ai-org-studio/pull/93)
- Remote `chatgpt-*` branch refs: 1 (`chatgpt-unblock-founder-inbox-dispatch`)
- Retired refs renamed under `Delete/`: 2; none deleted
- Main checks: Studio [run #47313062897](https://github.com/appsworld2027/ai-org-studio/actions/runs/47313062897) in progress at last check; branch policy [run #47313063397](https://github.com/appsworld2027/ai-org-studio/actions/runs/47313063397) passed; mirror [run #47313062927](https://github.com/appsworld2027/ai-org-studio/actions/runs/47313062927) passed

## Historical branch reconciliation

| Branch | Current head | Receiving PR / merge | Graph comparison to current main | Content verification | Disposition |
|---|---|---|---:|---|---|
| `chatgpt-public-repo-dispatch` → `Delete/chatgpt-public-repo-dispatch` | `5b87609a2df9cbe1fc65ee688069ea29477eb451` | [#94](https://github.com/appsworld2027/ai-org-studio/pull/94), merged at `e66fcda4cfa3192283528e69ed1265efae8750d3` | N/A | Required checks passed on merge | Renamed after verification; preserved |
| `chatgpt-studio-private-intake-guard` → `Delete/chatgpt-studio-private-intake-guard` | `692a108096330168b533d46ffa86d84829dc4ac2` | [#95](https://github.com/appsworld2027/ai-org-studio/pull/95), merged at `29e796d03e2a87a090e3951118607eedc64f564e` | N/A | Required checks passed on merge | Renamed after verification; preserved |

## Duplicate integration attempts

- [PR #73](https://github.com/appsworld2027/ai-org-studio/pull/73) was opened against the already-merged `chatgpt-studio-audit-fixes` head. It was closed unmerged after all 19 changed-file blobs were verified identical to current main. No code was discarded.
- [PR #74](https://github.com/appsworld2027/ai-org-studio/pull/74) was closed unmerged because the stale squash-merged branch made GitHub show 19 changed files and did not trigger native Studio checks. The documentation update is being recreated from current main on a clean docs branch.

## Current Maya unblock branch

| Branch | Parent | Current batch start | Integrated parent SHA | Purpose | PR / status |
|---|---|---|---|---|---|
| `chatgpt-unblock-founder-inbox-dispatch` | `main` | `9e65216329718ca997d1abf5c42fc96b9c55984b` | `29e796d03e2a87a090e3951118607eedc64f564e` | Remove Studio-only worker and private-repo admission blocks while preserving truthful execution status | In progress; local merge commit `803e596`; `npm test` 312/312 passed |

- Current `chatgpt-*` count is 1; both eligible merged task branches were renamed under `Delete/` after successful PR checks and verified to retain their exact heads.
- `Delete/` refs are retired. Do not branch from them or commit to them.
- The open PR #93 is unrelated and was not adopted.

## Remaining Studio programme work

- Studio now queues founder Maya tasks to the registered public product repo without the private-repo, signed-receipt or Studio-side provider-admission prerequisites. Canonical live worker response is not yet verified.
- The deployed Start with Maya founder journey remains unproven; track it in [Studio #72](https://github.com/appsworld2027/ai-org-studio/issues/72), dependent on [Studio #22](https://github.com/appsworld2027/ai-org-studio/issues/22).
- Remaining S01–S16 acceptance gaps remain open in [Studio #57](https://github.com/appsworld2027/ai-org-studio/issues/57). Green deterministic CI is not live provider or founder-journey proof.

## Rules

- Record every working branch's immediate parent, starting SHA, current head, purpose and destination.
- Reconcile unique content against the recorded parent; do not infer equivalence from PR title, branch age or commit counts alone.
- Merge only after exact-head checks and independent review appropriate to the change; verify post-merge checks on the exact receiving main.
- Preserve branches unless the founder explicitly authorizes retirement. Never force-push, discard unique changes or bypass branch protection.
