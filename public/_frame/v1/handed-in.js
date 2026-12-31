// OikSys frame v1 · «Entregadas», in Herramientas and only for whoever administers: what the team has handed in, to open it
// and publish it (GET and POST /api/admin/handed-in, oiksys-handed-in.v1). The session says whether the company has
// a collector (`handed_in`): without one, nothing is asked. The button carries the digest of what its row shows, so that is what is published.
import { el, read } from "./dom.js";
import { sender } from "./work-actions.js";
import T from "./es-handed-in.js";

const API = "/api/admin/handed-in";
export const TRIAL = /^\/m\/~[0-9a-f]{64}\/$/;

const names = ({ roles = [], people = [] } = {}) => [...roles.map((one) => one.label), ...people.map((one) => one.label ?? T.somebody)];
// Who stops having the tool and who begins, before the button that does it.
function change(tool) {
  const stops = names(tool.stops), begins = names(tool.begins);
  return [stops.length && T.stops(stops), begins.length && T.begins(begins)].filter(Boolean).join(" ") || T.sameUse;
}
/** For whom a tool is, and what it reads, in words. */
export const forWhom = (tool) => (tool.everybody ? T.turn.everybody : T.list((tool.roles ?? []).map((role) => role.label)));
export const readsOf = (tool) => (tool.reads ?? []).map((id) => T.what[id] ?? id);
/** What has to be read before publishing: another tool that looks the same, another maker, and who stops having it or begins. */
export function attribution(tool) {
  const item = tool.history?.find(one => one.version === tool.version);
  return [item?.restore && T.restored(item.restore, item.restored), (item?.requested || item?.submitted) && T.delivery(item)].filter(Boolean);
}
export const alerts = (tool) => [tool.twins?.length && T.twins(tool.twins), tool.owner_before && T.otherMaker(tool.owner, tool.owner_before, tool.unfinished), tool.withdrawn && away(tool), tool.unfinished && T.unfinished(tool.unfinished),
  tool.unfinished ? tool.who && T.willHave(names(tool.begins)) : tool.state === "update" && (tool.withdrawn ? T.willHave(names(tool.begins)) : tool.who ? change(tool) : T.sameUse)].filter(Boolean);
/** What the button that publishes says: for whom, only while that is all there is to read. */
export const publishLabel = (tool) => (tool.state === "update" || (tool.unfinished && tool.who) ? T.update(tool.version) : T.publish(tool.everybody, (tool.roles ?? []).map((role) => role.label)));
const away = ({ withdrawn }) => T.withdrawn({ when: when(withdrawn.at), by: withdrawn.by });
/** What a row says. No DOM: the words, and what can be done with it. `alert`: what has to be read before the button. */
export function rowOf(tool) {
  const refused = tool.state === "refused" || !Object.hasOwn(T.states, tool.state), roles = (tool.roles ?? []).map((role) => role.label), state = refused ? "refused" : tool.state;
  const lines = refused ? [T.version(tool.version), T.reasons[tool.reason] ?? T.reasons.invalid] : [tool.text, T.by(tool.owner, tool.version),
    `${T.reads(readsOf(tool))}${state === "update" ? "" : " " + T.forWhom(tool.everybody, roles)}`];
  const alert = [!refused && tool.twins?.length && T.twins(tool.twins), !refused && tool.owner_before && T.otherMaker(tool.owner, tool.owner_before, tool.unfinished), !refused && state === "update" && !tool.withdrawn && !tool.unfinished && tool.who && change(tool),
    !refused && (tool.withdrawn || (tool.unfinished && tool.who)) && (state === "withdrawn" ? T.comesBack : T.willHave)(names(tool.begins))].filter(Boolean);
  if (!refused) lines.push(...attribution(tool));
  if (tool.withdrawn) lines.push(away(tool));
  if (!refused && tool.unfinished) lines.push(T.unfinished(tool.unfinished));
  if (state === "update" && !tool.who && !tool.withdrawn) lines.push(T.sameUse);
  if (tool.published && state !== "published") lines.push(T.inUse(tool.published.version));
  const back = !refused && tool.returned;
  if (back) lines.push(T.returned({ reader: back.reader, when: when(back.at) }), T.why(back.reason));
  if (tool.moved) lines.push(T.moved);
  for (const { code, ...what } of tool.notices ?? []) if (code !== tool.reason && Object.hasOwn(T.notices, code)) lines.push(T.notices[code](what));
  lines.push(T.repository(tool.name));
  return { alert, title: tool.title || tool.name, badge: back ? T.returnedBadge : T.states[state], lines: lines.filter(Boolean),
    // Also once it is published: whoever administers may not have the permission to use it.
    open: !refused && TRIAL.test(tool.open ?? "") ? tool.open : null,
    publish: ["new", "update"].includes(state) ? publishLabel(tool) : state === "withdrawn" ? T.again : null,
    // Whatever arrived later, what is in use can be taken away.
    withdraw: tool.published ? { version: tool.published.version, holds: tool.holds ?? null, who: names(tool.has) } : null };
}
export const when = (at, now = new Date()) => {
  const date = new Date(at), time = date.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
  return date.toDateString() === now.toDateString() ? `hoy a las ${time}` : `el ${date.toLocaleDateString("es-ES", { day: "numeric", month: "long" })} a las ${time}`;
};

function history(tool) {
  if (!tool.history?.length) return null;
  const current = tool.published?.version, recover = item => item.recoverable && item.version !== current;
  const rows = tool.history.map(item => {
    const { version, published } = item;
    return el("li", {},
      el("strong", { text: version === current ? T.active(version) : T.version(version) }),
      item.restore && el("p", { text: T.restored(item.restore, item.restored) }),
      el("p", { text: T.delivery(item) + " " + T.responsible(item.owner) }),
      el("p", { class: "ok-meta", text: published ? T.publisher(published.by, when(published.at)) : T.noPublication }),
      item.recoverable && version === current && el("a", { class: "ok-btn", href: `/api/herramientas/v1/${encodeURIComponent(tool.name)}/edicion`, download: true }, T.edit),
      recover(item) && el("a", { class: "ok-btn", href: `/api/herramientas/v1/${encodeURIComponent(tool.name)}/edicion?version=${encodeURIComponent(version)}`, download: true },
        T.recovery(version), el("span", { class: "ok-sr", text: " " + tool.title })));
  });
  return el("details", { class: "ok-tool-history" }, el("summary", { text: T.history }),
    tool.history.some(recover) && el("p", { text: T.recoverHelp }), el("ol", { class: "ok-list" }, ...rows));
}

/** Asks before taking it away. Resolves with whether the answer was yes. */
async function sure(title, who) {
  const [{ ask, askEnd, button }, { html }] = await Promise.all([import("./work-controls.js"), import("./lib/lit-html.js")]);
  return new Promise((resolve) => {
    let yes = false;
    ask({ title: T.withdrawal.title(title), text: T.withdrawal.text(who), closed: () => resolve(yes), giveBack: () => false,
      body: (shut) => html`<p class="ok-ask-text">${T.withdrawal.kept}</p>${askEnd(shut, button({ label: T.withdraw, variant: "primary", click: () => { yes = true; shut(); } }))}` });
  });
}

export async function mountHandedIn(host, csrf, onPublished) {
  const send = sender(async () => csrf, { timeout: 90_000 });
  const look = el("button", { class: "ok-btn is-sm", type: "button", text: T.look }), said = el("p", { class: "ok-meta", role: "status" }), body = el("div", { class: "ok-section" });
  let busy = false;
  // One thing at a time: while it looks or publishes, no other button answers.
  async function during(button, text, action) {
    if (busy) return;
    busy = true;
    const before = button.textContent;
    button.textContent = text; button.setAttribute("aria-disabled", "true");
    try { await action(); } finally { busy = false; button.textContent = before; button.removeAttribute("aria-disabled"); }
  }
  function show(value, done) {
    const silence = T.silence[value.state];
    said.textContent = [done, silence, value.more && T.more, value.looked ? T.looked(when(value.looked)) : T.never].filter(Boolean).join(" ");
    if (!value.tools.length) return body.replaceChildren(el("div", { class: "ok-state" }, el("b", { text: T.none[0] }), el("p", { text: T.none[1] })));
    body.replaceChildren(el("ul", { class: "ok-list ok-tools-review", "aria-label": T.title }, ...value.tools.map((tool) => {
      const row = rowOf(tool), name = el("span", { class: "ok-sr", text: " " + row.title });
      const publish = row.publish && el("button", { class: "ok-btn is-sm is-primary", type: "button" }, row.publish, name.cloneNode(true));
      publish?.addEventListener("click", () => during(publish, T.publishing, async () => {
        const answer = await send(API + "/publish", { repository: tool.repository, digest: tool.digest, ...(tool.who ? { who: tool.who } : {}) }).catch(() => ({ status: 0 }));
        const code = answer.body?.error?.code ?? answer.body?.error, ok = answer.status === 200;
        const now = await read(API).catch(() => value);
        show(now, ok ? T.published(row.title, tool.version, answer.body.again) : T.failed[code] ?? T.reasons[code] ?? T.failed.other);
        look.focus();
        if (ok) onPublished?.();
      }));
      const withdraw = row.withdraw && el("button", { class: "ok-btn is-sm", type: "button" }, T.withdraw, name.cloneNode(true));
      withdraw?.addEventListener("click", async () => {
        if (busy) return;
        if (!await sure(row.title, row.withdraw.who)) return withdraw.focus();
        await during(withdraw, T.withdrawing, async () => {
          const { version, holds } = row.withdraw, answer = await send(API + "/withdraw", { repository: tool.repository, version, ...(holds ? { holds } : {}) }).catch(() => ({ status: 0 }));
          const code = answer.body?.error?.code ?? answer.body?.error, ok = answer.status === 200;
          show(await read(API).catch(() => value), ok ? T.withdrew(row.title) : ["who_changed", "another_version"].includes(code) ? T.failed.holds_changed : T.failed[code] ?? T.failed.notWithdrawn);
          look.focus();
          if (ok) onPublished?.();
        });
      });
      return el("li", { class: "ok-tool-decision" }, el("div", { class: "ok-app-card" },
        el("h3", { class: "ok-item-title" }, row.title + " ", el("span", { class: `ok-badge ${row.badge[1]}`, text: row.badge[0] })), ...row.lines.map((text) => el("p", { text })), ...row.alert.map((text) => el("p", {}, el("b", { text }))),
        (row.open || publish || withdraw) && el("div", { class: "ok-app-actions" }, row.open && el("a", { class: "ok-btn is-sm", href: row.open }, T.open, name), publish, withdraw)), history(tool));
    })));
  }
  async function load() {
    said.textContent = T.loading;
    try { show(await read(API)); }
    catch (error) {
      if (error.status === 404) { host.hidden = true; return; }
      const retry = el("button", { class: "ok-btn is-sm", type: "button", text: T.retry });
      retry.addEventListener("click", load);
      said.textContent = T.down; body.replaceChildren(retry);
    }
    host.hidden = false;
  }
  look.addEventListener("click", () => during(look, T.looking, async () => {
    const answer = await send(API + "/look", {}).catch(() => ({ status: 0 }));
    if (answer.status === 200) return show(answer.body);
    said.textContent = T.silence.failed;
  }));
  host.setAttribute("aria-labelledby", "ok-g-handed");
  host.replaceChildren(el("h2", { class: "ok-h2", id: "ok-g-handed" }, T.title + " ", el("span", { class: "ok-meta", text: T.note })), el("div", { class: "ok-app-actions" }, look, said), body);
  await load();
}
