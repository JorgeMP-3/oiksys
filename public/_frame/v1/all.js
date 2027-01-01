// Aplicaciones shares Inicio's reads, its ordering and the layer that takes an answer.
// Every source paints on its own. Coming back to the tab supersedes any older read.
import { render } from "./lib/lit-html.js";
import { data, drafts, leaving, PAGES, read, returned, send, session, startFrame } from "./work-frame.js";
import { homeReads } from "./home-reads.js";
import { listsOf, flat, ofDay, localDay, isAbsent } from "./home-model.js";
import { createDecisions, sentOnLeaving } from "./decisions.js";
import { perform } from "./work-actions.js";
import { asking, namedSentence, readAdministrators } from "./admins-model.js";
import { readDepartureSummary } from "./departure-programs.js";
import { applicationsView } from "./all-view.js";
import { myPages } from "./my-pages.js";
import { teamTools } from "./tools-team.js";
import T from "./es-work.js";

const root = document.querySelector("[data-ok-applications]");
const group = (id) => data.catalogue.find((one) => one.id === id)?.items ?? [];
const apps = group("applications"), pages = group("pages"), tools = group("tools");
const admin = pages.find((one) => one.id === "administration"), gallery = pages.find((one) => one.id === "tools");
const { sources } = homeReads({ data, pages: PAGES, read: shared });
const campaign = apps.find((one) => one.id === "campaigns" && one.home);
const calendar = apps.find((one) => one.id === "appointments" && one.home);
const tasks = apps.find((one) => one.id === "plane-tasks" && one.home);
const plane = apps.find((one) => one.id === "plane" && one.out) ?? (tasks?.program ? { ...tasks, href: tasks.program, label: T.all.plane, out: true } : null);
const plan = !tasks && plane && (sources.tasks || data.notes.includes("connect_plane")) ? plane : null;
const other = apps.filter((one) => !one.out && ![campaign, calendar, tasks].includes(one));
const outside = apps.filter((one) => one.out && one !== plan && !(one === plane && tasks));
const reads = new Map(), state = new Map(), latest = new Map();
const today = () => localDay(new Date(), data.time_zone);
let clients, answered = false, day = today();

// Several applications can send a client by id only. One directory read supplies all their names and marks.
function shared(url, options) {
  if (url === "/api/bff/v1/my-clients") return clients ??= read(url, { timeout: 3000 });
  const reading = read(url, { timeout: 8000, ...options });
  // Use Inicio's validation of pictures, people and clients for the last activity too.
  if (url === campaign?.home) return reading.then((body) => body?.latest ? { ...body, recent: body.latest } : body);
  return reading;
}
for (const app of apps) {
  const source = sources["app:" + app.id];
  if (app.home && source && app.id !== "adverts") reads.set(app, source);
}
if (plan) reads.set(plan, data.notes.includes("connect_plane") ? async () => ({ connect: (await session()).plane_connectable === true }) : sources.tasks);

const find = (key) => state.get(campaign)?.rows?.find((one) => one.key === key);
const decisions = createDecisions({ ready: session, run: ({ key, press, id }) => {
  // A refresh may have shown another version or taken this piece away during the six seconds.
  const row = find(key);
  if (!row?.answering) return { ok: false, problem: { kind: "gone" } };
  if (row.answering.revision !== press.revision) return { ok: false, problem: { kind: "changed" } };
  return perform(send, "answer", { id, press });
} });
sentOnLeaving(decisions, { out: leaving });
const whom = asking({ names: async () => namedSentence("{who}", (await readAdministrators()).filter((name) => name !== data.person.name), T.clients.admins),
  anyone: T.clients.anyone, tell: draw });
const mine = myPages(draw);
const team = teamTools({ tools, gallery, draw });
const visible = (row) => !["held", "sending", "done"].includes(decisions.of(row.key)?.kind);
async function open(key, back) {
  const { openLayer } = await import("./layer.js");
  if (document.querySelector(".ok-layer[open]")) return;
  const series = state.get(campaign)?.rows?.filter(visible) ?? [];
  if (series.some((one) => one.key === key)) await openLayer({ series, at: key, decisions, back, find,
    reread: async () => { await latest.get(campaign); return (id) => Boolean(find(id)); } });
}
function undo() {
  const one = decisions.undo();
  if (one?.words) open(one.key, one);
}
let hush;
decisions.subscribe(() => {
  const last = decisions.last();
  clearTimeout(hush);
  if (last?.kind === "done") {
    answered = true;
    drafts.set(`layer:${last.key}:${last.answer}`, "");
    hush = setTimeout(decisions.dismiss, 3600);
    load(campaign);
  }
  if (last?.kind === "refused") load(campaign);
  draw();
});

function draw() {
  render(applicationsView({ data, campaign, answered, calendar, tasks: tasks ?? plan, plane, other, outside, state, load, open, visible, decisions, undo, admin, departure: state.get(admin), whom, team, mine }), root);
}
async function work(app) {
  const result = await reads.get(app)();
  if (result.connect !== undefined) return { connect: result.connect };
  const lists = listsOf(result, { timeZone: data.time_zone });
  const rows = app === calendar ? ofDay(lists, today()) : app === campaign || app === tasks || app === plan ? flat(lists, "mine") : result.filter((row) => row.kind !== "withdrawn");
  const latest = app === campaign ? result.recent.filter((row) => row.picture).slice(0, 3) : [];
  const shown = [...rows, ...latest];
  if (shown.some((row) => row.client?.id)) {
    const known = await shared("/api/bff/v1/my-clients").catch(() => null);
    const byId = new Map(known?.clients?.map((one) => [one.id, one]));
    for (const row of shown) if (byId.has(row.client?.id)) row.client = byId.get(row.client.id);
  }
  return { rows, latest, partial: Boolean(result.partial.length || result.missing.length || result.lacking.length || result.more.length) };
}
function load(app) {
  if (state.get(app)?.down) { state.delete(app); draw(); }
  // An installed application can open without offering a summary here.
  const task = work(app).catch(error => isAbsent(error) ? { absent: true } : { down: true }).then((answer) => {
    if (latest.get(app) !== task) return;
    state.set(app, answer);
    if (app === campaign) for (const row of answer.rows ?? []) {
      const prior = decisions.of(row.key);
      if (prior?.kind === "done" && row.answering && prior.press.revision !== row.answering.revision) decisions.forget(row.key);
    }
    draw();
  });
  latest.set(app, task);
  return task;
}
function refresh() {
  day = today();
  clients = null;
  if (admin) {
    const task = readDepartureSummary(read);
    latest.set(admin, task);
    task.then(summary => {
      if (latest.get(admin) !== task) return;
      state.set(admin, summary);
      draw();
    });
  }
  return Promise.all([...reads.keys()].map(load).concat(team.refresh(), mine.refresh()));
}

root.replaceChildren();
root.classList.add("is-live");
draw();
startFrame();
// The profile can point here before the section exists or the work above it has its height.
refresh().then(() => {
  if (location.hash === "#sin-conectar" && document.activeElement === document.body) {
    root.querySelector(".ok-plan")?.scrollIntoView({ block: "nearest" });
  }
});
returned(refresh);
setInterval(() => { if (!document.hidden) day === today() ? draw() : refresh(); }, 60_000);
document.addEventListener("keydown", (event) => {
  if (event.defaultPrevented || event.repeat || document.querySelector("dialog[open], details[open]") || event.target !== document.body) return;
  if (event.key === "Enter" && !event.ctrlKey && !event.metaKey && !event.altKey) root.querySelector(".ok-lead-do button")?.click();
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && decisions.held()) { event.preventDefault(); undo(); }
});
