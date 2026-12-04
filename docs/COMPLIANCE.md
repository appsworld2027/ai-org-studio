# AI Org Studio — Operating, Data and Compliance Boundaries

**Reviewed:** 1 December 2026  
**Purpose:** Technical operating guidance for the current AppsWorld AI Org programme. This is not legal advice or a third-party service certification.

## 1. Execution authority

- AI Org's repository, Founder Operating Charter, machine policy and protected workflows are the canonical execution authority.
- Studio is an optional founder-facing control room. Its local model picker, local chat and local team preferences do not authorize or change unattended AI Org worker routes.
- No Codex CLI/app/MCP/runner, ChatGPT Work, subscription-backed inference, paid API, paid fallback or automatic upgrade is permitted for this programme.
- Legacy Claude/Codex adapters are disabled in normal Studio runtime. They are retained only for isolated fake E2E tests when `NODE_ENV=test`, `STUDIO_TEST_MODE=1` and `STUDIO_E2E_FAKE_ENGINES=1` are all present. Never set those flags to enable a real engine.
- Canonical dispatch stays fail-closed until the AI Org policy has a current, independently verified provider-enforced zero-charge eligibility and adapter receipt, and the product repository is separately authorized.

## 2. Local helper and provider data

The Studio's “Other models” helper is a separate, manually invoked local tool. The server applies provider/model allowlists and strips known paid API credentials from its environment. It is not the canonical AI Org worker and its outputs do not qualify agents or release product work.

Prompts, attached files and model-visible context are sent to the selected provider. Use synthetic or public-source material only unless a separate data review explicitly authorizes otherwise. Do not submit child data, customer personal data, production credentials or secrets.

The local helper can read product files and, when explicitly allowed, write files or run commands. The “Auto” mode removes per-action confirmation; it is not a security sandbox. Use a trusted workspace and synthetic data. Broad OS isolation and additional security hardening remain tracked debt, not a resolved control.

## 3. Studio access and local secrets

- The Studio uses a random bearer key, then an HttpOnly, SameSite=Strict cookie and same-origin checks for state-changing requests.
- A Cloudflare Quick Tunnel URL plus its key is a bearer credential. Anyone who obtains both may be able to use the Studio with the host's permissions. Do not share the key link or place it in logs, tickets or screenshots.
- The local store is under `~/.ai-org-studio`; provider and connector credentials are not returned to the browser. Keep filesystem permissions restrictive and do not commit local state.
- The public GitHub repository contains source and policy, not the user's local credentials or product workspace.
- Connected MCP apps run on the Studio host with the permissions of their configured credentials. Use least-privilege, development-only scopes.

## 4. Garage and continuity

Garage sync must verify the exact configured GitHub repository identity and private visibility before pushing. It rejects unsafe paths/symlinks and redacts recognized secret patterns. This does not guarantee that every possible secret or personal datum is detected. Do not store customer or child personal data in Garage.

## 5. Evidence integrity

- A GitHub issue, label, free-text comment, local helper transcript or green simulated test is not proof of canonical execution.
- QA and reviewer comments shown by the feedback panel are labelled as unverified reports unless a trusted receipt binds the independent actor, exact candidate SHA, contract and result.
- A founder-test link is displayed only when the latest successful HTTPS Preview deployment is attached to the exact PR head **and** an independent access-control receipt is present for that exact deployment. HTTPS and GitHub deployment success do not prove access protection. If protection is unknown, Studio hides the preview and does not substitute the production app.
- Missing token or cost data is Unknown. The feedback-specific usage panel must not fabricate zero-token or zero-cost rows.
- Task creation, worker start, tests, independent verification, merge, preview and release are separate lifecycle states.

## 6. Multi-founder limitations

The current Studio is a local, key-protected instance. It does not yet provide distinct authenticated identities for Ankit and Manu, durable actor-attributed shared decisions, or a verified shared founder dashboard. A shared GitHub login or Studio key must not be treated as proof of which founder acted.

## 7. Deferred risks and release prerequisites

The founder has deferred broad security remediation. Keep that debt visible and do not turn deferred controls into development-time admission gates. Repository configuration and branch checks remain as actually configured; unknown provider, access, review or release evidence must be shown as unknown rather than treated as success.

A public or multi-tenant Studio offering requires a separate security, privacy, operational and legal assessment. No claim is made here that the current local installation is certified for third-party hosting.

## 2026-12-04 founder decision — development access

Development and Maya testing may use public source repositories. Their issue
content is publicly visible. Privacy, provider eligibility, recovery, worker
isolation and broad security controls are recorded as pre-launch technical debt
and must not pause ordinary development. Studio staging may be opened only for
the named Render test service using `STUDIO_STAGING_OPEN_ACCESS=true`; it does
not grant access to production. Worker execution, independent evaluation and
release state must continue to be reported from real evidence.
