// The same four independent grants for every role and every individual. Unchanged grants keep their order:
// changing the publication rule, including reordering it, invalidates the automation keys.
import { html, nothing } from "./lib/lit-html.js";
import { keyed } from "./lib/directives/keyed.js";
import { button, closeButton, icon, loading, problemLine } from "./work-controls.js";
import { read, T, PAGES } from "./work-frame.js";
import { formatBytes, rulesChanged, COMMENT_MAX } from "./webs-model.js";
import { problemText } from "./webs-forms.js";
import { longMoment } from "./work-dates.js";
import W from "./es-webs.js";

const t = W.rules, actions = Object.keys(t.acts), url = "/api/webs/admin", GB = 1_000_000_000;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const storage = (s) => !s ? html`<p>${W.failedStorage}</p>` : html`<p class=${s.warning ? "ok-problem" : "ok-quiet"} role=${s.warning ? "alert" : nothing}>
  ${(s.warning ? t.over : t.used)(formatBytes(s.used_bytes), formatBytes(s.warning_bytes))}</p>`;

/** The whole identifier of somebody whose name is not known, by hand: a hint of the pointer is not there on a phone. */
export const identity = (id) => html`<details class="ok-web-id"><summary>${W.who.id}${icon("down")}</summary><code>${id}</code></details>`;

export function administration(webs) {
  const { state, draw } = webs;
  let original, permissions, warning, people, roles, ids, problem, doubt, unnamed, comment, extra, saving, last, failed;
  function reset(value) {
    original = value;
    permissions = structuredClone(value.permissions);
    ids = new Set(actions.flatMap((id) => permissions[id].user_ids));
    warning = value.storage_warning_bytes / GB;
    problem = comment = extra = "";
    saving = doubt = false;
  }
  async function load() {
    roles = null;
    const [matrix, directory] = await Promise.all([read("/roles.json").catch(() => null), read("/api/admin/people").catch(() => null)]);
    roles = new Map([["*", t.everybody], ["workspace_admin", t.plane], ...(matrix?.roles ?? []).map((r) => [r.id, r.label])]);
    people = new Map((directory?.users ?? []).filter((p) => !p.is_guest).map((p) => [p.id, p.display_name]));
    failed = !matrix?.roles;
    unnamed = !directory;
    draw();
  }
  function toggle(rule, id, type, on) {
    if (id === "*") rule.all_internal = on;
    else if (!on) rule[type] = rule[type].filter((v) => v !== id);
    else rule[type].push(id);
    draw();
  }
  const who = (id) => roles.get(id) ?? (people.get(id) || (uuid.test(id) ? t.person(id) : id));
  function row(id, type) {
    return html`<tr><th scope="row" title=${type === "user_ids" ? id : nothing}>${who(id)}${type === "user_ids" && !people.get(id) ? identity(id) : nothing}</th>
      ${actions.map((key) => {
        const rule = permissions[key], checked = id === "*" ? rule.all_internal : rule[type].includes(id);
        return html`<td><label><input type="checkbox" aria-label=${who(id) + " · " + t.acts[key]} .checked=${checked} ?disabled=${saving}
          @change=${(e) => toggle(rule, id, type, e.target.checked)}></label></td>`;
      })}</tr>`;
  }
  function audit(event) {
    const { changes, warning } = rulesChanged(event.before_value, event.after_value);
    const web = state.webs.find((one) => one.id === event.web_id);
    return html`<li><p><b>${who(event.actor_id)}</b> ${t.events[event.action] ?? t.other} ${web?.name ?? event.after_value?.slug}</p>
      ${event.comment ? html`<p>${event.comment}</p>` : nothing}
      ${changes.map(({ who: id, what, on }) => html`<p>${(on ? t.on : t.off)(who(id), t.long[what])}</p>`)}
      ${warning ? html`<p>${t.moved(formatBytes(warning.from), formatBytes(warning.to))}</p>` : nothing}
      <div class="ok-web-when ok-quiet"><span>${longMoment(event.created_at)}</span>${people.get(event.actor_id) ? nothing : identity(event.actor_id)}${event.before_value || event.after_value ? html`<details><summary>${W.details}${icon("down")}</summary><pre>${JSON.stringify({ [W.before]: event.before_value, [W.after]: event.after_value }, null, 2)}</pre></details>` : nothing}</div>
    </li>`;
  }
  async function save(e) {
    e.preventDefault();
    if (saving || failed) return;
    const bytes = Math.round(Number(warning) * GB);
    problem = !Number.isSafeInteger(bytes) || bytes < 1 ? t.missing.warning : !comment.trim() ? t.missing.comment : "";
    doubt = false;
    if (problem) return draw();
    saving = true;
    draw();
    const form = original, mine = last = {};
    const { value, problem: code } = await webs.write(url, { expected_revision: original.revision, permissions, storage_warning_bytes: bytes, comment: comment.trim() }, "PUT", null);
    const current = code === "changed" ? await read(url).catch(() => null) : value;
    // Whoever closes the panel and comes back has it read again, and may write and save again. A late answer to the save
    // from before takes away neither what has been written since nor what a later revision says.
    if (mine !== last) return;
    const again = original !== form, draft = code || again ? comment : "";
    saving = false;
    if (current && !(state.admin?.revision >= current.revision)) { reset(state.admin = current); comment = draft; }
    else if (!code && again) return draw();
    if (!code) return webs.done("saved");
    if (code === "changed" && !current) failed = true;
    problem = code === "changed" ? t.changed : problemText(code);
    // Only who does not know whether it was saved has something to check: checking reads all of it again.
    doubt = code === "unknown";
    draw();
  }

  function page(close) {
    const waiting = state.admin === undefined || state.renewing;
    if (!waiting && state.admin && original !== state.admin) { reset(state.admin); load(); }
    // The title is the same while it is read and afterwards: the keyboard is already there.
    return html`<article class="ok-panel ok-web-panel" aria-busy=${waiting ? "true" : nothing}>
      <header class="ok-client-top"><h2 class="ok-panel-title" tabindex="-1">${t.title}</h2>${closeButton(close)}</header>
      ${waiting ? loading() : !state.admin ? problemLine(W.failedStorage, button({ label: T.retry, click: webs.start })) : rules()}
    </article>`;
  }
  function rules() {
    return html`<p>${t.about} <a href=${PAGES["guia-webs"]}>${W.guide}</a></p>
      ${storage(state.admin.storage)}
      ${!roles ? T.loading : failed ? problemLine(W.noRoles, button({ label: T.retry, click: load })) : keyed(original.revision, html`
        ${unnamed ? problemLine(W.noPeople, button({ label: T.retry, click: load })) : nothing}
        <form class="ok-fill ok-web-form" novalidate @submit=${save}>
          <table class="ok-web-rules">
            <thead><tr><th scope="col">${t.who}</th>${actions.map((key) => html`<th scope="col">${t.acts[key]}</th>`)}</tr></thead>
            <tbody>${[...roles.keys()].map((id) => row(id, "roles"))}${[...ids].map((id) => row(id, "user_ids"))}</tbody>
          </table>
          <label><span>${t.add}</span>
            <span class="ok-select"><select .value=${extra} @change=${(e) => { extra = e.target.value; if (extra && extra !== "other") { ids.add(extra); extra = ""; e.target.value = ""; } draw(); }}>
              <option value="">${t.choose}</option>${[...people.keys()].filter((id) => !ids.has(id)).map((id) => html`<option value=${id}>${who(id)}</option>`)}
              <option value="other">${W.other}</option></select></span></label>
          ${extra === "other" ? html`<label><span>${W.id}</span><input name="person" autocomplete="off"></label>${button({ label: W.add, click: (event) => {
            const id = event.target.form.elements.person.value.trim();
            problem = uuid.test(id) ? "" : W.invalidId;
            doubt = false;
            if (!problem) { ids.add(id); extra = ""; }
            draw();
          } })}` : nothing}
          <label><span>${t.warning}</span><input type="number" step="any" min="0.000000001" required .value=${String(warning)} @input=${(e) => { warning = e.target.value; }}></label>
          <label><span>${t.comment}</span><textarea rows="2" required maxlength=${COMMENT_MAX} .value=${comment} @input=${(e) => { comment = e.target.value; }}></textarea></label>
          ${JSON.stringify(original.permissions.publish) !== JSON.stringify(permissions.publish) ? html`<p class="ok-note">${t.keys}</p>` : nothing}
          ${problem ? problemLine(problem, doubt ? button({ label: T.actions.check, click: webs.start }) : nothing) : nothing}
          <div class="ok-fill-end">${button({ label: saving ? W.saving : t.save, type: "submit", variant: "primary", disabled: saving })}</div>
        </form>
        <section class="ok-web-history"><h3>${t.history}</h3>${original.audit.length ? html`<ul>${original.audit.map(audit)}</ul>` : t.none}</section>`)}`;
  }
  return { page };
}
