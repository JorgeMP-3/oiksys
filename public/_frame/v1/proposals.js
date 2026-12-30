// OikSys frame v1 · the panel of a list of changes that an agent has prepared (proposals-model.js): everything that would be done,
// one yes for all of it, how it goes and what became of each thing.
import { html, nothing } from "./lib/lit-html.js";
import { button, closeButton, facts, icon, problemLine } from "./work-controls.js";
import { mailReply, replyResult } from "./mail-reply.js";
import { momentOf } from "./clients-context.js";
import { longDay } from "./work-dates.js";
import T, { kindOf } from "./es-proposals.js";

// A longer text is opened by whoever wants to read it: the tasks of the next client would be too far. One with an address is open: it could lead to what
// is of another client.
const LONG = 280, ADDRESS = /https?:\/\//i;
// The day is part of what they say yes to: also its year, when it is not this one.
const dayOf = (due) => { const year = due.slice(0, 4); return longDay(due) + (year === String(new Date().getFullYear()) ? "" : ` de ${year}`); };
const said = (one, program) => (typeof one === "function" ? one(program) : one);

/** @param {{ changes: ReturnType<typeof import("./proposals-model.js").createChanges>, timeZone?: string, close: () => void }} o */
export function changesView({ changes, timeZone, close }) {
  const left = (one, items) => {
    const { [one.kind]: words } = T.without, item = items?.[one.item];
    return one.kind === "person" ? words(one.name, item?.title, !item?.who.length) : words(one.name ?? one.count);
  };
  /** One client: what would be done there, or what became of it. */
  function part(one, { state, leaves, operation }, first) {
    const kind = kindOf(operation), { client, items, text, without, things, made, outcome, reason } = one, waits = state === "prepared", whole = one.state === "done" && outcome?.every((what) => what === "done");
    const stands = waits ? kind.things(things) : whole ? T.states.done : one.state === "waiting" && !first ? T.states.next : [T.states[one.state], T.progress(made, things)].join(" · ");
    const app = leaves ?? kind.app;
    const why = one.state === "stopped" || one.state === "stopping" ? said(T.stops[reason] ?? T.stops.other, app) : one.state === "waiting" && reason ? said(T.waits[reason] ?? T.waits.unavailable, app) : null;
    return html`<section class="ok-block-of ok-change" data-state=${one.state ?? "prepared"}>
      <header><h3>${client ? html`<bdi>${client.name}</bdi>` : T.hidden}</h3><span>${stands}</span></header>
      ${why ? html`<p class="ok-note">${why}</p>` : nothing}
      ${items ? html`<ul class="ok-panel-list">${items.map(({ title, who, due, labels }, n) => html`<li><b><bdi>${title}</bdi></b>
        ${kind.app && !who.length && !due && !labels.length ? nothing : html`<small><span>${who.length ? T.list(who.map(({ name }) => name)) : T.nobody}</span><span>${due ? T.until(dayOf(due)) : T.noDay}</span>${labels.map((label) => html`<span><bdi>${label}</bdi></span>`)}</small>`}
        ${!waits && outcome && !whole ? html`<small ?data-warn=${one.state !== "waiting" && outcome[n] !== "done"}>${one.state === "waiting" && outcome[n] !== "done" ? T.states.next : kind.outcomes[outcome[n]]}</small>` : nothing}</li>`)}</ul>` : nothing}
      ${waits && text ? html`<div class="ok-change-text">${text.length > LONG ? html`<details ?open=${ADDRESS.test(text)}><summary>${T.words}</summary><p class="ok-panel-text">${text}</p></details>` : html`<h4>${T.words}</h4><p class="ok-panel-text">${text}</p>`}</div>` : nothing}
      ${waits && without.length ? html`<div class="ok-change-left"><h4>${T.without.name}</h4><ul>${without.map((what) => html`<li>${left(what, items)}</li>`)}</ul></div>` : nothing}
    </section>`;
  }
  /** The tasks of one client, when each one is done on its own: beside each one, what became of it. */
  function together(those, { state, leaves, operation }, going) {
    const kind = kindOf(operation), [{ client }] = those, waits = state === "prepared", made = those.reduce((n, one) => n + one.made, 0), whole = made === those.length;
    const became = ({ state: how, outcome, reason, ...one }) => (how === "done" ? kind.outcomes.done
      : ["stopped", "stopping"].includes(how) ? [kind.outcomes[outcome?.[0] ?? "none"], said(T.stops[reason] ?? T.stops.other, leaves)].join(". ")
      : reason ? said(T.waits[reason] ?? T.waits.unavailable, leaves) : going?.n === one.n ? T.states.waiting : T.states.next);
    return html`<section class="ok-block-of ok-change" data-state=${waits ? "prepared" : whole ? "done" : "waiting"}>
      <header><h3>${client ? html`<bdi>${client.name}</bdi>` : T.hidden}</h3><span>${waits ? kind.things(those.length) : whole ? T.states.done : T.progress(made, those.length)}</span></header>
      <ul class="ok-panel-list">${those.map((one) => { const [item] = one.items ?? []; return html`<li>${item ? html`<b><bdi>${item.title}</bdi></b>
        <small>${item.who.length ? html`<span><bdi>${kind.to(T.list(item.who.map(({ name }) => name)))}</bdi></span>` : nothing}<span>${item.due ? T.until(dayOf(item.due)) : T.noDay}</span></small>` : html`<b>${kind.things(1)}</b>`}
        ${waits || whole ? nothing : html`<small ?data-warn=${["stopped", "stopping"].includes(one.state)}>${became(one)}</small>`}</li>`; })}</ul>
    </section>`;
  }
  /** What is drawn for each client. The parts of the same one follow each other. */
  const byClient = (parts) => parts.reduce((all, one) => { const last = all.at(-1); if (last && last[0].client?.id === one.client?.id) last.push(one); else all.push([one]); return all; }, []);
  function panel(row) {
    const { list } = row, { state, all, made, good, leaves, parts, disabled: off } = list, kind = kindOf(list.operation), doing = changes.busy(row.key), problem = changes.problem(row.key), waits = state === "prepared", where = T.where(leaves);
    const held = changes.holds(row), going = held ? null : parts.find((one) => ["waiting", "stopping"].includes(one.state));
    const does = (decision, label, variant) => button({ label: doing && variant === "primary" ? T.busy : label, variant, disabled: doing || off && decision === "approve", click: () => changes.decide(row, decision) });
    return html`<article class="ok-panel is-changes" data-state=${state} aria-labelledby="ok-panel-title" @keydown=${(event) => { if (event.key === "Escape" && !event.defaultPrevented) close(); }}>
      <header class="ok-panel-top"><p class="ok-panel-kind">${icon(row.icon)}${row.label}</p>${closeButton(close)}</header>
      <h2 class="ok-panel-title" id="ok-panel-title" tabindex="-1"><bdi>${row.title}</bdi></h2>
      ${waits ? facts([[T.by, T.when(row.proposal.program, momentOf(row.at, Date.now(), timeZone))]]) : nothing}
      <div role="status">${waits ? nothing : html`<p class="ok-panel-text">${held ? T.held : state === "approved" ? `${kind.doing(made, all)} ${T.alone}` : parts[0].reply ? replyResult(parts[0], kind) : good ? kind.done(all, where) : `${kind.part(made, all)} ${made < all ? kind.again ?? T.again : ""}`}</p>`}</div>
      ${parts[0].reply ? mailReply(list, kind, changes, doing || off) : kind.each ? byClient(parts).map((those) => together(those, list, going)) : parts.map((one) => part(one, list, one === going))}
      ${problem ? problemLine(T.problems[problem]) : nothing}
      ${waits ? html`<p class="ok-panel-text">${off ? T.off.note(leaves ?? kind.app) : parts[0].reply?.ready === false ? kind.offline(parts[0].reply) : kind.will(all, where)}</p>` : nothing}
      ${state === "approved" && !held ? nothing : html`<div class="ok-known-do">${held ? does("undo", T.undo, "quiet") : waits ? html`${parts[0].reply?.ready === false ? nothing : does("approve", kind.yes(all), "primary")}${does("discard", T.discard, "quiet")}` : does("read", T.understood, "primary")}</div>`}
    </article>`;
  }
  // What becomes of it is said at the top, and the button they have just pressed is at the bottom.
  let last = null;
  const front = () => {
    const state = document.querySelector(".ok-panel.is-changes")?.dataset.state ?? null;
    if (last === "prepared" && state === "approved") document.querySelector(".ok-panel.is-changes .ok-panel-title").focus();
    last = state;
  };
  return { panel, follow: () => { front(); changes.follow(); } };
}
