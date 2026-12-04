import assert from "node:assert/strict";
import { test } from "node:test";
import { hostedSignInSettings, makeHostedSignIn, stagingOpenAccessEnabled } from "../server/hosted-signin.mjs";
import { readFileSync } from "node:fs";

const baseEnv = {
  RENDER_EXTERNAL_URL: "https://studio.example.test",
  STUDIO_GITHUB_CLIENT_ID: "client-id",
  STUDIO_GITHUB_CLIENT_SECRET: "client-secret",
  STUDIO_SESSION_SECRET: "s".repeat(32),
};

test("open unauthenticated access is limited to the named non-production Render staging service", () => {
  const staging = {
    STUDIO_STAGING_OPEN_ACCESS: "true",
    RENDER_SERVICE_NAME: "ai-org-studio-test",
    RENDER_EXTERNAL_URL: "https://ai-org-studio-test.onrender.com",
  };
  assert.equal(stagingOpenAccessEnabled(staging), true);
  assert.equal(stagingOpenAccessEnabled({ ...staging, RENDER_SERVICE_NAME: "ai-org-studio" }), false);
  assert.equal(stagingOpenAccessEnabled({ ...staging, RENDER_EXTERNAL_URL: "https://ai-org-studio.onrender.com" }), false);
  assert.equal(stagingOpenAccessEnabled({ ...staging, STUDIO_STAGING_OPEN_ACCESS: "false" }), false);
});

test("hosted sign-in requires a valid explicit founder allowlist", () => {
  assert.ok(hostedSignInSettings(baseEnv).invalid.includes("STUDIO_GITHUB_USER_IDS"));
  assert.ok(hostedSignInSettings({ ...baseEnv, STUDIO_GITHUB_USER_IDS: "111,not-a-number" }).invalid.includes("STUDIO_GITHUB_USER_IDS"));
  assert.ok(hostedSignInSettings({ ...baseEnv, STUDIO_GITHUB_USER_IDS: "111,111" }).invalid.includes("STUDIO_GITHUB_USER_IDS"));
  assert.deepEqual(hostedSignInSettings({ ...baseEnv, STUDIO_GITHUB_USER_IDS: "111, 222" }).invalid, []);
});

async function signInAs(id, allowlist = "111,222") {
  const auth = makeHostedSignIn({
    env: { ...baseEnv, STUDIO_GITHUB_USER_IDS: allowlist },
    request: async () => ({ ok: true, json: async () => ({ access_token: "synthetic-token" }) }),
    api: async () => ({ id, login: `founder-${id}` }),
  });
  assert.equal(auth.configured, true);
  const started = auth.begin();
  const state = new URL(started.Location).searchParams.get("state");
  const stateCookie = started["Set-Cookie"].split(";")[0];
  const result = await auth.complete(
    { headers: { cookie: stateCookie } },
    new URLSearchParams({ state, code: "synthetic-code" })
  );
  if (!Array.isArray(result["Set-Cookie"])) return null;
  const sessionCookie = result["Set-Cookie"].find(value => value.startsWith("__Host-studio-session="))?.split(";")[0];
  return auth.user({ headers: { cookie: sessionCookie || "" } });
}

test("hosted sign-in accepts both allowlisted founders and rejects the automation account", async () => {
  assert.equal((await signInAs(111))?.id, "111");
  assert.equal((await signInAs(222))?.id, "222");
  assert.equal(await signInAs(352282836), null);
});

test("hosted server does not overwrite the configured founder allowlist", () => {
  const source = readFileSync(new URL("../server/server.mjs", import.meta.url), "utf8");
  assert.match(source, /const hostedEnv = \{ \.\.\.process\.env \};/);
  assert.doesNotMatch(source, /STUDIO_GITHUB_USER_IDS:\s*["']/);
});
