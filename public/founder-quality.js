(() => {
  const start = document.getElementById("founderQualityStart");
  const refresh = document.getElementById("founderQualityRefresh");
  const status = document.getElementById("founderQualityStatus");
  const checks = document.getElementById("founderQualityChecks");
  const evidence = document.getElementById("founderQualityRun");
  let timer;
  let waitingForNew = false;
  let previousRunId = null;
  let polls = 0;
  let starting = false;
  let refreshing = false;
  let lastActive = false;

  async function request(method) {
    const response = await fetch("/api/founder-quality", { method });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Studio could not load the quality test.");
    return data;
  }

  async function update() {
    if (refreshing || starting) return;
    refreshing = true;
    clearTimeout(timer);
    try {
      const { run } = await request("GET");
      if (waitingForNew && (!run || run.id === previousRunId)) {
        if (++polls < 12) {
          timer = setTimeout(update, 5000);
          return;
        }
        waitingForNew = false;
        status.textContent = "GitHub accepted the request, but a new run is not visible yet. Refresh before submitting again.";
        return;
      }
      waitingForNew = false;
      lastActive = Boolean(run && run.status !== "completed");
      status.textContent = run
        ? `Latest manual run #${run.id} · ${String(run.sha || "").slice(0, 7)} · ${run.conclusion || run.status}`
        : "No manual AI Org quality runs found.";
      evidence.hidden = !run;
      if (run) evidence.href = run.url;
      checks.replaceChildren(...Object.entries(run?.checks || {}).map(([name, result]) => {
        const item = document.createElement("li");
        item.textContent = `${name} · ${result}`;
        return item;
      }));
      if (lastActive) timer = setTimeout(update, 10000);
    } catch (error) {
      status.textContent = error.message;
      waitingForNew = false;
    } finally {
      refreshing = false;
      start.disabled = waitingForNew || lastActive;
    }
  }

  start.addEventListener("click", async () => {
    if (starting || refreshing) return;
    starting = true;
    start.disabled = true;
    status.textContent = "Requesting the offline quality test…";
    try {
      ({ previousRunId } = await request("POST"));
      waitingForNew = true;
      polls = 0;
      evidence.hidden = true;
      checks.replaceChildren();
      status.textContent = "GitHub accepted the request. Waiting for the new run…";
    } catch (error) {
      status.textContent = error.message;
    } finally {
      starting = false;
      start.disabled = waitingForNew || lastActive;
    }
    if (waitingForNew) await update();
  });
  refresh.addEventListener("click", update);
  document.getElementById("tab-agents").addEventListener("click", update);
})();
