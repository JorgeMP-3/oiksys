// OikSys frame v1 · Resultados: how each client went against the period before, and what is wrong now. What the answers mean
// is in results-facts.js, what is open in results-state.js, and results-view.js draws it.
import { data, ended, read, session, band, startFrame } from "./work-frame.js";
import { planeLink } from "./work-model.js";
import { createResults } from "./results-state.js";
import { todayIs } from "./results-facts.js";
import { mountResults } from "./results-view.js";
import R from "./es-results.js";

startFrame();
const has = (id) => (data.catalogue ?? []).some((group) => group.items.some((item) => (item.reads ?? [item.id]).includes(id)));
const at = (query) => location.pathname + (query === "?" ? "" : query);
// Which client and which period this person saw last, in this browser: its reference and never its name or its figures.
const MINE = `ok:results:${data.person?.id ?? ""}`;
const memory = { get: () => { try { return JSON.parse(localStorage.getItem(MINE)); } catch { return null; } }, set: (value) => { try { localStorage.setItem(MINE, JSON.stringify(value)); } catch { /* private mode: it opens the first one */ } } };
// The session is asked once for the whole page, but trying again asks it again: it is who brings the clients.
let tried = false;
const who = async () => { if (!tried) { tried = true; return session(); } return await ended() ? new Promise(() => {}) : read("/auth/session"); };
const results = createResults({ read, session: who, memory, today: todayIs, may: { report: has("results"), ads: has("paid") }, link: (href) => planeLink(href, { plane: data.plane, workspace: data.workspace }),
  address: { search: () => location.search, push: (query) => history.pushState(null, "", at(query)), replace: (query) => history.replaceState(null, "", at(query)) } });

// On a phone the six tabs would take two lines: the band has the chosen one, and it opens the others.
const spot = document.createElement("div");
spot.className = "ok-rs-period";
document.querySelector(".ok-band-end").prepend(spot);
const view = mountResults(document.querySelector("[data-ok-results]"), { results, spot, ads: (data.blocks ?? []).find((block) => block.id === "ads") ?? null });
const top = band({ onView: (key) => (results.state().kind !== "ready" ? null : key === "other" ? view.askDates() : results.choosePeriod(key)) });
let shown = null;
results.subscribe(() => {
  if (results.state().kind !== "ready") return;
  const period = results.period(), client = results.client();
  top.view(period);
  for (const tab of document.querySelectorAll("[data-ok-view]")) { const key = tab.dataset.okView; if (key !== "other") tab.href = results.hrefOf(key); if (key === period && tab !== shown) { shown = tab; tab.scrollIntoView({ block: "nearest", inline: "center" }); } }
  document.title = `${client?.name ?? R.all} · ${R.title} · OikSys`;
});
addEventListener("popstate", results.moved);
results.start();
