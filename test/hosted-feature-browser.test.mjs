import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

test("a previous intake poll cannot overwrite the newest request's evidence", async () => {
  const elements = new Map();
  const storage = new Map([["studio.featureRun", "123"]]);
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      addEventListener(type, handler) { this[type] = handler; },
      replaceChildren() {},
    });
    return elements.get(id);
  };
  let resolvePrevious;
  const previous = new Promise(resolve => { resolvePrevious = resolve; });
  const routes = new Map([
    ["/api/quality", Response.json({ run: null, canRun: true, canSubmitFeature: true, login: "founder" })],
    ["/api/features/123", previous],
    ["/api/features", Response.json({ id: 124, url: "https://github.com/example/actions/runs/124" })],
    ["/api/features/124", Response.json({ id: 124, url: "https://github.com/example/actions/runs/124", status: "completed", conclusion: "success" })],
  ]);
  runInNewContext(readFileSync(new URL("../public/hosted-test.js", import.meta.url), "utf8"), {
    document: { getElementById: element }, location: { hash: "" },
    sessionStorage: {
      getItem: key => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key),
    },
    fetch: async path => routes.get(path),
    clearTimeout, setTimeout: () => 0,
  });
  await new Promise(resolve => setImmediate(resolve));
  element("feature-idea").value = "Filter reminders";
  await element("feature-form").submit({ preventDefault() {} });
  resolvePrevious(Response.json({ id: 123, url: "https://github.com/example/actions/runs/123", status: "completed", conclusion: "failure" }));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(element("feature-evidence").href, "https://github.com/example/actions/runs/124");
  assert.match(element("feature-status").textContent, /recorded the request/);
});

test("reload resumes bounded polling for a recorded intake whose pilot has not appeared", async () => {
  const elements = new Map();
  const timers = [];
  const element = id => {
    if (!elements.has(id)) elements.set(id, { addEventListener() {}, replaceChildren() {} });
    return elements.get(id);
  };
  runInNewContext(readFileSync(new URL("../public/hosted-test.js", import.meta.url), "utf8"), {
    document: { getElementById: element }, location: { hash: "" },
    sessionStorage: { getItem: () => "123" },
    fetch: async path => path === "/api/quality"
      ? Response.json({ run: null, canRun: true, canSubmitFeature: true, login: "founder" })
      : Response.json({ id: 123, url: "https://github.com/example/actions/runs/123", status: "completed", conclusion: "success", pilot: null }),
    clearTimeout() {},
    setTimeout(callback, delay) { timers.push({ callback, delay }); },
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(timers.length, 1);
  assert.equal(timers[0].delay, 8000);
  assert.match(element("feature-status").textContent, /recorded the request/);
});
