import { resolveReleaseCommit } from "./release-commit.mjs";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { makeFounderQuality } from "./founder-quality.mjs";

import { hostedSignInSettings, makeHostedSignIn } from "./hosted-signin.mjs";
const REPOSITORY = "appsworld2027/parent-plus-ai-org";
const API = `repos/${REPOSITORY}/actions`;
const founderId = "352282836";
const pilotRepository = "appsworld2027/disposable-pilot-repo";
const intakeWorkflow = "founder-intake.yml";
const intakeRunUrl = id => `https://github.com/${REPOSITORY}/actions/runs/${id}`;
const assets = {
  "/": ["../public/hosted-test.html", "text/html; charset=utf-8"],
  "/hosted-test.js": ["../public/hosted-test.js", "text/javascript; charset=utf-8"],
  "/hosted-test.css": ["../public/hosted-test.css", "text/css; charset=utf-8"],
};
const pilotAssets = {
  "/pilot/reminders": ["../public/reminder-pilot.html", "text/html; charset=utf-8"],
  "/pilot/reminders.js": ["../public/reminder-pilot.js", "text/javascript; charset=utf-8"],
  "/pilot/reminders.css": ["../public/reminder-pilot.css", "text/css; charset=utf-8"],
  "/pilot/reminders/config": ["../public/reminder-filter.json", "application/json; charset=utf-8"],
};
const headers = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};
export function configuredFounderIds(env = process.env) {
  const ids = (env.STUDIO_FOUNDER_USER_IDS || "").split(",").map(id => id.trim());
  return new Set(["352282836", ...ids.filter(id => /^[1-9][0-9]*$/.test(id))]);
}

export function makeHostedTest({ env = process.env, request = fetch } = {}) {
  const founderIds = configuredFounderIds(env);
  const commitSha = resolveReleaseCommit(env);
  const token = env.STUDIO_ACTIONS_TOKEN?.trim();
  const github = async (path, { token: requestToken, ...options } = {}) => {
    const response = await request(`https://api.github.com/${path}`, {
      ...options,
      headers: {
        Accept: "application/vnd.github+json",
        ...(requestToken ? { Authorization: `Bearer ${requestToken}` } : {}),
        ...(options.body ? { "Content-Type": "application/json" } : {}),
      },
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw Error("GitHub request failed");
    return response.status === 204 ? null : response.json();
  };
  const signin = makeHostedSignIn({ env, request, api: github });
  const quality = makeFounderQuality({
    ghJson: path => github(path, { token }),
    gh: () => github(`${API}/workflows/quality.yml/dispatches`, {
      token, method: "POST",
      body: JSON.stringify({ ref: "main", inputs: { offline_fcc_probe: "true" } }),
    }),
  });
  return createServer(async (req, res) => {
    const send = (status, value, extra = {}) => {
      res.writeHead(status, { ...headers, "Content-Type": "application/json; charset=utf-8", ...extra });
      res.end(typeof value === "string" ? value : JSON.stringify(value));
    };
    try {
      const url = new URL(req.url, "http://localhost");
      const path = url.pathname;
      if (req.method === "GET" && path === "/healthz") {
        return send(200, { ok: true, commitSha }, commitSha ? { "x-studio-commit": commitSha } : {});
      }
      if (req.method === "GET" && Object.hasOwn(assets, path)) {
        const [file, type] = assets[path];
        return send(200, readFileSync(new URL(file, import.meta.url), "utf8"), { "Content-Type": type });
      }
      if (req.method === "GET" && (path === "/auth/github" || path === "/auth/github/callback")) {
        if (!signin.configured) return send(503, { error: "GitHub sign-in is awaiting setup." });
        const result = path === "/auth/github" ? signin.begin() : await signin.complete(req, url.searchParams);
        return send(302, "", result);
      }
      if (req.method === "POST" && (!signin.origin || req.headers.origin !== signin.origin ||
          req.headers["sec-fetch-site"] === "cross-site")) {
        return send(403, { error: "Open the test site directly to continue." });
      }
      if (req.method === "POST" && path === "/api/logout") {
        return send(200, { ok: true }, { "Set-Cookie": signin.logout() });
      }
      if (!signin.configured) return send(503, { error: "GitHub sign-in is awaiting setup." });
      const user = signin.user(req);
      if (!user) return send(401, { error: "Sign in with an approved GitHub account." });
      if (req.method === "GET" && Object.hasOwn(pilotAssets, path)) {
        if (!founderIds.has(user.id)) return send(403, { error: "The reviewed pilot is available to the founder." });
        const [file, type] = pilotAssets[path];
        return send(200, readFileSync(new URL(file, import.meta.url), "utf8"), { "Content-Type": type });
      }
      if (req.method === "GET" && path === "/api/quality") {
        return send(200, { ...(await quality.status()), login: user.login, canRun: !!token, canSubmitFeature: !!token && founderIds.has(user.id), commitSha });
      }
      if (req.method === "POST" && path === "/api/quality") {
        if (!token) return send(503, { error: "Offline workflow dispatch is awaiting setup." });
        const { status, ...result } = await quality.start();
        if (status === 202) console.info("Offline quality run requested by GitHub user", user.id);
        return send(status, result);
      }
      const intakeRun = path.match(/^\/api\/features\/([1-9]\d{0,15})$/);
      if ((req.method === "POST" && path === "/api/features") || (req.method === "GET" && intakeRun)) {
        if (!founderIds.has(user.id)) return send(403, { error: "Feature intake is available to the founder." });
        if (!token) return send(503, { error: "AI Org feature intake is awaiting setup." });
        if (intakeRun) {
          const id = Number(intakeRun[1]);
          const run = await github(`${API}/runs/${id}`, { token });
          if (run.id !== id || run.path !== `.github/workflows/${intakeWorkflow}` ||
              run.event !== "workflow_dispatch" || run.head_branch !== "main" || !founderIds.has(String(run.actor?.id))) {
            return send(404, { error: "Feature intake run not found." });
          }
          let pilot = null;
          if (run.conclusion === "success") {
            const deliveries = await github(`${API}/workflows/reminder-pilot.yml/runs?event=workflow_run&branch=main&per_page=50`, { token }).catch(() => null);
            const runs = Array.isArray(deliveries?.workflow_runs) ? deliveries.workflow_runs : [];
            const row = runs.find(candidate =>
              candidate.display_title === `Reminder preview intake ${id}` && candidate.event === "workflow_run" &&
              candidate.head_branch === "main" && candidate.path === ".github/workflows/reminder-pilot.yml" &&
              Number.isSafeInteger(candidate.id) && candidate.id > 0);
            if (row) pilot = { id: row.id, url: intakeRunUrl(row.id), status: row.status, conclusion: row.conclusion };
          }
          return send(200, { id, url: intakeRunUrl(id), status: run.status, conclusion: run.conclusion, pilot });
        }
        if (req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json") {
          return send(415, { error: "Submit a feature request as JSON." });
        }
        const chunks = [];
        let size = 0;
        for await (const chunk of req.iterator({ destroyOnReturn: false })) {
          size += chunk.length;
          if (size > 10000) return send(413, { error: "Feature request is too large." });
          chunks.push(chunk);
        }
        let idea;
        try {
          const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          idea = typeof value?.idea === "string" ? value.idea.trim() : "";
        } catch {
          return send(400, { error: "Feature request is not valid JSON." });
        }
        if (!idea || idea.length > 2000) return send(400, { error: "Describe the feature in 1–2,000 characters." });
        const actor = await github("user", { token });
        if (!founderIds.has(String(actor?.id))) return send(503, { error: "The intake credential is not configured for the founder workflow." });
        const receipt = await github(`${API}/workflows/${intakeWorkflow}/dispatches`, {
          token, method: "POST",
          body: JSON.stringify({ ref: "main", return_run_details: true, inputs: { idea, product_repo: pilotRepository } }),
        });
        const id = receipt?.workflow_run_id;
        if (!Number.isSafeInteger(id) || id < 1) {
          return send(502, { error: "GitHub did not return a run ID. Check GitHub Actions before resubmitting." });
        }
        return send(202, { id, url: intakeRunUrl(id) });
      }
      return send(404, { error: "This action is unavailable in hosted testing." });
    } catch {
      return send(502, { error: "The test request could not be completed. Refresh the evidence before trying again." });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { invalid } = hostedSignInSettings(process.env);
  if (!process.env.STUDIO_ACTIONS_TOKEN?.trim()) invalid.push("STUDIO_ACTIONS_TOKEN");
  if (invalid.length) {
    console.error("Missing or invalid hosted Studio settings:", invalid.join(", "));
    process.exitCode = 1;
  } else {
    makeHostedTest().listen(Number(process.env.PORT || 10000), "0.0.0.0");
  }
}
