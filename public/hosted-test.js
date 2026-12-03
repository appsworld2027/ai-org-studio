const find = id => document.getElementById(id);
const status = find("status");
const access = find("access");
const quality = find("quality");
const start = find("start");
let waitingFor;
let checksTimer;
let waitDeadline;
let featureRun;
let featureTimer;
let featureGeneration = 0;
let featureLookupUntil = 0;

async function refreshFeature() {
  const generation = featureGeneration;
  const id = featureRun;
  if (!id) return;
  clearTimeout(featureTimer);
  try {
    const run = await api(`/api/features/${id}`);
    if (generation !== featureGeneration || id !== featureRun) return;
    const evidence = find("feature-evidence");
    evidence.href = run.url;
    evidence.hidden = false;
    find("feature-status").textContent = run.status !== "completed" ? `AI Org intake #${run.id} · ${run.status}` :
      run.conclusion === "success" ? "AI Org recorded the request. Discovery and implementation are pending." :
        `AI Org intake ended with status ${run.conclusion || "unknown"}.`;
    const pilotLink = find("feature-pilot-evidence");
    pilotLink.hidden = !run.pilot;
    if (run.pilot) {
      pilotLink.href = run.pilot.url;
      find("feature-status").textContent = run.pilot.status !== "completed" ? `AI Org pilot #${run.pilot.id} · ${run.pilot.status}` :
        run.pilot.conclusion === "success" ? "AI Org verified the approved reminder preset. The reviewed preview is available above." :
          `AI Org pilot ended with status ${run.pilot.conclusion || "unknown"}. Open the evidence for details.`;
    }
    const lookingForPilot = run.conclusion === "success" && !run.pilot && Date.now() < featureLookupUntil;
    if (run.status !== "completed" || lookingForPilot || (run.pilot && run.pilot.status !== "completed")) {
      featureTimer = setTimeout(refreshFeature, 8000);
    }
  } catch (error) {
    if (generation === featureGeneration && id === featureRun) {
      find("feature-status").textContent = error.message;
    }
  }
}

find("feature-form").addEventListener("submit", async event => {
  event.preventDefault();
  const button = find("feature-submit");
  const input = find("feature-idea");
  if (button.disabled) return;
  button.disabled = true;
  featureGeneration++;
  featureRun = undefined;
  sessionStorage.removeItem("studio.featureRun");
  clearTimeout(featureTimer);
  find("feature-refresh").hidden = true;
  find("feature-evidence").hidden = true;
  find("feature-pilot-evidence").hidden = true;
  find("feature-status").textContent = "Sending the request to AI Org…";
  try {
    const result = await api("/api/features", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idea: input.value }),
    });
    featureRun = result.id;
    featureLookupUntil = Date.now() + 90000;
    sessionStorage.setItem("studio.featureRun", String(result.id));
    input.value = "";
    find("feature-evidence").href = result.url;
    find("feature-evidence").hidden = false;
    find("feature-refresh").hidden = false;
    await refreshFeature();
  } catch (error) {
    find("feature-status").textContent = error.status >= 500 || !error.status ?
      "Intake could not be confirmed. Check GitHub Actions before resubmitting." : error.message;
  } finally {
    button.disabled = false;
  }
});

async function api(path, options) {
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok) throw Object.assign(Error(data.error || "Request failed"), { status: response.status });
  return data;
}
async function refresh() {
  clearTimeout(checksTimer);
  try {
    const { run, canRun, canSubmitFeature, login } = await api("/api/quality");
    find("feature").hidden = !canSubmitFeature;
    if (canSubmitFeature && !featureRun) {
      const saved = sessionStorage.getItem("studio.featureRun");
      if (/^[1-9]\d{0,15}$/.test(saved || "")) {
        featureRun = Number(saved);
        featureLookupUntil = Date.now() + 90000;
        find("feature-refresh").hidden = false;
        void refreshFeature();
      }
    }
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
      find("feature").hidden = true;
      featureGeneration++;
      clearTimeout(featureTimer);
    }
    const signinError = new URLSearchParams(location.search).get("signin");
    status.textContent = signinError === "denied" ? "This GitHub account has not been approved." : error.message;
  }
}
find("feature-refresh").addEventListener("click", refreshFeature);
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
