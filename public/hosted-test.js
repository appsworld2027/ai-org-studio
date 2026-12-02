const find = id => document.getElementById(id);
const status = find("status");
const access = find("access");
const quality = find("quality");
const start = find("start");
let waitingFor;
let checksTimer;
let waitDeadline;

async function api(path, options) {
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok) throw Object.assign(Error(data.error || "Request failed"), { status: response.status });
  return data;
}
async function refresh() {
  clearTimeout(checksTimer);
  try {
    const { run, canRun, login } = await api("/api/quality");
    access.hidden = true;
    find("account").textContent = `Signed in as ${login}`;
    quality.hidden = false;
    start.hidden = !canRun;
    const waitExpired = waitingFor !== undefined && Date.now() >= waitDeadline &&
      (run?.id ?? null) === waitingFor;
    if (waitingFor !== undefined && ((run?.id ?? null) !== waitingFor || waitExpired)) waitingFor = undefined;
    start.disabled = waitingFor !== undefined || Boolean(run && run.status !== "completed");
    status.textContent = waitingFor !== undefined ? "GitHub accepted the request. Waiting for the new run…" : "";
    if (waitExpired) status.textContent = "The new run has not appeared yet. Check GitHub Actions before retrying.";
    find("run").textContent = run ? `Run #${run.id} · ${run.sha?.slice(0, 7)} · ${run.conclusion || run.status}` : "No manual quality runs found.";
    find("checks").replaceChildren(...Object.entries(run?.checks || {}).map(([name, result]) => {
      const item = document.createElement("li");
      item.textContent = `${name} · ${result}`;
      return item;
    }));
    const evidence = find("evidence");
    evidence.hidden = !run;
    if (run) evidence.href = run.url;
    if ((run && run.status !== "completed") || waitingFor !== undefined) checksTimer = setTimeout(refresh, 12000);
  } catch (error) {
    if (error.status === 401) {
      access.hidden = false;
      quality.hidden = true;
    }
    const signinError = new URLSearchParams(location.search).get("signin");
    status.textContent = signinError === "denied" ? "This GitHub account has not been approved." : error.message;
  }
}
find("logout").addEventListener("click", async () => {
  try {
    await api("/api/logout", { method: "POST" });
    location.replace("/");
  } catch (error) {
    status.textContent = error.message;
  }
});
find("refresh").addEventListener("click", refresh);
start.addEventListener("click", async () => {
  start.disabled = true;
  try {
    const result = await api("/api/quality", { method: "POST" });
    waitingFor = result.previousRunId;
    waitDeadline = Date.now() + 120000;
    await refresh();
  } catch (error) {
    status.textContent = error.message;
    start.disabled = false;
  }
});
if (location.hash) history.replaceState(null, "", location.pathname + location.search);
void refresh();
