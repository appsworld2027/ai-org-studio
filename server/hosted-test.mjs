import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { makeFounderQuality } from "./founder-quality.mjs";

import { hostedSignInSettings, makeHostedSignIn } from "./hosted-signin.mjs";
const REPOSITORY = "appsworld2027/parent-plus-ai-org";
const API = `repos/${REPOSITORY}/actions`;
const assets = {
  "/": ["../public/hosted-test.html", "text/html; charset=utf-8"],
  "/hosted-test.js": ["../public/hosted-test.js", "text/javascript; charset=utf-8"],
  "/hosted-test.css": ["../public/hosted-test.css", "text/css; charset=utf-8"],
};
const headers = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};
export function makeHostedTest({ env = process.env, request = fetch } = {}) {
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
      if (req.method === "GET" && path === "/healthz") return send(200, { ok: true });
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
      if (req.method === "GET" && path === "/api/quality") {
        return send(200, { ...(await quality.status()), login: user.login, canRun: !!token });
      }
      if (req.method === "POST" && path === "/api/quality") {
        if (!token) return send(503, { error: "Offline workflow dispatch is awaiting setup." });
        const { status, ...result } = await quality.start();
        if (status === 202) console.info("Offline quality run requested by GitHub user", user.id);
        return send(status, result);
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
