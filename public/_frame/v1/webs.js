// Webs in the frame. Only an upload has a body other than JSON.
import { ask } from "./session.js";
import { band, csrf, data, read, returned, send, session, startFrame } from "./work-frame.js";
import { createWebs } from "./webs-state.js";
import { mountWebs } from "./webs-view.js";
import W from "./es-webs.js";

export async function upload(url, body) {
  const response = await ask(url, { method: "POST", signal: AbortSignal.timeout(65_000),
    headers: { "content-type": "application/gzip", "x-csrf-token": await csrf() }, body });
  return { status: response.status, body: await response.json().catch(() => null) };
}

startFrame();
const address = { search: () => location.search, push: (query) => history.pushState(null, "", location.pathname + query), replace: (query) => history.replaceState(null, "", location.pathname + query) };
const webs = createWebs({ read, send, session, ingest: upload, address });
const view = mountWebs(document.querySelector("[data-ok-webs]"), webs, data);
const top = band({ onAction: view.create, onBack: () => webs.open() });
webs.subscribe(() => {
  const { kind, webs: list, place, caps } = webs.state;
  top.count(kind === "ready" ? list.length : null);
  top.offer(caps.can_add === true);
  top.open(kind === "ready" && place.kind !== "list");
  document.title = W.titleOf(place.kind === "admin" ? W.admin : webs.current()?.name);
  view.draw();
});
addEventListener("popstate", () => { view.close(); webs.moved(); });
returned(webs.fresh);
webs.start();
