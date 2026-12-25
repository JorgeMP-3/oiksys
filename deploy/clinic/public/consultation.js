import { band, data, send, startFrame } from "/_frame/v1/work-frame.js";
import { ask, button as control } from "/_frame/v1/work-controls.js";

startFrame();
band().view(new URLSearchParams(location.search).get("vista") === "semana" ? "week" : "day");
document.querySelector(".visit[aria-current]")?.scrollIntoView({ block: "nearest" });

// Use the very same grant and version as the row in Inicio. Never resubmit an uncertain write.
const current = document.body.dataset.okCurrent;
const endpoint = data.catalogue?.flatMap(group => group.items).find(item => item.id === current)?.home;
for (const button of document.querySelectorAll("[data-arrival]")) {
  if (!endpoint) { button.hidden = true; continue; }
  button.addEventListener("click", async () => {
    const visit = button.dataset, done = visit.recorded !== "true", revision = Number(visit.revision);
    button.disabled = true;
    const result = await send(endpoint, { id: visit.arrival, revision, done }).catch(() => null);
    if (result?.status !== 200 || result.body?.done !== done || !Number.isSafeInteger(result.body.revision)) {
      if ([401, 403, 404].includes(result?.status)) return location.reload();
      ask({ title: visit.name, text: result?.status === 409 ? visit.changed : visit.failed,
        body: () => control({ label: visit.refresh, click: () => location.reload() }) });
      return;
    }
    visit.recorded = String(done);
    visit.revision = String(result.body.revision);
    button.textContent = done ? visit.undo : visit.label;
    button.setAttribute("aria-label", button.textContent + ": " + visit.name);
    button.disabled = false;
    button.focus({ preventScroll: true });
  });
}
