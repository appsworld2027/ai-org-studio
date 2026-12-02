import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeStore, validBranchName } from "../server/store.mjs";

test("validBranchName accepts ordinary Git branch names and rejects malformed refs", () => {
  assert.equal(validBranchName(""), true);
  assert.equal(validBranchName("main"), true);
  assert.equal(validBranchName("MM/development"), true);
  assert.equal(validBranchName("release/2026-12"), true);
  assert.equal(validBranchName("../main"), false);
  assert.equal(validBranchName("main..bad"), false);
  assert.equal(validBranchName("bad//name"), false);
  assert.equal(validBranchName("name.lock"), false);
  assert.equal(validBranchName("bad branch"), false);
  assert.equal(validBranchName("a".repeat(101)), false);
});

test("product store persists a configured intended integration branch and clears invalid values", () => {
  const dir = mkdtempSync(join(tmpdir(), "studio-store-"));
  try {
    const store = makeStore(dir);
    const product = { id: "parent-plus", name: "Parent Plus", repo: "appsworld2027/Parent-plus-", dir: join(dir, "product"), baseBranch: "MM/development" };
    store.products.save(product);
    assert.equal(store.products.get("parent-plus").baseBranch, "MM/development");
    store.products.save({ ...product, baseBranch: "../main" });
    assert.equal(store.products.get("parent-plus").baseBranch, "");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
