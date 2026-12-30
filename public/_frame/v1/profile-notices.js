// One choice of Mi perfil, separate from the profile document which older pages replace in full.
import { html, nothing } from "./lib/lit-html.js";
import { read, send } from "./work-frame.js";
import T from "./es-profile.js";

const OWN = "/api/bff/v1/work-notices", words = T.notices;

export function noticePreference(draw) {
  let busy = false, enabled, failed = false;
  async function change(choice) {
    if (busy || (choice !== undefined && choice === enabled)) return;
    busy = true;
    failed = false;
    if (choice !== undefined) draw();
    try {
      const current = choice === undefined ? await read(OWN) : (await send(OWN, { enabled: choice }, "PUT")).body;
      if (typeof current?.enabled !== "boolean" || (choice !== undefined && current.enabled !== choice)) throw Error();
      enabled = current.enabled;
    } catch { failed = true; }
    busy = false;
    draw();
  }
  return (session, set) => {
    if (!session?.capabilities?.work_notices) return nothing;
    if (failed) return html`<li class="ok-row is-set"><span role="alert">${words.name} · ${enabled === undefined ? T.unread : words.failed}</span>
      <button type="button" class="ok-btn" @click=${() => { change(); draw(); }}>${words.check}</button></li>`;
    if (enabled === undefined && !busy) change();
    return set("notice", busy && enabled !== undefined ? words.saving : words.name, words.name, [[true, words.on], [false, words.off]], enabled, change);
  };
}
