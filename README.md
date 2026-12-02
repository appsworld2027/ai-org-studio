# AI Org Studio

AI Org Studio is an **optional founder-facing control room** for the canonical AppsWorld AI Org product-development system. It shows product previews, work status, decisions, quality evidence, resource usage and Garage continuity. It is not a second agent orchestrator.

> **Programme rules:** use ChatGPT Chat and authorized GitHub/Chrome Browser Integration/BrowserPair integrations only. Do not use Codex or ChatGPT Work. AI Org agents use only free routes admitted by the canonical AI Org policy. Studio-local model choices cannot override the canonical worker route.

## What Studio does

- **Product:** add a GitHub repository for local inspection, prototype viewing and a product workspace.
- **Real app / Prototype:** open a configured app URL or HTML prototype. A PR page is not a product preview; founder testing requires a successful Preview deployment for the exact candidate.
- **Agents:** read the GitHub-derived work board, role roster, workflow evidence, quality results, resource records and qualification status.
- **Founder Inbox:** capture a task and submit it only when the canonical worker route and product are authorized. Issue creation is not proof that an agent started.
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

Use this separate test deployment to share the Studio quality view with founders and invited testers. Testers can check the AI Org workflow result and open its GitHub evidence. Founders can also request the synthetic offline quality workflow when a GitHub credential is configured. The hosted service exposes only the quality view and never calls a model provider.

1. Create a Blueprint in a Render workspace and select this repository and its `main` branch. The [Blueprint](render.yaml) selects the Free web service. It uses no disk or database.
2. Generate separate random access keys for founders and testers with `openssl rand -hex 24`. Use the Render environment fields `STUDIO_FOUNDER_KEYS` and `STUDIO_TESTER_KEYS` and separate multiple keys with commas. Use a distinct tester key for each invite.
3. For founder dispatch, add `STUDIO_ACTIONS_TOKEN` to the Render service environment using an `appsworld2027` fine-grained GitHub token scoped to `parent-plus-ai-org` with Actions read and write. Keep the token server-side. Without it, both roles can view public evidence.
4. When the service is live, enter the founder key in the Studio sign-in form. Share tester links as `https://<render-host>/#invite=<tester-key>`. Each link grants access to its holder. Revoke one by removing its key from Render. The Free service may take about a minute to wake after inactivity.

If the current workflow is already running, wait for it to finish before starting another. Check the linked GitHub run for the offline adapter probe result.
