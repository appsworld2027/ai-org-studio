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
worker execution. Without the flag, existing draft and dispatch behavior remains.

Before enabling in staging, verify its dedicated settings and test the signed-in
browser across a simulated restart. The synthetic HTTP and browser suites exercise
the route contracts but do not prove hosted setup. A ticket is not a globally
atomic consumption lock; do not assume exactly-once across browsers or restarts.
