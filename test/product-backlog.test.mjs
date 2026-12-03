import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseBacklog } from "../server/status.mjs";

test("Studio backlog maps all sixteen Feature Contract capabilities and never marks partial work complete", () => {
  const markdown = readFileSync(new URL("../docs/product/BACKLOG.md", import.meta.url), "utf8");
  const items = parseBacklog(markdown);
  assert.equal(items.length, 16);
  assert.deepEqual(items.map(item => item.ref), Array.from({ length: 16 }, (_, i) => "S" + String(i + 1).padStart(2, "0")));
  assert.ok(items.every(item => item.done === false));
});
