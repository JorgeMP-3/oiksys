import { band, data, send, startFrame } from "/_frame/v1/work-frame.js";
import { ask, button as control, doneLine } from "/_frame/v1/work-controls.js";
import { render } from "/_frame/v1/lib/lit-html.js";

startFrame();
band().view(new URLSearchParams(location.search).get("vista") === "semana" ? "week" : "day");
document.querySelector(".visit[aria-current]")?.scrollIntoView({ block: "nearest" });

const status = document.querySelector("[data-arrival-status]");
function confirmation(button = null) {
  render(doneLine({ done: button && {}, name: button?.dataset.confirmation,
    undo: () => button.click(), dismiss: () => { confirmation(); button.focus({ preventScroll: true }); } }), status);
}
confirmation();

// Use the very same grant and version as the row in Inicio. Never resubmit an uncertain write.
const current = document.body.dataset.okCurrent;
const endpoint = data.catalogue?.flatMap(group => group.items).find(item => item.id === current)?.home;
for (const button of document.querySelectorAll("[data-arrival]")) {
  if (!endpoint) { button.hidden = true; continue; }
  button.addEventListener("click", async () => {
    const visit = button.dataset, done = visit.recorded !== "true", revision = Number(visit.revision);
    confirmation();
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
    const state = button.parentElement.querySelector("[data-arrived]");
    if (state) state.hidden = !done;
    button.setAttribute("aria-label", button.textContent + ": " + visit.name);
    button.disabled = false;
    button.focus({ preventScroll: true });
    if (done) confirmation(button);
  });
}
