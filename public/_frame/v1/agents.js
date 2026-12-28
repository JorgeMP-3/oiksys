// OikSys frame v1 · My profile → «Mi agente»: how the person connects an agent, the ones they have and «Desconectar»
// (docs/contracts/oiksys-agent-connections-v1.md). profile.js loads it only where the session says that the door is open.
// It says that an agent is disconnected only when the server has said so, and when it does not answer, that it is not known.
import { ask } from "./session.js";
import { el, fold, loadingRows } from "./dom.js";
import { nameAdministrators } from "./admins-model.js";
import { AGENTS, LINES, agentsView, endedNow, mayDo, serverName, when } from "./agents-model.js";
import T from "./es.js";

const t = T.agent.door, FIRST = 5;
const button = (text, act, look = "", attrs = {}) => { const node = el("button", { class: `ok-btn is-sm${look}`, type: "button", text, ...attrs }); node.addEventListener("click", act); return node; };
const fact = (name, value) => [el("dt", { text: name }), el("dd", { text: value })];

/** @param {{ host: HTMLElement, session: object, askAdministrators: typeof ask }} o  `host`: [data-ok-agents], with the company's name */
export function mountAgents({ host, session, askAdministrators }) {
  // The whole section is of the agents in a company without the guides; elsewhere, only this part of it.
  const list = host.querySelector("[data-ok-agents-list]"), alone = host.closest("[data-ok-agents-only]");
  const show = (on) => { host.hidden = !on; if (alone) alone.hidden = !on; };
  // `said` stays while the rest is drawn again, so that a screen reader hears what changes in it.
  const said = el("p", { role: "status", tabindex: "-1", hidden: true }), body = el("div", { class: "ok-form" });
  list.replaceChildren(said, body);
  show(true);
  const say = (text, look = "", focus = false) => { said.className = `ok-alert ${look}`.trim(); said.textContent = text; said.hidden = !text; if (text && focus) said.focus(); };

  // `known`: the ones connected the last time the server said, and `shown`, that answer. `doubt`: the one whose end is not
  // known yet. `question`: closes the one that is open; while there is one, or an end is on its way, nothing that nobody
  // asked for is drawn under the person's hand. `another`: the fold of connecting one more.
  let run = 0, known = null, shown = "", doubt = null, question = null, another = null, chosen = Object.keys(LINES)[0];

  async function send(url, options = {}) {
    try {
      const response = await ask(url, { signal: AbortSignal.timeout(15_000), ...options });
      // An answer that nobody reads keeps its connection open: it is let go.
      if (!response.ok) response.body?.cancel().catch(() => {});
      return { status: response.status, body: response.ok ? await response.json() : null };
    } catch { return { status: 0, body: null }; }
  }

  // `asked`: the person wants to know whether the one they are connecting is already there.
  async function load({ quiet = false, asked = false } = {}) {
    const mine = ++run;
    if (!quiet) { shown = ""; list.setAttribute("aria-busy", "true"); body.replaceChildren(loadingRows(t.loading)); }
    const view = agentsView(await send(AGENTS));
    // A read that nobody asked for draws nothing over a question that was opened meanwhile.
    if (mine !== run || (quiet && !asked && question)) return;
    list.removeAttribute("aria-busy");
    show(view.kind !== "hidden");
    if (view.kind === "hidden") return body.replaceChildren();
    if (view.kind === "down") {
      known = null;
      say("");
      return body.replaceChildren(el("div", { class: "ok-state", role: "alert" }, el("p", { text: doubt ? t.unknown(doubt.program) : t.down }), button(T.frame.retry, () => load())));
    }
    const fresh = known && view.connected.filter((one) => !known.has(one.id));
    known = new Set(view.connected.map((one) => one.id));
    // The same answer leaves the page as the person has it, with what they had open.
    const same = quiet && shown === JSON.stringify(view);
    shown = JSON.stringify(view);
    if (!same) draw(view, another?.open === true && !fresh?.length);
    if (doubt) {
      // Only a list that has arrived says how it ended.
      const { id, program } = doubt;
      doubt = null;
      return known.has(id) ? say(t.still(program), "is-bad", true) : say(t.done(program), "is-good", true);
    }
    if (fresh?.length) return say(fresh.map((one) => t.arrived(one.program)).join(" "), "is-good", asked);
    if (asked) say(t.notYet, "", true);
  }

  async function end(agent) {
    const read = await send(`${AGENTS}/${agent.id}`, { method: "DELETE", headers: { "X-CSRF-Token": session.csrf_token } });
    doubt = agent;
    if (!endedNow(read, agent.id)) return load();
    // The server has said it: whatever the next read says, or if it does not arrive, this one has ended.
    doubt = null;
    await load();
    if (!host.hidden) say(t.done(agent.program), "is-good", true);
  }

  function agentRow(agent, may) {
    const since = when(agent.since);
    const first = el("p", {}, button(t.end, () => choose(true), "", { "aria-label": t.endOf(agent.program, since) }));
    const yes = button(t.confirm, () => { if (yes.disabled) return; yes.disabled = no.disabled = true; yes.textContent = t.ending; say(""); end(agent); }, " is-primary"), no = button(t.cancel, () => choose(false), " is-quiet");
    const asking = el("div", { class: "ok-form", role: "group", "aria-label": t.endOf(agent.program, since), hidden: true }, el("p", { text: t.ask(agent.program) }), el("p", {}, yes, " ", no));
    // One question at a time: another one that was open closes.
    const choose = (open) => {
      if (open) question?.();
      question = open ? () => choose(false) : null;
      asking.hidden = !open;
      first.hidden = open;
      (open ? no : first.children[0]).focus();
    };
    return el("li", { class: "ok-item" }, el("div", { class: "ok-block" },
      el("div", { class: "ok-item-title" }, agent.program, !agent.verified && " ", !agent.verified && el("span", { class: "ok-badge is-warn", text: t.unverified })),
      el("dl", { class: "ok-facts" }, ...fact(t.may, mayDo(agent, may)), ...fact(t.since, since),
        ...fact(t.used, agent.used === null ? t.never : when(agent.used)), ...fact(t.from, agent.goesTo ?? t.device)),
      first, asking));
  }

  function connectPart({ address, may, connected }, open) {
    another = null;
    const title = connected.length ? t.another : t.connect;
    if (!may) {
      const denied = el("p", { text: t.denied });
      nameAdministrators(denied, t.deniedNamed, T.admins, askAdministrators);
      return el("div", { class: "ok-card ok-block" }, el("h3", { class: "ok-label", text: title }), denied);
    }
    const steps = el("ol", { class: "ok-prose" }), name = serverName(host.dataset.okAgents);
    const choices = Object.entries(LINES).map(([id, [label]]) => { const node = el("button", { type: "button", text: label }); node.addEventListener("click", () => choose(id)); return [id, node]; });
    const choose = (id) => {
      chosen = id;
      for (const [other, node] of choices) node.setAttribute("aria-pressed", String(other === id));
      const [label, line] = LINES[id], code = el("code", { text: line(name, address) });
      const copy = button(T.connect.copy, async () => {
        try { await navigator.clipboard.writeText(code.textContent); copy.textContent = T.connect.copied; } catch { copy.textContent = T.connect.copyFailed; getSelection()?.selectAllChildren(code); }
        setTimeout(() => { copy.textContent = T.connect.copy; }, 2000);
      });
      steps.replaceChildren(el("li", {}, t.paste(label), el("div", { class: "ok-copy" }, code, copy)), ...t.steps.map((text) => el("li", { text })));
    };
    choose(chosen);
    const parts = [el("div", { class: "ok-form-row" }, el("div", { class: "ok-field" }, el("span", { class: "ok-field-label", text: t.which }), el("div", { class: "ok-seg", role: "group", "aria-label": t.which }, ...choices.map(([, node]) => node)))),
      steps, el("p", {}, button(t.check, () => load({ quiet: true, asked: true })))];
    if (connected.length) return another = el("details", { class: "ok-card ok-more", open }, el("summary", { text: title }), el("div", { class: "ok-block" }, ...parts));
    return el("div", { class: "ok-card ok-block" }, el("h3", { class: "ok-label", text: title }), ...parts);
  }

  function draw(view, open) {
    question = null;
    const rows = view.connected.map((agent) => agentRow(agent, view.may));
    const connected = rows.length > 0 && el("div", { class: "ok-card ok-block" }, el("h3", { class: "ok-label", text: t.list }), el("ul", { class: "ok-list is-plain" }, ...rows), fold(rows, FIRST, T.frame.rest),
      view.connected.some((agent) => !agent.verified) && el("p", { class: "ok-hint", text: t.unverifiedNote }));
    const ended = view.ended.length > 0 && el("details", { class: "ok-more" }, el("summary", { text: t.ended(view.ended.length) }), el("ul", { class: "ok-list is-plain" }, ...view.ended.map((agent) => el("li", { class: "ok-item" },
      el("div", {}, el("b", { class: "ok-item-title", text: agent.program }), el("p", { text: [t.endedBy[agent.by] ?? t.endedOther, agent.ended !== null && when(agent.ended)].filter(Boolean).join(" · ") }))))));
    body.replaceChildren(...[!rows.length && el("p", { text: t.none }), connected, connectPart(view, open), ended].filter(Boolean));
  }

  // Whoever comes back from saying yes in another tab finds their agent here, without asking for it.
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && known && !question) load({ quiet: true }); });
  return load();
}
