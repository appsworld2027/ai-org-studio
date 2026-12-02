# AI Org Studio

> **AppsWorld AI Org programme restriction:** Use ChatGPT Chat and authorized GitHub/Chrome Browser Integration/BrowserPair integrations only. Do not use Codex or ChatGPT Work. The legacy interactive engine adapters may remain in this repository, but they are not an approved execution path for this programme. AI Org agents use only free routes admitted by the canonical AI Org policy; Studio-local model choices cannot override that policy.

A chat-first product studio for founders and AI PMs. You describe what you want; AI does the product, design, engineering and testing work; you approve the plan and test the result. There is no code editor; there doesn't need to be one.

- **Left: talk to the AI.** For AppsWorld AI Org programme work, use the ChatGPT conversation and authorized integrations. The Studio's legacy interactive Claude Code/Codex adapters are not part of the approved programme workflow; do not select Codex or use ChatGPT Work. **Other models** is a separate local chat using eligible free models; it does not control the unattended AI Org worker route.
- **Right: see the product.**
  - **Real app**: its live link, for example on Vercel. It switches automatically to a feature's preview when that feature is ready to test.
  - **Prototype**: the HTML mockups in the repo, used until a real app exists.
  - **Agents**: which AI agent is working on which feature, at which stage, live from GitHub.
- **Any product.** Add any GitHub repository with *Add product* and switch between them at the top.
- **Legacy interactive engines:** Claude Code/Codex adapters remain in the source for compatibility, but they are not approved for AppsWorld AI Org programme work. Do not use Codex or ChatGPT Work. The canonical unattended AI Org worker is governed by the free-only AI Org policy. Engineers can still open "Terminal view" where authorized.
- **Pick the brain.** In authorized local-chat workflows, choose an eligible free model under the text box (Other models). Local selections never change the canonical AI Org agent route. Decisions come as clickable cards with one Recommended option.
- **Team.** Agents → Team shows local model recommendations and advisory availability. The GitHub Actions workers follow the authoritative AI Org autonomy policy, not Studio overrides. Local selections do not change a worker's assigned model, provider credentials or qualification status.

It runs on your own free cloud machine, and only you can open it: the link carries a private key, and the machine's own sign-in protects it too.

## Run it

**Google Cloud Shell** (free, about 50 h a week):
```bash
git clone https://github.com/appsworld2027/ai-org-studio.git ~/ai-org-studio
bash ~/ai-org-studio/bin/studio.sh
```
Ctrl+click the printed link.

**GitHub Codespaces** (free, 60 h a month on 2 cores):
On the repository page, choose **Code → Codespaces → Create codespace**. The Studio installs and starts by itself. The printed link (also listed in the Ports tab, port 8484) opens it. The port stays private to your GitHub account.

**Any Linux machine with Node 18+, git and the GitHub CLI:** the same two commands as Cloud Shell. Open the link through an SSH tunnel: `ssh -L 8484:localhost:8484 <machine>`.

You need the GitHub CLI signed in (`gh auth login`) for *Add product* and the Agents tab.

```bash
bash ~/ai-org-studio/bin/studio.sh link     # print the link again
bash ~/ai-org-studio/bin/studio.sh restart  # after an update
bash ~/ai-org-studio/bin/studio.sh stop
bash ~/ai-org-studio/bin/studio.sh web      # start a new web link (any browser, any phone)
```

### Web link and always-on

`studio.sh` also starts a free Cloudflare tunnel and prints a **web link** (`https://…trycloudflare.com/?k=…`) that opens from any laptop or phone. The Studio can reconnect its local chat view after a browser connection drops. This does not prove that an AI Org worker is running; unattended work must be verified from canonical worker receipts.

Limits on Cloud Shell: the machine sleeps after ~40 minutes without you in the Cloud Shell tab, and every session ends after 12 hours; then the Studio and the link stop until you open Cloud Shell again. Chats, memory (Garage) and connected apps are kept.

**Always-on (recommended for daily use):** run the Studio on a small always-on Linux machine (e.g. a Google Compute Engine e2-small, about US$13–15 a month; or any VPS). Same two commands. For a fixed address, use a named Cloudflare tunnel with your own domain instead of the quick tunnel.

### Test AI Org from Studio

Open **Agents → Founder dashboard → Test AI Org** and choose **Run offline quality test**. Studio uses the host’s GitHub CLI signed in as `appsworld2027` to dispatch **Organization quality** on the canonical AI Org `main` branch. The panel shows the latest manual run, commit, individual checks, and a link to GitHub evidence. For this test, look for success on **quality**, **plan-producer-regression**, and **offline-adapter-probe**. This tests isolated synthetic execution without calling live models or changing a product.

**Why not Vercel:** Vercel runs short-lived functions (connections end after 5–30 minutes, no lasting disk), which cannot keep long-lived local terminal sessions, logins and product folders alive. Vercel stays the place where the *products* are deployed and tested.

## How it works

Browser → Studio page → Studio server (Node, on your machine). Then, depending on what you picked:

- **Legacy interactive engines:** `bin/engine.sh` and `server/engines/` contain Claude Code/Codex adapters. They are not approved for AppsWorld AI Org programme execution; do not use Codex or ChatGPT Work.
- **Other models:** `server/agent.mjs` runs a tool-using loop against the model's OpenAI-compatible API, with your key. Its tools are: list, read and search files (no approval needed); write, edit and run commands (asks first). It is locked to the product's folder.
- **Agents tab:** `gh api` with your GitHub login, turned into the board by `server/status.mjs`.

Every AI gets the same working rules (`studio-rules.md`) plus the product's own `AGENTS.md` / `CLAUDE.md`. Those rules are: plain language, options with one Recommended choice, build-test-show without stopping halfway, and merge completed work into its recorded immediate parent after required checks without bypassing protected-main controls.

Your data stays in `~/.ai-org-studio` and is never put in the repo:

- `products.json`: your products;
- `keys.json`: your model keys, readable by you only;
- `chats/`: your conversations;
- `key`: the Studio's private key.

Product copies live in `~/studio-products/`.

## Files

| Path | What it is |
|---|---|
| `server/server.mjs` | Web server: private-key check, products, terminals, chat, GitHub reads |
| `server/agent.mjs` | The Other-models agent: tools, approval rules, streaming loop |
| `server/providers.mjs` | Supported model providers |
| `server/store.mjs` | Products, keys and chats in `~/.ai-org-studio` |
| `server/platform.mjs` | Cloud Shell / Codespaces / other: the right link |
| `server/team.mjs` | Agent → model matching from each agent's job |
| `server/uploads.mjs` | Attachments for the chat |
| `server/engines/` | Legacy Claude Code/Codex interactive adapters; not approved for AppsWorld AI Org programme execution |
| `server/engine-chats.mjs` | One running program per conversation, saved transcripts |
| `public/echat.js` | Legacy interactive-engine chat view; not approved for AppsWorld AI Org programme use |
| `server/status.mjs` | Agents board logic |
| `public/` | The page |
| `bin/engine.sh` | Legacy interactive-engine launcher; not approved for AppsWorld AI Org programme execution |
| `bin/studio.sh` | Start, stop, restart, link |
| `.devcontainer/` | GitHub Codespaces setup |
| `test/`, `e2e/` | Unit tests (`npm test`) and the full browser test (`node e2e/studio.e2e.mjs`) |

## Checks

CI runs the Node unit suite, shell syntax checks and full Playwright browser journeys against isolated stand-in engines. It does not install subscription CLIs, require account sign-in or call paid inference APIs.

## Free-model-only agent policy
The Studio's model API agent blocks OpenAI API, Anthropic API and custom paid servers permanently. OpenRouter is limited to `:free` models, and Groq is restricted to the explicit free-tier model allowlist in `server/billing.mjs`. No environment variable can enable paid API providers.

The unattended AI Org worker uses only the exact free routes admitted by the canonical AI Org autonomy policy, after a current provider-enforced zero-charge eligibility and adapter-qualification receipt is verified. Missing, expired or unknown eligibility must pause dispatch. Keep the Groq account on its free tier; the application cannot control account upgrades or provider billing settings.

The legacy interactive engine tabs are separate from unattended AI Org agents. They are not approved for this programme; do not use Codex or ChatGPT Work. The AI Org worker route is controlled only by the canonical free-only policy and verified eligibility.
