// The same four independent grants for every role and every individual. Unchanged grants keep their order:
// changing the publication rule, including reordering it, invalidates the automation keys.
import { html, nothing } from "./lib/lit-html.js";
import { keyed } from "./lib/directives/keyed.js";
import { button, closeButton, icon, loading, problemLine } from "./work-controls.js";
import { read, T, PAGES } from "./work-frame.js";
import { formatBytes, marksOver, rulesChanged, COMMENT_MAX } from "./webs-model.js";
import { problemText } from "./webs-forms.js";
import { longMoment } from "./work-dates.js";
import W from "./es-webs.js";

const t = W.rules, actions = Object.keys(t.acts), url = "/api/webs/admin", GB = 1_000_000_000;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
/** The space in use, with the warning of the same revision as the rest: the server reads it twice, and somebody may save between both. */
export function storage(settings) {
  if (!settings) return html`<p>${W.failedStorage}</p>`;
  const used = settings.storage.used_bytes, warning = settings.storage_warning_bytes, over = used > warning;
  return html`<p class=${over ? "ok-problem" : "ok-quiet"} role=${over ? "alert" : nothing}>${(over ? t.over : t.used)(formatBytes(used), formatBytes(warning))}</p>`;
}

/** The whole identifier of somebody whose name is not known, by hand: a hint of the pointer is not there on a phone. */
export const identity = (id) => html`<details class="ok-web-id"><summary>${W.who.id}${icon("down")}</summary><code>${id}</code></details>`;

export function administration(webs) {
  const { state, draw } = webs;
  // `original`: what the form was filled in with, and what it is saved over. It is the last thing known until somebody writes
  // (`touched`): from then on the form is theirs until it is saved or closed, whatever is read meanwhile. `draft`: which form it is.
  let original = null, draft = 0, touched, permissions, warning, people, roles, ids, problem, check, unnamed, comment, extra, person, saving, failed;
  // How the save of a form that was closed ended, when it was not saved. `loads`: only the last names asked for are shown.
  // `unsure`: nobody knows yet whether the last thing sent was saved.
  let earlier = "", loads = 0, unsure = false;
  function reset(value) {
    original = value;
    draft++;
    permissions = structuredClone(value.permissions);
    ids = new Set(actions.flatMap((id) => permissions[id].user_ids));
    warning = value.storage_warning_bytes / GB;
    problem = comment = extra = person = "";
    check = null;
    saving = touched = false;
  }
  /** Whoever closes it leaves what was not saved, and is still told when they come back if nobody knew whether it was. */
  function left() {
    if (!original) return;
    original = null;
    earlier = unsure ? t.earlierUnknown : "";
    unsure = false;
  }
  async function load() {
    const mine = ++loads;
    if (failed) roles = null;
    failed = false;
    const [matrix, directory] = await Promise.all([read("/roles.json").catch(() => null), read("/api/admin/people").catch(() => null)]);
    if (mine !== loads) return;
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
    touched = true;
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
  const bytes = () => Math.round(Number(warning) * GB);
  const same = (after, sent) => { const { changes, warning } = rulesChanged(after, sent); return !changes.length && !warning; };
  async function save(e) {
    e.preventDefault();
    if (saving || failed) return;
    problem = !Number.isSafeInteger(bytes()) || bytes() < 1 ? t.missing.warning : !comment.trim() ? t.missing.comment : "";
    check = null;
    if (problem) return draw();
    const form = { draft, known: original, comment, sent: { expected_revision: original.revision, permissions: structuredClone(permissions), storage_warning_bytes: bytes(), comment: comment.trim() } };
    saving = true;
    earlier = "";
    draw();
    const { value, problem: code } = await webs.write(url, form.sent, "PUT", null);
    if (value) webs.learnSettings(value);
    // Whoever closes the panel and comes back has another form, over what was read then. Nothing of it is touched by the
    // answer to the one before: it only says that it was not saved.
    if (!original || form.draft !== draft) {
      if (code) earlier = code === "unknown" ? t.earlierUnknown : t.earlier;
      if (code === "unknown") webs.readAdmin();
      return code || original ? draw() : webs.done("saved");
    }
    if (!code) return saved(form, value);
    if (code === "changed") return compare(form, t.unread);
    saving = false;
    unsure = code === "unknown";
    problem = problemText(code);
    if (code === "unknown") check = () => compare(form, problemText(code));
    draw();
  }
  /** What has been written since it was sent goes on, over what was saved (`from`). */
  function saved({ comment: written, sent }, from) {
    if (comment === written) comment = "";
    if (comment || !same({ permissions, storage_warning_bytes: bytes() }, sent)) { original = from; saving = false; problem = ""; }
    else reset(state.admin ?? from);
    webs.done("saved");
  }
  /** When somebody saved before, or it is not known whether this was saved: what there is now. Until it can be read (`unread`), nothing is lost. */
  async function compare(form, unread) {
    saving = true;
    check = null;
    draw();
    const now = await webs.readAdmin(), { known, sent } = form;
    if (!original || form.draft !== draft) return;
    unsure &&= !now;
    // It had been saved, and it was its answer that did not come.
    if (now?.audit.some((one) => one.action === "settings_changed" && one.comment === sent.comment && same(one.after_value, sent) && !known.audit.some(({ id }) => id === one.id))) return saved(form, now);
    saving = false;
    problem = now ? "" : unread;
    if (!now) check = () => compare(form, unread);
    else if (now.revision !== known.revision) {
      // What there is now, with what this person has marked and written over it.
      const own = { permissions: marksOver(known.permissions, permissions, now.permissions), ids: new Set([...actions.flatMap((id) => now.permissions[id].user_ids), ...ids]), comment, extra, person, warning: bytes() === known.storage_warning_bytes ? now.storage_warning_bytes / GB : warning };
      reset(now);
      ({ permissions, ids, comment, extra, person, warning } = own);
      touched = true;
      problem = t.changed;
    }
    draw();
  }

  function page(close) {
    const own = original && (touched || saving), waiting = !own && (state.admin === undefined || state.renewing);
    if (!own && !waiting && state.admin && original !== state.admin) {
      if (!original) { roles = null; load(); }
      reset(state.admin);
    }
    // The title is the same while it is read and afterwards: the keyboard is already there.
    return html`<article class="ok-panel ok-web-panel" aria-busy=${waiting ? "true" : nothing}>
      <header class="ok-client-top"><h2 class="ok-panel-title" tabindex="-1">${t.title}</h2>${closeButton(close)}</header>
      ${waiting ? loading() : !own && !state.admin ? problemLine(W.failedStorage, button({ label: T.retry, click: webs.start })) : rules()}
    </article>`;
  }
  const again = () => { load(); draw(); };
  function rules() {
    const known = state.admin ?? original;
    return html`<p>${t.about} <a href=${PAGES["guia-webs"]}>${W.guide}</a></p>
      ${storage(state.admin)}
      ${earlier ? problemLine(earlier) : nothing}
      ${!roles ? T.loading : failed ? problemLine(W.noRoles, button({ label: T.retry, click: again })) : keyed(draft, html`
        ${unnamed ? problemLine(W.noPeople, button({ label: T.retry, click: again })) : nothing}
        <form class="ok-fill ok-web-form" novalidate @submit=${save}>
          <table class="ok-web-rules">
            <thead><tr><th scope="col">${t.who}</th>${actions.map((key) => html`<th scope="col">${t.acts[key]}</th>`)}</tr></thead>
            <tbody>${[...roles.keys()].map((id) => row(id, "roles"))}${[...ids].map((id) => row(id, "user_ids"))}</tbody>
          </table>
          <label><span>${t.add}</span>
            <span class="ok-select"><select .value=${extra} @change=${(e) => { touched = true; extra = e.target.value; if (extra && extra !== "other") { ids.add(extra); extra = ""; e.target.value = ""; } draw(); }}>
              <option value="">${t.choose}</option>${[...people.keys()].filter((id) => !ids.has(id)).map((id) => html`<option value=${id}>${who(id)}</option>`)}
              <option value="other">${W.other}</option></select></span></label>
          ${extra === "other" ? html`<label><span>${W.id}</span><input name="person" autocomplete="off" .value=${person} @input=${(e) => { touched = true; person = e.target.value; }}></label>${button({ label: W.add, click: () => {
            const id = person.trim();
            problem = uuid.test(id) ? "" : W.invalidId;
            check = null;
            if (!problem) { ids.add(id); extra = person = ""; }
            draw();
          } })}` : nothing}
          <label><span>${t.warning}</span><input type="number" step="any" min="0.000000001" required .value=${String(warning)} @input=${(e) => { touched = true; warning = e.target.value; }}></label>
          <label><span>${t.comment}</span><textarea rows="2" required maxlength=${COMMENT_MAX} .value=${comment} @input=${(e) => { touched = true; comment = e.target.value; }}></textarea></label>
          ${JSON.stringify(original.permissions.publish) !== JSON.stringify(permissions.publish) ? html`<p class="ok-note">${t.keys}</p>` : nothing}
          ${problem ? problemLine(problem, check ? button({ label: problem === t.unread ? T.retry : T.actions.check, click: check }) : nothing) : nothing}
          <div class="ok-fill-end">${button({ label: saving ? W.saving : t.save, type: "submit", variant: "primary", disabled: saving })}</div>
        </form>
        <section class="ok-web-history"><h3>${t.history}</h3>${known.audit.length ? html`<ul>${known.audit.map(audit)}</ul>` : t.none}</section>`)}`;
  }
  return { page, left };
}
