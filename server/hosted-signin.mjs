import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const sessionCookie = "__Host-studio-session";
const stateCookie = "__Host-studio-oauth";
const github = "https://github.com";
const cookie = (name, value, age) => `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${age}`;
const random = () => randomBytes(32).toString("base64url");

export function stagingOpenAccessEnabled(env) {
  return env.STUDIO_STAGING_OPEN_ACCESS === "true" &&
    env.RENDER_SERVICE_NAME === "ai-org-studio-test" &&
    env.RENDER_EXTERNAL_URL === "https://ai-org-studio-test.onrender.com";
}

export function hostedSignInSettings(env) {
  let origin;
  try {
    const url = new URL(env.RENDER_EXTERNAL_URL);
    if (url.protocol === "https:" && !url.username && !url.password) origin = url.origin;
  } catch {
    // Missing or invalid configuration is reported by name.
  }
  const invalid = [];
  const userIds = (env.STUDIO_GITHUB_USER_IDS || "").split(",").map(id => id.trim());
  if (!userIds.length || userIds.some(id => !/^[1-9][0-9]{0,15}$/.test(id)) ||
      new Set(userIds).size !== userIds.length) invalid.push("STUDIO_GITHUB_USER_IDS");
  if (!origin) invalid.push("RENDER_EXTERNAL_URL");
  if (!env.STUDIO_GITHUB_CLIENT_ID?.trim()) invalid.push("STUDIO_GITHUB_CLIENT_ID");
  if (!env.STUDIO_GITHUB_CLIENT_SECRET?.trim()) invalid.push("STUDIO_GITHUB_CLIENT_SECRET");
  if (!(env.STUDIO_SESSION_SECRET?.trim().length >= 32)) invalid.push("STUDIO_SESSION_SECRET");
  return { origin, invalid };
}

export function makeHostedSignIn({ env, request, api }) {
  const { origin, invalid } = hostedSignInSettings(env);
  const clientId = env.STUDIO_GITHUB_CLIENT_ID?.trim();
  const clientSecret = env.STUDIO_GITHUB_CLIENT_SECRET?.trim();
  const sessionSecret = env.STUDIO_SESSION_SECRET;
  const users = new Set((env.STUDIO_GITHUB_USER_IDS || "").split(",").map(id => id.trim()).filter(Boolean));
  const configured = invalid.length === 0;
  const callbackUrl = `${origin}/auth/github/callback`;
  const sign = payload => createHmac("sha256", sessionSecret).update(payload).digest("hex");

  function seal(data, seconds) {
    const payload = Buffer.from(JSON.stringify({ ...data, expires: Date.now() + seconds * 1000 })).toString("base64url");
    return `${payload}.${sign(payload)}`;
  }

  function read(req, name) {
    if (!configured) return null;
    const value = req.headers.cookie?.split(/;\s*/).find(part => part.startsWith(name + "="))?.slice(name.length + 1);
    if (!value || !/^[\w-]+\.[a-f0-9]{64}$/.test(value)) return null;
    const [payload, signature] = value.split(".");
    if (!timingSafeEqual(Buffer.from(signature), Buffer.from(sign(payload)))) return null;
    try {
      const data = JSON.parse(Buffer.from(payload, "base64url"));
      return data.expires > Date.now() ? data : null;
    } catch {
      return null;
    }
  }

  return {
    configured,
    origin,
    user(req) {
      const user = read(req, sessionCookie);
      return user && users.has(user.id) ? user : null;
    },
    begin() {
      const state = random();
      const verifier = random();
      const params = new URLSearchParams({
        client_id: clientId, redirect_uri: callbackUrl, state,
        code_challenge: createHash("sha256").update(verifier).digest("base64url"),
        code_challenge_method: "S256",
      });
      return { Location: `${github}/login/oauth/authorize?${params}`, "Set-Cookie": cookie(stateCookie, seal({ state, verifier }, 600), 600) };
    },
    async complete(req, params) {
      const saved = read(req, stateCookie);
      const clear = cookie(stateCookie, "", 0);
      const result = error => ({ Location: `/?signin=${error}`, "Set-Cookie": clear });
      if (!saved || saved.state !== params.get("state") || !params.get("code")) return result("invalid");
      try {
        const response = await request(`${github}/login/oauth/access_token`, {
          method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
          headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            client_id: clientId, client_secret: clientSecret, code: params.get("code"),
            redirect_uri: callbackUrl, code_verifier: saved.verifier,
          }),
        });
        const token = response.ok && (await response.json()).access_token;
        if (!token) return result("invalid");
        const { id, login } = await api("user", { token });
        if (!Number.isSafeInteger(id) || !users.has(String(id)) || typeof login !== "string") {
          return result("denied");
        }
        const age = 28800;
        return { Location: "/", "Set-Cookie": [clear, cookie(sessionCookie, seal({ id: String(id), login }, age), age)] };
      } catch {
        return result("unavailable");
      }
    },
    logout() {
      return cookie(sessionCookie, "", 0);
    },
  };
}
