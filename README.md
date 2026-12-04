# AI Org Studio

AI Org Studio is an **optional founder-facing control room** for the canonical AppsWorld AI Org product-development system. It shows product previews, work status, decisions, quality evidence, resource usage and Garage continuity. It is not a second agent orchestrator.

> **Programme rules:** use ChatGPT Chat and authorized GitHub/Chrome Browser Integration/BrowserPair integrations only. Do not use Codex or ChatGPT Work. AI Org agents use only free routes admitted by the canonical AI Org policy. Studio-local model choices cannot override the canonical worker route.

## What Studio does

- **Product:** add a GitHub repository for local inspection, prototype viewing and a product workspace.
- **Real app / Prototype:** open a configured app URL or HTML prototype. A PR page is not a product preview; founder testing requires a successful Preview deployment for the exact candidate.
- **Agents:** read the GitHub-derived work board, role roster, workflow evidence, quality results, resource records and qualification status.
- **Founder Inbox:** capture a task and submit it only when the canonical worker route and product are authorized. Issue creation is not proof that an agent started. If a discovery submission is interrupted, reopen Founder Inbox in the same browser and choose **Check submission status** on the saved request. Do not submit the idea again. Studio only clears the backup when it sees the matching issue; avoid using a shared browser or entering secrets.
- **Feedback:** currently read/display-only. Feedback writes remain paused until Studio can create and observe a canonical correction task.
- **Garage:** inspect product-scoped continuity notes in the configured private Garage repository.
- **Other models:** a separate, user-invoked local helper using allowed free models. It is not a canonical AI Org agent and cannot change worker eligibility or routing.

## Product-agnostic boundary

Any GitHub repository may be added for local inspection. Canonical AI Org dispatch is more restricted: the repository must be allowlisted, authorized and satisfy the canonical worker's privacy and provider-eligibility gates. The current Parent Plus public repository does not satisfy the private-repository dispatch gate. Do not weaken the gate to make dispatch available.

## Legacy engine adapters

Claude Code and Codex subscription-backed adapters are disabled in every normal Studio runtime. Their fake binaries exist only for isolated browser-test compatibility. The E2E harness always uses fake executables; it has no opt-in path to run real subscription CLIs. Do not enable `STUDIO_TEST_MODE` outside isolated tests.

## Run it

**Google Cloud Shell**
```bash
git clone https://github.com/appsworld2027/ai-org-studio.git ~/ai-org-studio
bash ~/ai-org-studio/bin/studio.sh
```

**GitHub Codespaces:** choose **Code → Codespaces → Create codespace**. The repository's devcontainer installs and starts Studio.

**Linux:** Node 18+, git and GitHub CLI are required. Sign in with `gh auth login` for repository access.

Useful commands:
```bash
bash ~/ai-org-studio/bin/studio.sh link
bash ~/ai-org-studio/bin/studio.sh restart
bash ~/ai-org-studio/bin/studio.sh stop
bash ~/ai-org-studio/bin/studio.sh web
```

## Access and always-on behavior

Studio runs on the host machine and stores its state locally. The Cloudflare Quick Tunnel link contains a bearer key. **Anyone who obtains both the link and key may be able to use the Studio with the host's permissions. Do not share it.** The tunnel is not a user identity or multi-founder authentication system.

Cloud Shell sleeps and sessions expire; Studio and the tunnel stop with the machine. For daily always-on use, run on an authorized always-on Linux host. Vercel is for deploying the products being tested, not for hosting this long-lived Studio process.

### Test AI Org from Studio

Open **Agents → Founder dashboard → Test AI Org** and choose **Run offline quality test**. Studio uses the host’s GitHub CLI signed in as `appsworld2027` to dispatch **Organization quality** on the canonical AI Org `main` branch. The panel shows the latest manual run, commit, individual checks, and a link to GitHub evidence. For this test, look for success on **quality**, **plan-producer-regression**, and **offline-adapter-probe**. This tests isolated synthetic execution without calling live models or changing a product.

## How it works

Browser → local Studio server → product workspace and GitHub read APIs. Canonical worker execution remains in AI Org's protected GitHub Actions control plane.

- `server/status.mjs`: GitHub-derived work board.
- `server/founder-inbox.mjs` and `server/task-dispatch.mjs`: durable idempotent task intake and guarded canonical submission.
- `server/worker-policy.mjs`: current canonical worker eligibility view; unknown eligibility holds dispatch.
- `server/feedback.mjs`: delivery, preview and reported QA/review evidence.
- `server/agent.mjs`: separate local helper with provider allowlists and user confirmation for writes/commands by default.
- `server/garage.mjs`: private Garage read/sync controls.

The local helper is not an OS sandbox. Auto mode can run commands without per-action confirmation; use a trusted workspace and synthetic data. Do not provide customer/child data, production credentials or secrets to model providers.

## Local data

Data is stored under `~/.ai-org-studio` and is not committed to this repository: product registry, model/connector keys, chat records and the Studio bearer key. Product workspaces live under `~/studio-products/` by default. Keep filesystem permissions restrictive.

## Checks and evidence

CI runs Node unit tests, shell syntax checks and Playwright browser journeys against isolated stand-ins. It does not prove live provider billing, real AI Org worker execution, multi-founder synchronization or production readiness. Read the latest workflow run and exact job logs before making those claims.

## Core policies

- Free-only model routes; no paid fallback or subscription-backed inference.
- Canonical AI Org policy controls unattended workers; local Studio preferences are advisory.
- Exact-candidate receipts are required for QA, review, integration and founder preview.
- Zero Unmerged Branch Policy applies: merge into the recorded immediate parent and verify the remote parent.
- Broad security remediation remains tracked debt; immediate privacy, eligibility, access and release gates remain mandatory.

## Hosted Studio testing on Render Free

Approved GitHub accounts share the same permissions. Each can view the latest quality result and request the synthetic offline workflow once the dispatch credential is configured. The hosted service has no live model controls.

1. Create a Render Blueprint from `main`. The [Blueprint](render.yaml) selects one Free web service.
2. Register a GitHub OAuth app with the Studio URL as its homepage and `https://<render-host>/auth/github/callback` as its authorization callback. Set `STUDIO_GITHUB_CLIENT_ID` and `STUDIO_GITHUB_CLIENT_SECRET` on the Render service. Set `STUDIO_SESSION_SECRET` to a value generated with `openssl rand -hex 32`. The Render Blueprint starts Studio in full hosted mode. Configure OAuth and the founder allowlist before the first startup; missing settings stop startup rather than opening a demo fallback.
3. Set `STUDIO_GITHUB_USER_IDS` to the comma-separated numeric IDs of approved GitHub accounts. Look up an ID with `gh api users/USERNAME --jq .id`. This allowlist is required; missing, malformed or duplicate IDs fail closed. Removing an ID revokes its access when the configuration takes effect.
4. Set `STUDIO_ACTIONS_TOKEN` to an `appsworld2027` fine-grained GitHub token scoped to `parent-plus-ai-org` with Actions read and write. Store these secrets only in Render. The hosted service checks these settings at startup and reports missing setting names in the deployment log.
5. For hosted submission recovery, set `STUDIO_RECOVERY_SIGNING_KEY` to 32 random bytes encoded as unpadded base64url, and set `STUDIO_RECOVERY_ISSUER_ID` to the numeric GitHub account ID returned by `GET /user` for the `STUDIO_ACTIONS_TOKEN` identity. Set `STUDIO_RECOVERY_ENABLED=true` only after both values are verified. Without a valid signed recovery handler, hosted dispatch remains blocked.
6. Share the Studio URL. Each approved founder selects **Sign in with GitHub**. The Free service may take about a minute to wake after inactivity.

The Render launcher restricts the Real app panel to verified staging previews. Set `STUDIO_STAGING_PREVIEW_REPO` to the authorized, registered synthetic repository in `owner/name` form when a trusted preview access verifier is available. Studio keeps the panel pending until access protection is verified for the exact candidate. A successful deployment alone does not satisfy that requirement.
