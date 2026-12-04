import { execSync } from "node:child_process";

const COMMIT_SHA_REGEX = /^[0-9a-f]{40}$/i;

export function resolveReleaseCommit(env = process.env, { fallbackGit = true } = {}) {
  const candidate = env.RENDER_GIT_COMMIT || env.GIT_COMMIT || env.COMMIT_SHA;
  if (typeof candidate === "string") {
    const trimmed = candidate.trim();
    if (COMMIT_SHA_REGEX.test(trimmed)) {
      return trimmed.toLowerCase();
    }
  }

  if (fallbackGit) {
    try {
      const gitSha = execSync("git rev-parse HEAD", {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
      if (COMMIT_SHA_REGEX.test(gitSha)) {
        return gitSha.toLowerCase();
      }
    } catch {
      // ignore
    }
  }

  return null;
}
