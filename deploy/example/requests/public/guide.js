// The guide of the demonstration, over any page of the portal: who one is, what comes next and what is real. It only
// moves from one person to another and says what has happened; what is done is done in the page, as anybody would.
import { drafts, read, returned, send } from "/_frame/v1/work-frame.js";
import { icon } from "/_frame/v1/work-controls.js";
import { html, nothing, render } from "/_frame/v1/lib/lit-html.js";
import { together } from "./words.js";
import T from "./texts.js";

const t = T.guide, strip = document.querySelector("[data-rq-guide]"), home = strip.dataset.rqGuide, API = "/api/requests/v1/";
const place = strip.querySelector("[data-rq-next]"), opener = strip.querySelector("[data-rq-open]"), SEEN = "guide-seen";
let story = null, failed = false, busy = false, asked = null;
const step = (id) => home + "step/" + id;

const box = document.createElement("dialog");
box.className = "rq-guide";
box.setAttribute("aria-labelledby", "rq-guide-title");
document.body.append(box);
// On a phone the guide is the page, and not something over it: only so does Safari give the place of its address the
// colour of the guide (seen in its simulator, among nine ways). What a window would do by itself is done here then: the
// page is as it was when it closes, at the same height and with the focus on what opened it, and Escape closes it.
const root = document.documentElement, phone = matchMedia("(max-width: 44.99rem), (max-width: 59.99rem) and (max-height: 30rem) and (orientation: landscape)");
let from = null;
function show() {
  if (phone.matches) { from = scrollY; root.dataset.rqPage = ""; box.show(); scrollTo(0, 0); } else { box.showModal(); box.scrollTop = 0; }
  opener.setAttribute("aria-expanded", "true");
  box.querySelector("h2").focus({ preventScroll: true });
}
function shut() {
  const back = from;
  from = null;
  delete root.dataset.rqPage;
  box.close();
  if (back === null) return;
  scrollTo(0, back);
  opener.focus({ preventScroll: true });
}
box.addEventListener("close", () => opener.setAttribute("aria-expanded", "false"));
box.addEventListener("click", (event) => event.target === box && from === null && shut());
addEventListener("keydown", (event) => { if (event.key !== "Escape" || from === null) return; event.preventDefault(); event.stopPropagation(); shut(); }, { capture: true });
phone.addEventListener("change", () => { if (box.open) { shut(); show(); } });
// It opens by itself once: whoever goes on from here to a step finds the step, not this again.
function open() { drafts.set(SEEN, "1"); draw(); show(); }
opener.addEventListener("click", () => { if (box.open) return shut(); open(); again(); });

const later = async (work) => { if (busy) return; busy = true; failed = false; draw(); try { await work(); } catch { failed = true; } busy = false; await again(); draw(); };
const control = async (body) => { const answer = await send(API + "demo", body); if (answer.status !== 200) throw new Error(String(answer.status)); dispatchEvent(new Event("focus")); };
/** Everything as on the first day, and the first person again. What was half written of the story before leaves with it. */
const restart = () => later(async () => {
  await control({ restart: true });
  try { for (const key of Object.keys(sessionStorage)) if (key.startsWith("ok:draft:")) sessionStorage.removeItem(key); } catch { /* private mode */ }
  location.assign(home + "?rol=" + story.steps[0].who);
  await new Promise(() => {});
});

const name = (one) => (one.skipped ? { draft: t.notDrafted, told: t.notTold }[one.id](one.name) : one.agent ? t.byAgent[one.id](one.agent, one.name) : t.steps[one.id](one.name));
/** The first step is for the agent of whoever asks, while it can work. */
const placeOf = (one) => step(one.id === "ask" && one.agent ? "write" : one.id);
function next() {
  const now = story?.steps.find((one) => one.now);
  if (!now) return nothing;
  if (now.working) return html`<span class="rq-busy" role="status">${t.working}</span>`;
  // Whoever is already that person does it in the page: the guide only takes them to the place.
  return html`<a class="rq-next" href=${placeOf(now)}>${now.who !== story.me ? t.next(now.name) : story.steps[0].now ? t.start : t.go}</a>`;
}
const stepLine = (one, index) => html`<li ?data-done=${one.done} ?data-now=${one.now}><span class="rq-n" aria-hidden="true">${one.done ? icon("check") : index + 1}</span>
  <div><b>${name(one)}${one.done ? html`<span class="ok-sr"> · ${t.done}</span>` : nothing}</b><p>${together(one.text)}</p></div>
  ${!one.now ? nothing : one.working ? html`<p class="rq-on" role="status">${t.working}</p>`
    : one.id === "ask" && one.agent ? html`<div class="rq-both"><a class="rq-do is-now" href=${step("write")}>${t.withAgent}</a><a class="rq-do" href=${step("ask")}>${t.byHand}</a></div>`
    : html`<a class="rq-do is-now" href=${step(one.id)}>${one.who !== story.me ? t.be(one.name) : index ? t.go : t.start}</a>`}</li>`;
const option = ([title, about, does], act) => html`<li><div><b>${title}</b><p>${about}</p></div>${act(does)}</li>`;
const truth = ([title, text], dots = false) => html`<div><dt class=${dots ? "is-dots" : ""}>${title}</dt><dd>${text}</dd></div>`;
function guide() {
  if (!story) return html`<header><h2 id="rq-guide-title" tabindex="-1">${t.title}</h2><button type="button" class="rq-shut" @click=${shut}>${t.close}</button></header><p>${failed ? t.failed : ""}</p>`;
  const { steps, people, agent, acted, other, me, writer } = story, link = (id) => (label) => html`<a class="rq-do" href=${step(id)}>${label}</a>`;
  return html`<header><h2 id="rq-guide-title" tabindex="-1">${t.title}</h2><button type="button" class="rq-shut" @click=${shut}>${t.close}</button></header>
    <div class="rq-intro"><p>${together(story.intro)}</p><p>${t.invented(story.name)}</p></div>
    ${failed ? html`<p class="rq-failed" role="alert">${t.failed}</p>` : nothing}
    <ol class="rq-story">${steps.map(stepLine)}</ol>${steps.every((one) => one.done || one.skipped) ? html`<p role="status">${t.all}</p>` : nothing}
    <h3>${t.more}</h3><ul class="rq-options">
      ${!writer || steps[0].now ? nothing : option([t.write[0], t.write[1](writer), t.write[2]], link("write"))}
      ${option(t.order, link("order"))}
      ${agent ? html`<li><div><b>${t.agents(agent.name)}</b><p>${t.agentsAbout}</p></div><div class="rq-modes" role="group" aria-label=${agent.name}>${Object.entries(t.modes).map(([mode, label]) => html`<button type="button" aria-pressed=${String(agent.mode === mode)} ?disabled=${busy} @click=${() => { asked = mode; later(() => control({ area: agent.area, mode })); }}>${label}</button>`)}</div>${asked === "on" && agent.mode === "off" && !busy ? html`<p role="status">${t.notConnected}</p>` : nothing}</li>` : nothing}
      ${other ? html`<li><div><b>${t.other}</b></div><a class="rq-do" href=${other}>${t.openOther}</a></li>` : nothing}
      <li><div><b>${t.restart}</b><p>${t.restartAbout}${acted === false ? " " + t.restartQuota : ""}</p></div><button type="button" class="rq-do" ?disabled=${busy} @click=${restart}>${t.restart}</button></li></ul>
    <h3>${t.people}</h3><ul class="rq-people">${people.map((one) => html`<li><a href=${home + "?rol=" + one.key} aria-current=${one.key === me ? "true" : nothing}><span>${one.name}</span><small>${one.key === me ? t.isYou : one.area}</small></a></li>`)}</ul>
    <h3>${t.truth}</h3><dl class="rq-truth">${truth(t.real)}${acted == null ? nothing : truth(acted ? t.acted : t.actedNot)}${truth([t.made[0], t.made[1] + (acted == null ? "" : acted ? t.stays : t.leaves)])}${truth(t.dots, true)}</dl>`;
}
// The guide is drawn also while it is closed: whoever opens it sees at once the same as in the strip.
function draw() { render(next(), place); render(guide(), box); }

let last = 0;
/** What is open below: the story goes on when what somebody is told has been in front of them. */
function here() {
  const all = new URLSearchParams(location.pathname === home ? location.search : "");
  const open = new URLSearchParams(["ver", "item"].filter((key) => all.has(key)).map((key) => [key, all.get(key)]));
  return open.size ? "?" + open : "";
}
const reached = () => story?.steps.map((one) => one.done).join();
async function again() {
  last = Date.now();
  const before = reached();
  try { story = await read(API + "guide" + here()); failed = false; } catch { if (!story) failed = true; }
  draw();
  // The page below reads again then too, so that both say the same.
  if (before !== undefined && before !== reached()) dispatchEvent(new Event("requests:moved"));
}
returned(again);
addEventListener("requests:changed", again);
// While an agent is working, or has just said it, the next step comes by itself.
const soon = () => story?.steps.some((one) => one.working || (one.now && one.id === "close" && one.agent && here().includes("ver=")));
setInterval(() => { if (!document.hidden && Date.now() - last >= (soon() ? 1500 : 5000)) again(); }, 500);
await again();
// The first time, whoever opens the link sees what this is before anything else.
if (!drafts.get(SEEN) && story && !story.steps.some((one) => one.done)) open();
