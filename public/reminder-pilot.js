const filters = document.getElementById("filters");
const reminders = document.getElementById("reminders");
const status = document.getElementById("reminder-status");
const initial = [
  { title: "Review the weekly plan", completed: false },
  { title: "Send the meeting notes", completed: true },
  { title: "Book a workspace", completed: false },
];
let items = initial;
try {
  const saved = JSON.parse(localStorage.getItem("studio.reminder-pilot"));
  if (Array.isArray(saved) && saved.length === initial.length && saved.every((item, index) =>
    item?.title === initial[index].title && typeof item.completed === "boolean")) items = saved;
} catch {
  // The synthetic baseline remains available when browser storage is disabled.
}

async function start() {
  const response = await fetch("/pilot/reminders/config");
  if (!response.ok) throw Error("The reviewed pilot could not be loaded.");
  const config = await response.json();
  let filter = config.defaultFilter;
  const buttons = Object.entries(config.filters).map(([id, rule]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = rule.label;
    button.addEventListener("click", () => {
      filter = id;
      render();
    });
    filters.append(button);
    return [id, button];
  });
  function render() {
    const rule = config.filters[filter];
    const activeElement = document.activeElement;
    const selected = items.filter(item => rule.completed === null || item.completed === rule.completed);
    for (const [id, button] of buttons) button.setAttribute("aria-pressed", String(id === filter));
    reminders.replaceChildren(...selected.map(item => {
      const row = document.createElement("li");
      const label = document.createElement("label");
      const toggle = document.createElement("input");
      toggle.type = "checkbox";
      toggle.checked = item.completed;
      toggle.addEventListener("change", () => {
        item.completed = toggle.checked;
        try { localStorage.setItem("studio.reminder-pilot", JSON.stringify(items)); } catch { /* current view still works */ }
        const focusTarget = config.filters[filter].completed === null ? null : buttons.find(([id]) => id === filter)?.[1];
        render();
        focusTarget?.focus();
      });
      label.append(toggle, item.title);
      row.append(label);
      if (activeElement?.type === "checkbox" && activeElement.parentElement?.textContent === item.title) queueMicrotask(() => toggle.focus());
      return row;
    }));
    status.textContent = selected.length ? `${selected.length} ${selected.length === 1 ? "reminder" : "reminders"}` : rule.emptyMessage;
  }
  render();
}
start().catch(error => { status.textContent = error.message; });
