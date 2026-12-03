# Studio founder receipt recovery: offline foundation

Studio currently keeps an interrupted request in the browser. That is not proof that a GitHub issue was or was not created, and it cannot resolve the lost server receipt by itself.

`server/founder-receipt-recovery.mjs` is the tested recovery primitive behind the disabled-by-default integration below. It verifies a dedicated signed ticket against a trusted founder, request, product, repository and GitHub issue creator. On the exact current private repository, a unique matching issue yields only its number and link; it never marks execution verified, reads conversation contents into the UI, or dispatches again.

## Conditions before wiring it to hosted Studio

- Verify a stable dedicated secret via the authorized staging secret store and an explicit rotation/expiry plan. Do not repurpose the OAuth cookie secret or a temporary local key. Recovery is unavailable after an expired or revoked ticket; lack of a receipt is never permission to retry.
- Use the signed-in founder's numeric identity and the server's resolved registered product, current allowlisted repository ID and verified GitHub issue-creator identity. Do not take any of these from unauthenticated client input. Issue the ticket before a live submission and save it with the existing browser draft.
- Provide a same-origin authenticated, bounded, rate-limited recovery operation. Its GitHub reader must prove that it has a complete, untruncated result for the bounded query, not just the first available page. Ambiguous, absent, truncated, or unavailable evidence stays unknown.
- Keep returned metadata minimal. Do not reveal issue bodies or mark Maya execution verified. Old drafts without suitable ownership proof remain uncertain; do not offer redispatch as a recovery action.
- Use a signed-in staging test to prove persistence across a server restart, ownership isolation, and zero duplicate dispatch. Keep the existing provider, repository and execution gates in place.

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
worker execution. In hosted sign-in mode, missing or invalid recovery configuration blocks dispatch and founder approval/revision commands (HTTP 423); draft-only capture and existing conversation reads remain available. Outside hosted sign-in mode, the existing non-hosted behavior is unchanged.

Before enabling in staging, verify its dedicated settings and test the signed-in
browser across a simulated restart. The synthetic HTTP and browser suites exercise
the route contracts but do not prove hosted setup. A ticket is not a globally
atomic consumption lock; do not assume exactly-once across browsers or restarts.


## Hosted staging acceptance runbook (Studio #72)

Use only the existing Free non-production service at https://ai-org-studio-test.onrender.com. Before testing, match the live Render deployment commit to the intended Studio main revision and successful exact-commit Studio checks. Do not change provider admission, repository visibility, production settings or credentials to make a test pass.

Record the deployment ID, commit, time, scenario, observed result and non-sensitive evidence. Use fictional ideas only; never include OAuth cookies, signed tickets, tokens or real product/customer data.

| Scenario | Required observation |
| --- | --- |
| Signed-out access | Sign-in is offered; private operations are not accessible without authentication. |
| Founder A and founder B | Each founder independently signs in with their authorized GitHub identity, sees the intended account and can access the founder interface. Do not substitute the automation identity or claim both identities from one login. |
| Unauthorized identity | A non-allowlisted test identity is denied if an authorized test identity is available; otherwise NOT RUN. |
| Start with Maya | Primary idea entry is visible; an ineligible product allows draft-only capture and explains why execution is paused. |
| Save and reopen | Save a uniquely named synthetic idea, reload and reopen it; record the same request ID and content without duplicate creation. |
| Interrupted save | If authorized safe network interruption is available, retry unchanged content and verify the same request ID; an edited idea preserves the original and uses a new ID. Otherwise NOT RUN. |
| Dashboard | Verify displayed status and evidence distinguish draft, queued, running and blocked; no worker is inferred from a saved draft or issue alone. |
| Canonical handoff | Only when private-repository admission, current provider/adapter eligibility and signed recovery prerequisites are independently satisfied: record the exact issue, request ID and workflow receipt, and verify no duplicate on recovery. Otherwise BLOCKED; do not submit a live task. |
| Founder decisions | With a verified contract and eligible synthetic task, check stale-version and duplicate-command rejection. Otherwise BLOCKED; do not post commands. |

A browser reload is not a server restart. Verify restart recovery separately only with authorized staging operations and no concurrent founder work. If available evidence is only deterministic CI, label it as such. Keep #72 open until actual signed-in acceptance and the canonical lifecycle evidence satisfy its exit criteria.
