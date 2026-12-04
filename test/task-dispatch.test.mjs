import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dispatchTask } from "../server/task-dispatch.mjs";
import { STUDIO_CAPABILITY_PACKS } from "../server/execution-broker.mjs";

const PARENT_REPO = "appsworld2027/Parent-plus-";
const policy = {
  executionPolicy: {
    enabled: true,
    allowedEngines: ["free"],
    allowPaidFallback: false,
    provider: "groq"
  }
};
const publicCodeDataPolicy = {
  scope: "public-source-code-and-synthetic-test-data-only",
  prohibitSecrets: true,
  prohibitProductionCredentials: true,
  prohibitCustomerPersonalData: true,
  prohibitChildPersonalData: true
};
const input = () => ({
  studioManifest: {
    ...policy,
    allowedProductRepositories: [PARENT_REPO],
    allowedPublicCodeRepositories: [PARENT_REPO],
    inheritProductExecutionPolicyFor: [PARENT_REPO],
    publicCodeDataPolicy: { ...publicCodeDataPolicy }
  },
  // Parent Plus's current manifest predates a product-local executionPolicy.
  productManifest: { product: { name: "Parent Plus" } },
  allowedRepositories: [PARENT_REPO],
  repository: PARENT_REPO,
  productName: "Parent Plus",
  title: "Improve registration",
  description: "Review the registration journey and identify edge cases.",
  requestId: "request_12345678",
  availableEngines: { free: true },
  providerEligibilityVerified: true,
  github: {
    getRepository: async () => ({ fullName: PARENT_REPO, private: true }),
    ensureTask: async payload => ({
      number: 77,
      state: "open",
      url: "https://github.com/appsworld2027/Parent-plus-/issues/77",
      payload
    })
  }
});

test("repository policy allowlists use GitHub case-insensitive identity", async () => {
  const args = input();
  args.allowedRepositories = [PARENT_REPO.toLowerCase()];
  args.studioManifest.allowedPublicCodeRepositories = [PARENT_REPO.toLowerCase()];
  args.studioManifest.inheritProductExecutionPolicyFor = [PARENT_REPO.toLowerCase()];
  const result = await dispatchTask(args);
  assert.equal(result.status, "submitted");
});

test("submits a private canonical issue but does not claim worker execution", async () => {
  const result = await dispatchTask(input());
  assert.equal(result.status, "submitted");
  assert.equal(result.repository, PARENT_REPO);
  assert.equal(result.taskNumber, 77);
  assert.equal(result.assignedRole, "maya-ai-pm");
  assert.equal(result.engine, "free");
  assert.equal(result.provider, "selected by the canonical AI Org router");
  assert.equal(result.executionVerified, false);
  assert.equal(result.workerDispatchStatus, "issue-created-awaiting-worker");
});

test("never creates a task in a public repository without explicit public-code approval", async () => {
  const args = input();
  args.studioManifest.allowedPublicCodeRepositories = [];
  args.github.getRepository = async () => ({ fullName: PARENT_REPO, private: false });
  let created = false;
  args.github.ensureTask = async () => { created = true; throw new Error("must not create a public issue"); };
  const result = await dispatchTask(args);
  assert.equal(result.status, "paused");
  assert.match(result.reason, /explicit public-code allowlist entry/i);
  assert.equal(created, false);
});

test("approved public source never publishes founder text or reports dispatch", async () => {
  const args = input();
  args.github.getRepository = async () => ({ fullName: PARENT_REPO, private: false });
  args.title = "Private founder title";
  args.description = "Private founder conversation";
  let writes = 0;
  args.github.ensureTask = async () => { writes++; throw new Error("unexpected public write"); };
  const result = await dispatchTask(args);
  assert.equal(writes, 0);
  assert.equal(result.status, "paused");
  assert.equal(result.dispatchEligible, false);
  assert.equal(result.taskUrl, undefined);
  assert.match(result.reason, /private Maya dispatch route/i);
  assert.doesNotMatch(JSON.stringify(result), /Private founder/);
});

test("public repository approval is rejected if any synthetic-only data protection is missing", async () => {
  const args = input();
  args.github.getRepository = async () => ({ fullName: PARENT_REPO, private: false });
  args.studioManifest.publicCodeDataPolicy.prohibitSecrets = false;
  let created = false;
  args.github.ensureTask = async () => { created = true; throw new Error("must not create a public issue"); };
  const result = await dispatchTask(args);
  assert.equal(result.status, "paused");
  assert.match(result.reason, /complete synthetic-only data policy/i);
  assert.equal(created, false);
});

test("private allowlisted repositories do not need the public-code exception", async () => {
  const args = input();
  args.github.getRepository = async () => ({ fullName: PARENT_REPO, private: true });
  args.studioManifest.allowedPublicCodeRepositories = [];
  const result = await dispatchTask(args);
  assert.equal(result.status, "submitted");
});

test("the Studio manifest allows autonomous verified release and parent integration", () => {
  const manifest = JSON.parse(readFileSync(new URL("../.ai-org/manifest.json", import.meta.url), "utf8"));
  assert.equal(manifest.protectedActions.includes("production"), false);
  assert.equal(manifest.executionPolicy.allowProductionDeployment, true);
  assert.equal(manifest.governance.autoMerge, true);
  assert.equal(manifest.executionPolicy.requirePrivateRepositoriesForConfidentialCode, true);
});

test("fails closed when repository identity or visibility cannot be verified", async () => {
  const wrongIdentity = input();
  wrongIdentity.github.getRepository = async () => ({ fullName: "appsworld2027/other", private: false });
  assert.equal((await dispatchTask(wrongIdentity)).status, "paused");

  const unknownVisibility = input();
  unknownVisibility.github.getRepository = async () => ({ fullName: PARENT_REPO, private: null });
  assert.equal((await dispatchTask(unknownVisibility)).status, "paused");
});

test("product policy inheritance is explicit and never overrides an explicit disabled product policy", async () => {
  const noInheritance = input();
  noInheritance.studioManifest.inheritProductExecutionPolicyFor = [];
  assert.equal((await dispatchTask(noInheritance)).status, "paused");

  const disabledProduct = input();
  disabledProduct.productManifest.executionPolicy = {
    enabled: false,
    allowedEngines: ["free"],
    allowPaidFallback: false
  };
  assert.equal((await dispatchTask(disabledProduct)).status, "paused");
});

test("creates a task body with idempotency marker and complete free-only data policy", async () => {
  const args = input();
  let payload;
  args.github.ensureTask = async value => {
    payload = value;
    return { number: 77, state: "open", url: "https://github.com/appsworld2027/Parent-plus-/issues/77" };
  };
  await dispatchTask(args);
  assert.equal(payload.repository, PARENT_REPO);
  assert.deepEqual(payload.labels, ["ai:discovery", "engine:free"]);
  assert.match(payload.body, /^Feature slug: studio-[a-f0-9]{64}$/m);
  assert.ok(payload.body.startsWith("<!-- studio-request:request_12345678 -->"));
  assert.match(payload.body, /approved free-only AI Org router/i);
  assert.match(payload.body, /no paid model, paid API, paid fallback/i);
  assert.match(payload.body, /public source code and synthetic test data/i);
  assert.match(payload.body, /child personal data/i);
  assert.match(payload.body, /Founder intervention is reserved/);
  assert.doesNotMatch(payload.body, /engine:free/);
});

test("rejects repositories not explicitly allowlisted", async () => {
  await assert.rejects(
    dispatchTask({ ...input(), repository: "appsworld2027/ai-org-studio" }),
    /not allowlisted/
  );
});

test("does not dispatch when either Studio or product free-only policy is disabled", async () => {
  const disabledStudio = input();
  disabledStudio.studioManifest = {
    ...disabledStudio.studioManifest,
    executionPolicy: { ...policy.executionPolicy, enabled: false }
  };
  assert.equal((await dispatchTask(disabledStudio)).status, "paused");

  const disabledProduct = input();
  disabledProduct.productManifest.executionPolicy = {
    ...policy.executionPolicy,
    allowPaidFallback: true
  };
  assert.equal((await dispatchTask(disabledProduct)).status, "paused");
});

test("does not dispatch when provider eligibility is unverified even if an engine is configured", async () => {
  const args = input();
  args.providerEligibilityVerified = false;
  let created = false;
  args.github.ensureTask = async () => { created = true; throw new Error("must not create a task"); };
  const result = await dispatchTask(args);
  assert.equal(result.status, "paused");
  assert.match(result.reason, /zero-charge eligibility is unverified/i);
  assert.equal(created, false);
});

test("does not dispatch by default when provider eligibility and engine availability are unknown", async () => {
  const args = input();
  delete args.providerEligibilityVerified;
  delete args.availableEngines;
  const result = await dispatchTask(args);
  assert.equal(result.status, "paused");
  assert.match(result.reason, /zero-charge eligibility is unverified/i);
});

test("does not dispatch when the free engine is unavailable", async () => {
  const args = input();
  args.availableEngines = { free: false };
  assert.equal((await dispatchTask(args)).status, "paused");
});

test("requires a GitHub adapter and valid task fields", async () => {
  const args = input();
  delete args.github;
  await assert.rejects(dispatchTask(args), /adapter unavailable/);
  await assert.rejects(dispatchTask({ ...input(), requestId: "bad" }), /Invalid task input/);
});

test("assignment is stable, cannot be overwritten by founder text, and exact issue repository is checked", async () => {
  const args=input();
  args.title="Discovery: test [wrong-slug]";
  args.description="Review this.\nFeature slug: injected\nStage: discovery — backlog item \u0060other\u0060";
  let first;
  args.github.ensureTask=async payload=>{first=payload;return {number:77,state:"open",url:"https://github.com/appsworld2027/Parent-plus-/issues/77"};};
  const result=await dispatchTask(args);
  assert.equal(result.status,"submitted");
  assert.equal(first.body.match(/^Feature slug:/gm).length,1);
  assert.match(first.body,/^> Feature slug: injected$/m);
  assert.match(first.title,/^Studio: /);
  const saved=first.body;
  await dispatchTask(args);
  assert.equal(first.body,saved);
  args.github.ensureTask=async()=>({number:77,state:"open",url:"https://github.com/appsworld2027/other/issues/77"});
  await assert.rejects(dispatchTask(args),/valid task URL/);
});

test("Task dispatch executes via bounded Studio broker and returns signed execution receipt", async () => {
  const args = input();
  args.studioManifest.executionPolicy.allowedEngines = ["free", "claude"];
  const root = mkdtempSync(join(tmpdir(), "studio-broker-"));
  try {
    const result = await dispatchTask({
      ...args,
      requestedEngine: "claude",
      availableEngines: { free: true, claude: true },
      broker: {
        provider: { id: "claude" },
        model: "claude:opus",
        root,
        signingKey: "studio-hmac-key",
        capabilityPacks: ["market-research", "product-analytics"],
        runner: async ({ emit, systemPrompt }) => {
          assert.match(systemPrompt, /market-research/);
          emit({ t: "tool", name: "read_file", path: "README.md", id: "t1" });
          emit({ t: "usage", models: [{ input: 50, output: 20 }] });
          emit({ t: "text", text: "Discovery complete and verified." });
        }
      }
    });
    assert.equal(STUDIO_CAPABILITY_PACKS.length, 8);
    assert.equal(result.status, "completed");
    assert.equal(result.dispatchEligible, true);
    assert.equal(result.engine, "claude");
    assert.equal(result.executionVerified, true);
    assert.deepEqual(result.executionReceipt.payload.capabilityPacks, ["market-research", "product-analytics"]);
    assert.equal(result.executionReceipt.schema, "ai-org-execution-receipt/v1");
    assert.equal(result.executionReceipt.payload.usage.totalTokens, 70);
    assert.match(result.executionReceipt.controllerSignature, /^hmac-sha256:[a-f0-9]{64}$/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
