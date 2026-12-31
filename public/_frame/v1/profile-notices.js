// Where a person wants their notices, separate from the profile document which older pages replace in full. In a company with Telegram,
// also the link with theirs (docs/contracts/oiksys-telegram-v1.md, section 3): a code that is good once, that the page never keeps.
import { html, nothing } from "./lib/lit-html.js";
import { read, send } from "./work-frame.js";
import { icon } from "./work-controls.js";
import T from "./es-profile.js";
import N from "./es-notices.js";

const OWN = "/api/bff/v1/work-notices", MINE = "/api/telegram/_key/me", BOT = "/telegram/_key/", LOOK = 2500, words = T.notices;
const good = (one) => typeof one?.enabled === "boolean", hour = (at) => new Date(at).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });

export function noticePreference(draw) {
  let busy = false, current, failed = false;
  /** `mine`: what the way out says of this person. `given`: the code, only while it is good. `over`: how the last one ended. */
  let mine, given = null, over = null, asking = false, unread = false, timer = 0;
  const same = (choice) => good(current) && current.enabled === choice.enabled && (!choice.way || current.way === choice.way);
  /** Without a choice, only reads what there is. */
  async function change(choice) {
    if (busy || (choice && same(choice))) return;
    busy = true;
    failed = false;
    if (choice) draw();
    try {
      const said = choice ? (await send(OWN, choice, "PUT")).body : await read(OWN);
      if (!good(said) || choice && (said.enabled !== choice.enabled || choice.way && said.way !== choice.way)) throw Error();
      current = said;
    } catch { failed = true; }
    busy = false;
    draw();
  }

  // ── Their Telegram ─────────────────────────────────────────────────────────
  async function telegram(method, body) {
    if (asking) return;
    asking = true;
    unread = false;
    if (method) draw();
    try {
      const answer = method ? await send(MINE, body, method) : { status: 200, body: await read(MINE) };
      if (answer.status !== 200) throw Error();
      if (method === "POST") { given = answer.body; over = null; } else await seen(answer.body);
    } catch { if (!method || method && !mine) unread = true; else over = "failed"; }
    asking = false;
    draw();
    wait();
  }
  async function seen(now) {
    const before = mine;
    mine = now;
    if (!given) return;
    if (now.state === "linked" && before?.since !== now.since) {
      given = null;
      over = "done";
      // Whoever links it wants it for their notices, unless they had said that they want none.
      if (current?.enabled && current.way !== "telegram") { asking = false; await change({ enabled: true, way: "telegram" }); }
    } else if (now.code?.state !== "waiting") { over = now.code?.state === "taken" ? "taken" : "over"; given = null; }
  }
  /** Looks again while a code waits. In another tab, when they come back to this one. */
  function wait() {
    clearTimeout(timer);
    if (given) timer = setTimeout(() => (document.hidden ? document.addEventListener("visibilitychange", () => telegram(), { once: true }) : telegram()), LOOK);
  }
  const press = (label, act, look = "") => html`<button type="button" class="ok-btn ${look}" ?disabled=${asking} @click=${act}>${label}</button>`;
  function told() {
    if (unread) return html`<span role="alert">${N.unread}</span>${press(N.retry, () => { telegram(); draw(); })}`;
    if (!mine) return html`<span role="status">${N.loading}</span>`;
    const link = (label) => press(label, () => telegram("POST", {})), mail = current.enabled && current.way === "telegram" ? " " + (current.mail === false ? N.nowhere : N.meanwhile) : "";
    if (current.telegram === "off") return html`<span>${N.closed}${mail}</span>`;
    if (mine.state === "not_ready") return html`<span>${N.not_ready}${mail}</span>${mine.administers ? html`<a class="ok-btn" href=${BOT}>${N.put}</a>` : nothing}`;
    if (given) { const at = new URL(given.open);
      return html`<div class="ok-telegram-code">${current.enabled ? html`<span class="ok-telegram-first" role="status">${N.first}</span>` : nothing}<strong>${given.code}</strong><a class="ok-btn is-primary" href=${given.open} target="_blank" rel="noopener noreferrer">${N.open}</a>
        <span role="status">${N.how(at.pathname.slice(1))} ${N.until(hour(given.until))}</span></div>`; }
    const note = { failed: N.failed, over: N.over, taken: N.taken }[over];
    if (mine.state === "linked") return html`<span role="status">${note ?? html`<bdi>${mine.account ?? N.done}</bdi>`}</span>${press(N.unlink, () => { over = null; telegram("DELETE"); }, "is-quiet")}`;
    return html`<span role="status">${note ?? N[mine.state]}${mail}</span>${link(over === "over" ? N.again : N.link)}`;
  }

  return (session, set) => {
    if (!session?.capabilities?.work_notices) return nothing;
    if (failed) return html`<li class="ok-row is-set ok-telegram"><span class="ok-row-source">${icon("notice")}</span><b class="ok-set-name">${N.name}</b><div class="ok-telegram-now"><span role="alert">${current ? words.failed : T.unread}</span>
      <button type="button" class="ok-btn" @click=${() => { change(); draw(); }}>${words.check}</button></div></li>`;
    if (!current && !busy) change();
    const saving = busy && current;
    if (!current?.telegram) return set("notice", saving ? words.saving : words.name, words.name, [[true, words.on], [false, words.off]], current?.enabled, (enabled) => change({ enabled }));
    if (mine === undefined && !asking && !unread) telegram();
    const choose = (id) => {
      if (id === "off") return change({ enabled: false });
      // It is of no use without a Telegram: it is linked first, and the choice comes with it.
      if (id === "telegram" && current.enabled && ["not_linked", "blocked"].includes(mine?.state) && current.telegram === "on") return telegram("POST", {});
      return change({ enabled: true, way: id });
    };
    return html`${set("notice", saving ? words.saving : N.name, N.name, [["mail", N.mail], ["telegram", N.telegram], ["off", N.off]], current.enabled ? current.way : "off", choose)}
      <li class="ok-row is-set ok-telegram"><span class="ok-row-source">${icon("chat")}</span><b class="ok-set-name">${N.mine}</b><div class="ok-telegram-now" aria-busy=${String(asking && !given)}>${told()}</div></li>`;
  };
}
