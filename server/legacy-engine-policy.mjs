// Legacy subscription-backed terminal adapters are retained only as deterministic E2E fixtures.
// They must never be exposed by a normal Studio runtime or production deployment.
export function legacyEnginesEnabled(env = process.env) {
  return env?.NODE_ENV !== "production" && env?.STUDIO_TEST_MODE === "1";
}
