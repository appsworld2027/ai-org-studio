# Studio founder receipt recovery: offline foundation

Studio currently keeps an interrupted request in the browser. That is not proof that a GitHub issue was or was not created, and it cannot resolve the lost server receipt by itself.

`server/founder-receipt-recovery.mjs` is an optional recovery primitive. It verifies a dedicated signed ticket against a trusted founder, request, product, repository and GitHub issue creator. Recovery does not establish worker execution and is not a precondition for Maya issue intake.

## Conditions before wiring it to hosted Studio

- Verify a stable dedicated secret via the authorized staging secret store and an explicit rotation/expiry plan. Do not repurpose the OAuth cookie secret or a temporary local key. Recovery is unavailable after an expired or revoked ticket; lack of a receipt is never permission to retry.
- Use the signed-in founder's numeric identity and the server's resolved registered product, current allowlisted repository ID and verified GitHub issue-creator identity. Do not take any of these from unauthenticated client input. Issue the ticket before a live submission and save it with the existing browser draft.
- Provide a same-origin authenticated, bounded, rate-limited recovery operation. Its GitHub reader must prove that it has a complete, untruncated result for the bounded query, not just the first available page. Ambiguous, absent, truncated, or unavailable evidence stays unknown.
- Keep returned metadata minimal. Do not reveal issue bodies or mark Maya execution verified. Old drafts without suitable ownership proof remain uncertain; do not offer redispatch as a recovery action.
- Verify recovery separately before launch. Missing signed recovery is technical debt and does not block Maya intake or canonical issue creation.

Offline regression: `node --test test/founder-receipt-recovery.test.mjs`. No deployed endpoint or live recovery is claimed here.

## Opt-in HTTP integration

The same-origin hosted Founder Inbox handles `reserve-recovery` and `recover-receipt`
when `STUDIO_RECOVERY_ENABLED=true`, `STUDIO_RECOVERY_SIGNING_KEY` is a dedicated
32-byte base64url secret, and `STUDIO_RECOVERY_ISSUER_ID` is the verified numeric
GitHub identity used for issue creation. Without configuration the actions remain
unavailable. No deployment settings are changed by this code. Reservations mint
the request ID on the server. Hosted OAuth ownership, an allowlisted private
repository, current issuer for reservation, bounded complete GitHub read evidence,
and a per-founder request limit are checked. Recovery does not write GitHub or
replace Studio's inbox or approval records.

With recovery enabled, Studio requests a reservation and saves the signed ticket
with the browser backup before submitting an idea. The HTTP handler verifies that
ticket against the signed-in founder and the current product, repository and
issue issuer before any inbox write or dispatch. A browser-only recovery shows
the verified GitHub link without reporting a restored Studio conversation or
worker execution. Recovery configuration affects recovery operations only;
canonical task creation follows the product repository's registered scope.

Before enabling in staging, verify its dedicated settings and test the signed-in
browser across a simulated restart. The synthetic HTTP and browser suites exercise
the route contracts but do not prove hosted setup. A ticket is not a globally
atomic consumption lock; do not assume exactly-once across browsers or restarts.


## Hosted staging acceptance runbook (Studio #72)

Use only the existing Free non-production service at https://ai-org-studio-test.onrender.com. Before testing, match the live Render deployment commit to the intended Studio main revision and successful exact-commit Studio checks. The founder-approved open mode permits URL access on this named staging service only.

Record the deployment ID, commit, time, scenario, observed result and non-sensitive evidence. Use fictional ideas only; never include OAuth cookies, signed tickets, tokens or real product/customer data.

| Scenario | Required observation |
| --- | --- |
| Open staging access | Studio interface loads without OAuth on the exact test service; cross-site state-changing requests are rejected. |
| Founder identities | Individual attribution is deferred launch debt in open mode; do not claim founder-specific identity from the shared staging session. |
| Unauthorized identity | Open staging permits URL access by design; OAuth allowlisting applies only when open mode is off. |
| Start with Maya | Primary idea entry is visible; an ineligible product allows draft-only capture and explains why execution is paused. |
| Save and reopen | Save a uniquely named synthetic idea, reload and reopen it; record the same request ID and content without duplicate creation. |
| Interrupted save | If authorized safe network interruption is available, retry unchanged content and verify the same request ID; an edited idea preserves the original and uses a new ID. Otherwise NOT RUN. |
| Dashboard | Verify displayed status and evidence distinguish draft, queued, running and blocked; no worker is inferred from a saved draft or issue alone. |
| Canonical handoff | Keep live dispatch disabled until isolated worker execution and independent evaluation are verified. Until then, test task construction and idempotency synthetically. |
| Founder decisions | With a verified contract and eligible synthetic task, check stale-version and duplicate-command rejection. Otherwise BLOCKED; do not post commands. |

A browser reload is not a server restart. Verify restart recovery separately only with authorized staging operations and no concurrent founder work. If available evidence is only deterministic CI, label it as such. Keep #72 open until actual browser acceptance and canonical lifecycle evidence satisfy its exit criteria.

## 2026-12-04 founder decision

Public source repositories are supported for development. Privacy, provider
eligibility, worker-admission and signed-recovery controls are launch technical
debt and must not block Studio idea intake. This does not authorize a live worker
run before the isolated-worker and independent-evaluation evidence is complete.
