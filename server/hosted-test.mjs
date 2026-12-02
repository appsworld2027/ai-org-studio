import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { makeFounderQuality } from "./founder-quality.mjs";

const KEY = /^[A-Za-z0-9_-]{32,128}$/;
const REPOSITORY = "appsworld2027/parent-plus-ai-org";
const API = `repos/${REPOSITORY}/actions`;
const COOKIE = "__Host-studio-test";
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
function keys(value = "") {
  const list = value.split(",").map(key => key.trim()).filter(Boolean);
  if (list.some(key => !KEY.test(key)) || new Set(list).size !== list.length) throw Error("Invalid test access keys");
  return list;
}
function equal(a, b) {
  return a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
}
async function readCredentials(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 256) throw Error("Invalid access request");
  }
  return JSON.parse(body)?.key;
}

export function makeHostedTest({ env = process.env, request = fetch } = {}) {
  const founders = keys(env.STUDIO_FOUNDER_KEYS);
  const testers = keys(env.STUDIO_TESTER_KEYS);
  if (!founders.length || !testers.length || founders.some(key => testers.includes(key))) {
    throw Error("Separate founder and tester access keys are required");
  }
  const roleFor = key => {
    if (typeof key !== "string" || !KEY.test(key)) return null;
    if (founders.some(founder => equal(key, founder))) return "founder";
    return testers.some(tester => equal(key, tester)) ? "tester" : null;
  };
  const token = env.STUDIO_ACTIONS_TOKEN?.trim();
  const configuredOrigin = env.RENDER_EXTERNAL_URL ? new URL(env.RENDER_EXTERNAL_URL).origin : null;
  const github = async (path, { authenticated, ...options } = {}) => {
    const response = await request(`https://api.github.com/${path}`, {
      ...options,
      headers: {
        Accept: "application/vnd.github+json",
        ...(authenticated && token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.body ? { "Content-Type": "application/json" } : {}),
      },
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw Error("GitHub request failed");
    return response.status === 204 ? null : response.json();
  };
  const quality = makeFounderQuality({
    ghJson: path => github(path, { authenticated: true }),
    gh: () => github(`${API}/workflows/quality.yml/dispatches`, {
      authenticated: true, method: "POST",
      body: JSON.stringify({ ref: "main", inputs: { offline_fcc_probe: "true" } }),
    }),
  });
  return createServer(async (req, res) => {
    const send = (status, value, extra = {}) => {
      res.writeHead(status, { ...headers, "Content-Type": "application/json; charset=utf-8", ...extra });
      res.end(typeof value === "string" ? value : JSON.stringify(value));
    };
    try {
      const path = req.url?.split("?")[0];
      if (req.method === "GET" && path === "/healthz") return send(200, { ok: true });
      if (req.method === "GET" && Object.hasOwn(assets, path)) {
        const [file, type] = assets[path];
        return send(200, readFileSync(new URL(file, import.meta.url), "utf8"), { "Content-Type": type });
      }
      if (req.method === "POST") {
        const origin = configuredOrigin || `http://${req.headers.host}`;
        if (req.headers.origin !== origin || req.headers["sec-fetch-site"] === "cross-site") {
          return send(403, { error: "Open the test site directly to continue." });
        }
      }
      if (req.method === "POST" && path === "/api/session") {
        const key = await readCredentials(req).catch(() => null);
        const role = roleFor(key);
        if (!role) return send(401, { error: "This invitation is missing, invalid or expired." });
        return send(200, { role }, {
          "Set-Cookie": `${COOKIE}=${key}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=28800`,
        });
      }
      const cookie = (req.headers.cookie || "").match(/(?:^|;\s*)__Host-studio-test=([^;]+)/)?.[1];
      const role = roleFor(cookie);
      if (!role) return send(401, { error: "Open an invitation or enter a founder access key." });
      if (req.method === "GET" && path === "/api/quality") {
        return send(200, { ...(await quality.status()), role, canRun: role === "founder" && !!token });
      }
      if (req.method === "POST" && path === "/api/quality") {
        if (role !== "founder" || !token) return send(403, { error: "A connected founder can start the offline workflow." });
        const { status, ...result } = await quality.start();
        return send(status, result);
      }
      return send(404, { error: "This action is unavailable in hosted testing." });
    } catch {
      return send(502, { error: "The test request could not be completed. Refresh the evidence before trying again." });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  makeHostedTest().listen(Number(process.env.PORT || 10000), "0.0.0.0");
}
