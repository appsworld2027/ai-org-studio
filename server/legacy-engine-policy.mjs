// Legacy subscription-backed terminal adapters are retained only as deterministic E2E fixtures.
// They must never be exposed by a normal Studio runtime or production deployment.
export function legacyEnginesEnabled(env = process.env) {
  return env?.NODE_ENV === "test" && env?.STUDIO_TEST_MODE === "1" && env?.STUDIO_E2E_FAKE_ENGINES === "1";
}
