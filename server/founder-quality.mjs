const repo = "appsworld2027/parent-plus-ai-org";
const api = `repos/${repo}/actions`;
const workflow = `${api}/workflows/quality.yml`;
export const qualityWorkflowUrl = `https://github.com/${repo}/actions/workflows/quality.yml`;
const runUrl = id => `https://github.com/${repo}/actions/runs/${id}`;

export function makeFounderQuality({ gh, ghJson }) {
  let dispatching = false;
  let pendingUntil = 0;
  async function latest() {
    const data = await ghJson(`${workflow}/runs?branch=main&event=workflow_dispatch&per_page=1`);
    if (!Array.isArray(data?.workflow_runs)) throw new Error("GitHub returned no workflow inventory");
    return data.workflow_runs[0] || null;
  }
  return {
    async status() {
      const run = await latest();
      if (!run || !Number.isSafeInteger(run.id) || run.id < 1) return { workflowUrl: qualityWorkflowUrl, run: null };
      const jobs = await ghJson(`${api}/runs/${run.id}/jobs?per_page=100`);
      const found = Array.isArray(jobs?.jobs) ? jobs.jobs : [];
      return {
        workflowUrl: qualityWorkflowUrl,
        run: {
          id: run.id, url: runUrl(run.id), status: run.status, conclusion: run.conclusion,
          sha: run.head_sha, started: run.created_at,
          checks: Object.fromEntries(["quality", "plan-producer-regression", "offline-adapter-probe"].map(name => {
            const job = found.find(value => value.name === name);
            return [name, job?.conclusion || job?.status || "pending"];
          }))
        }
      };
    },
    async start() {
      if (dispatching || Date.now() < pendingUntil) {
        return { status: 409, error: "A quality test was just requested. Refresh its status before starting another." };
      }
      dispatching = true;
      try {
        if ((await ghJson("user"))?.login?.toLowerCase() !== "appsworld2027") {
          return { status: 403, error: "Sign Studio’s GitHub CLI in as appsworld2027 to run this test." };
        }
        const run = await latest();
        if (run && run.status !== "completed") {
          return { status: 409, error: "A manual AI Org quality run is already active." };
        }
        pendingUntil = Date.now() + 60000;
        await gh(["workflow", "run", "quality.yml", "--repo", repo, "--ref", "main", "-f", "offline_fcc_probe=true"]);
        return { status: 202, previousRunId: run?.id ?? null };
      } finally {
        dispatching = false;
      }
    }
  };
}
