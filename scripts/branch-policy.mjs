import { pathToFileURL } from "node:url";

const TOOLS = [
  { id: "chatgpt", prefix: "chatgpt-", match: /^chatgpt(?:-|\/|$)/i },
  { id: "Gemini", prefix: "Gemini-", match: /^gemini(?:-|\/|$)/i },
  { id: "Claude", prefix: "Claude-", match: /^claude(?:-|\/|$)/i },
];

export function toolForBranch(branch) {
  return TOOLS.find(tool => tool.match.test(String(branch || ""))) || null;
}

export function validateToolBranchName(branch) {
  const tool = toolForBranch(branch);
  if (!tool) return { valid: true, tool: null };
  const purpose = String(branch).startsWith(tool.prefix) ? String(branch).slice(tool.prefix.length) : "";
  return {
    valid: /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(purpose),
    tool: tool.id,
    expectedPrefix: tool.prefix,
  };
}

export function auditBranchInventory(branchNames, limit = 3) {
  const branches = [...new Set((branchNames || []).filter(name => typeof name === "string"))].sort();
  const byTool = Object.fromEntries(TOOLS.map(tool => [
    tool.id,
    branches.filter(branch => tool.match.test(branch)),
  ]));
  const violations = Object.entries(byTool)
    .filter(([, refs]) => refs.length > limit)
    .map(([tool, refs]) => ({ tool, count: refs.length, limit, branches: refs }));
  const invalidNames = branches
    .map(branch => ({ branch, ...validateToolBranchName(branch) }))
    .filter(item => item.tool && !item.valid);
  return { ok: violations.length === 0 && invalidNames.length === 0, limit, totalBranches: branches.length, byTool, violations, invalidNames };
}

async function fetchAllBranches(repository, token) {
  const all = [];
  for (let page = 1; page <= 100; page += 1) {
    const response = await fetch(`https://api.github.com/repos/${repository}/branches?per_page=100&page=${page}`, {
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
      },
    });
    if (!response.ok) throw new Error(`GitHub branch inventory failed: HTTP ${response.status}`);
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error("GitHub returned an invalid branch inventory");
    all.push(...rows.map(row => row.name));
    if (rows.length < 100) return all;
  }
  throw new Error("Branch inventory exceeded the 10,000-ref safety bound");
}

export async function runBranchPolicy(env = process.env) {
  const repository = env.GITHUB_REPOSITORY;
  const token = env.GITHUB_TOKEN;
  if (!repository || !token) throw new Error("GITHUB_REPOSITORY and GITHUB_TOKEN are required");
  const currentBranch = env.GITHUB_EVENT_NAME === "delete" || env.GITHUB_REF_TYPE === "tag" ? "" : env.GITHUB_HEAD_REF || (env.GITHUB_REF_NAME === "main" ? "" : env.GITHUB_REF_NAME || "");
  const nameCheck = currentBranch ? validateToolBranchName(currentBranch) : { valid: true, tool: null };
  if (!nameCheck.valid) throw new Error(`Invalid ${nameCheck.tool} branch name "${currentBranch}". Expected prefix ${nameCheck.expectedPrefix} followed by a lowercase purpose slug.`);
  const branches = await fetchAllBranches(repository, token);
  const report = auditBranchInventory(branches, 3);
  console.log(JSON.stringify({ repository, currentBranch: currentBranch || "main/default", ...report }, null, 2));
  if (!report.ok) {
    const details = [
      ...report.violations.map(item => `${item.tool}: ${item.count} remote refs (maximum ${item.limit}): ${item.branches.join(", ")}`),
      ...report.invalidNames.map(item => `Invalid branch name: ${item.branch} (expected ${item.expectedPrefix}<purpose>)`),
    ];
    throw new Error(`Zero Unmerged Branch Policy failed. ${details.join("; ")}. Merged refs still count; retire only after verifying integration and authorization.`);
  }
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runBranchPolicy().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
