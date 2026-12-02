# Studio Feedback & Correction Workflow — Current Contract

**Version:** 2.0 (reconciled 1 December 2026)  
**Status:** Partially implemented; correction submission is intentionally paused.  
**Authority:** AI Org One Goal Master Charter and current Studio Product Contract.  
**Product:** `appsworld2027/ai-org-studio`

## Purpose

Studio should let founders inspect delivered work, open a verified product preview, understand independently verified quality evidence, provide feedback, and track a correction through the canonical AI Org worker.

Studio must not create a false sense of progress. A GitHub comment is not a correction task; a label is not an executing agent; a QA comment is not an independent pass; a PR URL is not a deployed preview.

## Current behavior

| Capability | Current state | Truthful behavior |
|---|---|---|
| Delivery list | Partial | Reads issues/PRs carrying delivery labels, including closed delivery records. |
| Preview | Implemented with a strict evidence rule | Show a preview link only for a successful HTTPS GitHub Preview deployment bound to the exact PR head. Show a PR link separately. |
| QA / review panel | Report-only | Comments are labelled “reported / unverified” until canonical exact-candidate receipts are available. |
| Accept / changes / discuss | Paused | Writes are disabled because Studio cannot yet prove canonical correction-task creation and worker activation. |
| Correction issue creation | Not implemented end-to-end | Do not claim Maya created or dispatched a fix task. |
| Agent tracking | Partial | Labels/comments may be shown as reported stages; they do not prove an agent is running. |
| Conflict detection | Heuristic only | Keyword matches are “potential conflicts” and require Maya/founder confirmation. |
| Usage | Not separately verified | No placeholder zero values. Aggregate usage is available in the Agents panel where receipts exist. |
| Garage recovery | Partial | Existing Garage persistence helps continuity; full multi-founder recovery is not proven. |

## Acceptance criteria and status

| ID | Acceptance condition | Status |
|---|---|---|
| AC-01 | Open delivered items appear in the review inbox | Partial — GitHub label-derived listing only |
| AC-02 | Founder preview opens a successful deployment for the exact candidate | Partial — deployment URL lookup implemented; live end-to-end preview not yet proven |
| AC-03 | QA and reviewer evidence is exact-candidate and independently attributable | Blocked — comments remain unverified reports |
| AC-04 | Feedback submission creates one canonical correction task with a durable receipt | Blocked — Studio writes intentionally paused |
| AC-05 | Attachments are safely scanned, linked and retained with the correction task | Not implemented |
| AC-06 | Maya produces a structured correction contract and deduplicates existing tasks | Not proven |
| AC-07 | Dev implementation is independently tested by Quinn and reviewed by Rex | Not proven through this Studio workflow |
| AC-08 | A successful exact-candidate preview is surfaced after all gates | Partial — preview must be present and verified |
| AC-09 | Founder acceptance is recorded without implying merge or release | Blocked — feedback writes paused |
| AC-10 | Contradictory feedback is detected and confirmed, not guessed | Partial — keyword heuristic only |
| AC-11 | Feedback, task, PR, QA and preview evidence survive restart | Partial — Garage exists; full workflow recovery unproven |
| AC-12 | Duplicate feedback does not create duplicate correction tasks | Not implemented end-to-end |
| AC-13 | Agent/model/stage/tool activity is shown from canonical receipts | Partial — roster and workflow evidence have attribution limits |
| AC-14 | Usage reports actual provider/model/tokens/cost or Unknown | Partial — aggregate usage only; per-feedback attribution unavailable |

## Non-negotiable implementation rules

1. Use only canonical AI Org task dispatch and its current free-only eligibility receipt. No subscription-backed or paid inference.
2. Feedback submission must be idempotent and bind to the delivery ID, product, actor, text/attachments, accepted contract and source candidate SHA.
3. Studio must display separate states: comment recorded, correction task created, worker started, implementation completed, QA passed, review passed, integrated, preview verified and founder accepted.
4. Only the authorized founder identity may submit an approval command. The current local Studio does not yet provide multi-founder identity, so approval actions stay disabled.
5. Never auto-merge or release from a feedback click. Integration must follow the recorded immediate-parent branch policy and required checks; public release requires separate authority.
6. Never infer QA/review pass from comment text or a role label. Require trusted receipts with exact candidate SHA and independent provenance.
7. Never display a GitHub PR page as the product preview.
8. Unknown usage remains Unknown; no fabricated zero tokens or zero cost.

## Next implementation milestone

After the canonical AI Org worker route and authorized product repository are independently qualified:
- connect a single idempotent correction-task submission to the canonical control plane;
- record the returned task/worker receipts;
- support actor-attributed feedback and attachment provenance;
- verify exact-candidate QA/review and preview;
- prove duplicate submission and restart recovery;
- then enable the founder actions.

Until that milestone is passed, Studio remains read/display-only for this feedback workflow.
