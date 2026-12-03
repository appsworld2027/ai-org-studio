import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import { makeHostedTest } from "../server/hosted-test.mjs";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const secret = "synthetic-studio-browser-session-secret";
const server = makeHostedTest({
  env: {
    RENDER_EXTERNAL_URL: "https://studio.example",
    STUDIO_GITHUB_CLIENT_ID: "synthetic-client",
    STUDIO_GITHUB_CLIENT_SECRET: "synthetic-secret",
    STUDIO_SESSION_SECRET: secret,
    STUDIO_GITHUB_USER_IDS: "352282836",
  },
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 820 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  assert.equal((await page.goto(base + "/pilot/reminders")).status(), 401);

  const payload = Buffer.from(JSON.stringify({ id: "352282836", login: "synthetic-founder",
    expires: Date.now() + 60000 })).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("hex");
  // Apply a signed test session to loopback requests. The deployed cookie requires HTTPS.
  await context.route(base + "/pilot/**", async route => {
    const response = await fetch(route.request().url(), {
      headers: { Cookie: "__Host-studio-session=" + payload + "." + signature },
    });
    await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers),
      body: Buffer.from(await response.arrayBuffer()) });
  });
  assert.equal((await page.goto(base + "/pilot/reminders")).status(), 200);
  const all = page.getByRole("button", { name: "All", exact: true });
  await all.waitFor();
  assert.equal(await all.getAttribute("aria-pressed"), "true");
  assert.equal(await page.getByRole("checkbox").count(), 3);
  await page.getByRole("button", { name: "Pending", exact: true }).click();
  assert.equal(await page.getByRole("checkbox").count(), 2);
  await page.getByRole("button", { name: "Completed", exact: true }).click();
  const done = page.getByRole("checkbox", { name: "Send the meeting notes" });
  assert.equal(await page.getByRole("checkbox").count(), 1);
  await done.click();
  assert.equal(await page.getByRole("checkbox").count(), 0);
  assert.match(await page.getByRole("status").textContent(), /completed/i);
  await page.reload();
  await all.waitFor();
  assert.equal(await all.getAttribute("aria-pressed"), "true");
  assert.equal(await done.isChecked(), false);
  assert.equal(await page.getByRole("checkbox").count(), 3);
  assert.deepEqual(errors, []);
  console.log("Founder access, default, all three filters, empty state and reload persistence passed.");
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
