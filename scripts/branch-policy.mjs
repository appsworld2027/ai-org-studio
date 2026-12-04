import { pathToFileURL } from 'node:url';

const TOOLS = [
  { id: 'chatgpt', match: /^chatgpt(?:-|\/|$)/i },
  { id: 'Gemini', match: /^gemini(?:-|\/|$)/i },
  { id: 'Claude', match: /^claude(?:-|\/|$)/i },
];

export function toolForBranch(branch) {
  return TOOLS.find(tool => tool.match.test(String(branch || ''))) || null;
}

export function validateToolBranchName(branch) {
  const name = String(branch || '');
  // GitHub validates ref syntax. Contributor/tool prefixes are descriptive only.
  return { valid: name.length > 0, tool: toolForBranch(name)?.id || null, expectedPrefix: null };
}

export function auditBranchInventory(branchNames) {
  const branches = [...new Set((branchNames || []).filter(name => typeof name === 'string' && name.length > 0))].sort();
  const byTool = Object.fromEntries(TOOLS.map(tool => [tool.id, branches.filter(branch => tool.match.test(branch))]));
  return { ok: true, limit: null, totalBranches: branches.length, byTool, violations: [], invalidNames: [] };
}

async function fetchAllBranches(repository, token) {
  const all = [];
  for (let page = 1; page <= 100; page += 1) {
    const response = await fetch(`https://api.github.com/repos/${repository}/branches?per_page=100&page=${page}`, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' },
    });
    if (!response.ok) throw new Error(`GitHub branch inventory failed: HTTP ${response.status}`);
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error('GitHub returned an invalid branch inventory');
    all.push(...rows.map(row => row.name));
    if (rows.length < 100) return all;
  }
  throw new Error('Branch inventory exceeded the 10,000-ref safety bound');
}

export async function runBranchPolicy(env = process.env) {
  const repository = env.GITHUB_REPOSITORY;
  const token = env.GITHUB_TOKEN;
  if (!repository || !token) throw new Error('GITHUB_REPOSITORY and GITHUB_TOKEN are required');
  const currentBranch = env.GITHUB_EVENT_NAME === 'delete' || env.GITHUB_REF_TYPE === 'tag' ? '' : env.GITHUB_HEAD_REF || (env.GITHUB_REF_NAME === 'main' ? '' : env.GITHUB_REF_NAME || '');
  const branches = await fetchAllBranches(repository, token);
  const report = auditBranchInventory(branches);
  console.log(JSON.stringify({ repository, currentBranch: currentBranch || 'main/default', note: 'Inventory only; no tool-specific naming convention or per-tool branch cap is enforced.', ...report }, null, 2));
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runBranchPolicy().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}