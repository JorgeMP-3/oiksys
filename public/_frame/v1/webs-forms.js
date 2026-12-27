// The short forms use the frame's dialog. Only the text of a decision survives closing it, in this person's tab.
// Files and publication keys never go in storage.
import { html, nothing } from "./lib/lit-html.js";
import { ask, askEnd, button, problemLine } from "./work-controls.js";
import { drafts, T } from "./work-frame.js";
import W from "./es-webs.js";
import { api } from "./webs-state.js";
import { packSite } from "./webs-pack.js";
import { COMMENT_MAX, NAME_MAX, NOTE_MAX, formatBytes, slugOf, newWebBody, newWebProblem, nextLabel, uploadProblem, uploadQuery, previewUrl } from "./webs-model.js";

const option = (value, label) => html`<option value=${value}>${label}</option>`;
const note = (text) => html`<p class="ok-fill-note">${text}</p>`;
export const problemText = (code) => W.problems[code] ?? W.upload.problems[code] ?? T.problems[code] ?? T.problems.down;
const quote = (decision) => decision ? html`<p class="ok-said-text">${decision.comment}</p>` : nothing;

export function forms(webs, data) {
  let dialog, live;
  const close = () => { dialog?.close(); dialog = null; };
  addEventListener("pagehide", close);
  // A form is drawn apart from the page: it is drawn again when something comes that it waits for, or takes away what it names.
  webs.subscribe(() => { if (!live?.active()) return; if (webs.state.kind === "denied") close(); else live.redraw(); });

  /**
   * `box.way`: what else can be done about what went wrong, without closing. `box.waiting`: it cannot be sent until something is read.
   * `web`: the one it is about, named in `title`. If it can no longer be seen, `name` is the title, `box.gone` tells the content and what somebody wrote stays.
   */
  function form({ web, title, name = title, content, save, confirm, busy = W.saving, check = webs.start, closed }) {
    const box = live = { error: null, saving: false, redraw: () => question.draw(), close, active: () => dialog === question };
    const submit = async (event) => {
      event.preventDefault();
      if (box.saving || box.blocked || box.waiting) return;
      box.saving = true;
      box.error = box.problem = box.way = null;
      const fields = new FormData(event.currentTarget);
      box.redraw();
      const error = await save(box, Object.fromEntries(fields));
      if (!box.active()) return;
      box.saving = false;
      if (!error) return close();
      if (["denied", "gone", "unknown"].includes(box.problem)) box.blocked = true;
      box.error = error;
      box.redraw();
      document.querySelector(".ok-ask[open] .ok-problem")?.scrollIntoView({ block: "nearest" });
    };
    const gone = () => Boolean(web && webs.lost(web));
    const question = ask({ title: () => (gone() ? name : title), closed: () => { if (dialog === question) dialog = null; closed?.(); }, body: (cancel) => {
      if (gone()) Object.assign(box, { gone: true, blocked: true, waiting: false, error: problemText("gone"), way: null });
      return html`<form class="ok-fill ok-web-form" novalidate @submit=${submit}>
        ${content(box)}
        ${box.error ? problemLine(box.error, box.way ?? (box.problem === "unknown" ? button({ label: T.actions.check, click: () => { cancel(); check(); } }) : nothing)) : nothing}
        ${askEnd(cancel, button({ label: box.saving ? busy : box.problem === "down" ? T.retry : typeof confirm === "function" ? confirm() : confirm, type: "submit", variant: "primary", disabled: box.saving || box.blocked || box.waiting }))}
      </form>`; } });
    dialog = question;
    return box;
  }

  function decide(web, version, action) {
    const t = W.decide, key = "webs/" + web.slug + "/" + version.label + "/" + action;
    // `last`: the newest version that the page had said when this was opened.
    let expected = version.state, text = drafts.get(key) ?? "", other;
    const last = web.versions[0].label;
    /** Somebody decided before. What it is now is only said once it has been read: until then, it can be looked at again. */
    function before(box) {
      const gone = webs.current() !== web, unread = gone || version.failed === true;
      box.way = version.failed && !gone ? button({ label: T.actions.check, click: () => look(box) }) : null;
      box.blocked = unread || action === version.state;
      if (unread) return t.unread;
      expected = version.state;
      other = version.decisions?.at(-1);
      return action === expected ? t.same : t.changed(W.states[expected]);
    }
    async function look(box) {
      await webs.detail(web, version);
      if (!box.active()) return;
      box.error = before(box);
      box.redraw();
    }
    /** Nobody knows whether it was saved: it is looked at here, with what they have written still in front. */
    async function checked(box) {
      const problem = box.problem = await webs.check(web, version);
      if (!problem) drafts.set(key, "");
      if (!box.active()) return;
      if (!problem) return box.close();
      box.blocked = problem !== "notSaved";
      box.way = problem === "unknown" ? button({ label: T.actions.check, click: () => checked(box) }) : null;
      box.error = problemText(problem);
      box.redraw();
    }
    form({ web, title: t.title[action](W.comparison(web.name, version.label)), name: W.acts[action], confirm: W.acts[action],
      // Nothing is decided while it is not known which version is the last one and what has been decided of this one.
      content: (box) => { box.waiting = !box.saving && !box.blocked && !webs.settled(web, version); return html`${box.gone ? nothing : quote(other)}<label><span>${t.label[action]}</span>
        <textarea data-ok-kept autofocus required rows="4" name="comment" maxlength=${COMMENT_MAX} .value=${text}
          @input=${(event) => { text = event.target.value; drafts.set(key, text); }}></textarea></label>${note(t.hint[action])}
        ${!box.waiting ? nothing : version.failed && !web.checking ? problemLine(W.getHistory, button({ label: T.retry, click: () => webs.detail(web, version) })) : note(T.loading)}`; },
      save: async (box) => {
        if (!text.trim()) return t.missing[action];
        const problem = box.problem = await webs.decide(web, version, action, text, expected, { last, still: box.active });
        if (!problem) { drafts.set(key, ""); return; }
        box.blocked = ["denied", "gone", "unknown", "newer"].includes(problem);
        if (problem === "changed") return before(box);
        if (problem === "newer") { box.way = button({ label: W.seeNewer, click: () => { close(); webs.open({ web: web.slug }); } }); return W.newer(web.all[0].label); }
        if (problem === "unknown") box.way = button({ label: T.actions.check, click: () => checked(box) });
        return problemText(problem);
      } });
  }

  function path(web, version, value, open) {
    const t = W.view;
    form({ web, title: t.path, confirm: t.go, content: () => html`<label><span>${t.pathName}</span>
      <input name="path" type="text" spellcheck="false" autocapitalize="off" .value=${value}></label>${note(t.pathHint)}`,
      save: (_, fields) => {
        const path = fields.path.trim();
        if (!previewUrl(web, version, path, data.vista)) return t.pathInvalid;
        open(path);
      } });
  }

  function create() {
    if (!webs.state.caps.can_add) return;
    const t = W.create;
    let slug = "", manual = false, github = false;
    // Until the clients come, «none» is not a choice.
    form({ title: W.new, confirm: t.save, content: (box) => { const { projects } = webs.state; box.waiting = projects === undefined; return html`
      <label><span>${t.name}</span><input autofocus name="name" maxlength=${NAME_MAX} autocomplete="off" @input=${(e) => { if (!manual) { slug = slugOf(e.target.value); box.redraw(); } }}></label>
      <label><span>${t.slug}</span><input name="slug" maxlength="63" .value=${slug} spellcheck="false" autocapitalize="off" @input=${(e) => { manual = true; slug = e.target.value; }}></label>
      ${note(t.slugHint)}
      <label><span>${t.project}</span><span class="ok-select"><select name="project" ?disabled=${box.waiting}>${option("", t.none)}${(projects ?? []).map((p) => option(p.id, p.name ?? p.id))}</select></span></label>
      ${projects ? nothing : box.waiting ? note(T.loading) : problemLine(t.unreadClients, button({ label: T.retry, click: async () => { await webs.readProjects(); box.redraw(); } }))}
      <details><summary>${W.upload.more}</summary>
        <label><span>${t.from}</span><span class="ok-select"><select name="source" @change=${(e) => { github = e.target.value === "github"; box.redraw(); }}>${option("upload", t.upload)}${option("github", t.github)}</select></span></label>
        ${github ? html`<label><span>${t.repository}</span><input type="url" name="repository" spellcheck="false"></label>${note(W.noSync)}` : nothing}
      </details>${note(t.public)}`; },
      save: async (box, fields) => {
        const missing = newWebProblem(fields);
        if (missing) return t.missing[missing];
        const { value, problem } = await webs.write(api(), newWebBody(fields), "POST", null);
        if (problem) { box.problem = problem; return problem === "slug_exists" ? t.exists : problemText(problem); }
        webs.created(value.web);
        if (!box.active()) return;
        close();
        webs.state.filter = "";
        webs.open({ web: value.web.slug });
        if (value.publish_token) secret(value.web, value.publish_token);
      } });
  }

  function upload(web) {
    if (!web.caps.can_upload) return;
    const t = W.upload;
    let files, packed, preparing = false, source = "upload", label = nextLabel(web.versions);
    async function prepare(event, box) {
      const chosen = event.target.files;
      if (!chosen.length) return;
      files = chosen;
      packed = box.error = null;
      preparing = box.blocked = true;
      box.redraw();
      try {
        const site = await packSite(chosen);
        if (files === chosen) packed = site;
      } catch (error) {
        if (files === chosen) box.error = error.kind === "names" ? t.problems.names(error.name) : t.problems[error.kind] ?? t.problems.pack;
      }
      if (files === chosen && box.active()) { preparing = false; box.blocked = !packed; box.redraw(); }
    }
    const picker = (folder, box) => html`<label class="ok-web-pick"><span class="ok-btn">${folder ? t.folder : t.file}</span>
      <input type="file" ?webkitdirectory=${folder} ?multiple=${folder} accept=${folder ? nothing : ".tar.gz,.tgz,.html"} ?disabled=${box.saving} @change=${(e) => prepare(e, box)}></label>`;
    form({ web, title: t.title(web.name), name: W.acts.upload, confirm: t.save, busy: t.saving,
      content: (box) => html`<fieldset><legend>${t.what}</legend><div class="ok-web-pickers">${picker(true, box)}${picker(false, box)}</div></fieldset>
        ${note(t.hint)}
        <div role="status">${preparing ? T.loading : packed ? html`${t.chosen(files[0].webkitRelativePath?.split("/")[0] || files[0].name, packed.files, formatBytes(packed.body.size))}
          ${packed.left ? note(t.left(packed.left)) : nothing}` : nothing}</div>
        <label><span>${t.label}</span><input name="label" autocomplete="off" maxlength="80" spellcheck="false" autocapitalize="off" .value=${label} @input=${(e) => { label = e.target.value; box.redraw(); }}></label>
        ${source === "upload" ? html`<label><span>${t.note}</span><textarea rows="2" name="note" maxlength=${NOTE_MAX}></textarea></label>` : nothing}
        <details><summary>${t.more}</summary><label><span>${t.from}</span>
          <span class="ok-select"><select name="source" @change=${(e) => { source = e.target.value; box.redraw(); }}>${Object.entries(t.kinds).map(([v, name]) => option(v, name))}</select></span></label>
          ${source !== "upload" ? html`<label><span>${t.refs[source]}</span><input name="ref" maxlength=${NOTE_MAX} spellcheck="false" autocapitalize="off"></label>` : nothing}
          ${box.gone ? nothing : note(t.base(web.slug, label))}
        </details>${note(html`<b>${t.public}</b> ${W.notice}`)}`,
      save: async (box, fields) => {
        const missing = uploadProblem({ ...fields, files: packed && files }, web.versions);
        if (missing) return missing === "ref" ? t.missing.ref[source] : t.missing[missing];
        const { value, problem } = await webs.write(api(web) + "/ingest?" + uploadQuery(fields), packed.body, "gzip", web);
        if (problem) { box.problem = problem; return problem === "exists" ? t.missing.exists : problemText(problem); }
        webs.uploaded(web, value.version);
        // The list says the space in use to whoever administers.
        if (webs.state.caps.can_admin) webs.readAdmin();
        if (!box.active()) return;
        close();
        webs.open({ web: web.slug, version: value.version.label });
        webs.done("upload", W.comparison(web.name, value.version.label), web);
      } });
  }

  function secret(web, token) {
    const t = W.key;
    let visible = false, feedback = "";
    async function copy() {
      try { await navigator.clipboard.writeText(token); feedback = W.did.copy; } catch { feedback = W.keyCopy; }
      if (dialog === question) question.draw();
    }
    const question = ask({ title: t.title, text: t.about(web.name), body: (done) => html`
      <div class="ok-fill" data-ok-once><p>${t.once}</p><label><span>${t.value}</span>
        <input data-webs-secret type=${visible ? "text" : "password"} autocomplete="off" readonly .value=${token}></label>
        <div class="ok-web-pickers">${button({ label: visible ? t.hide : t.show, click: () => { visible = !visible; question.draw(); } })}${button({ label: t.copy, click: copy })}</div>
        <p role="status">${feedback}</p>${button({ label: t.done, variant: "primary", click: done })}</div>`,
      closed: () => { input.value = token = ""; if (dialog === question) dialog = null; } });
    const input = document.querySelector("[data-webs-secret]");
    dialog = question;
  }
  function key(web) {
    if (!web.caps.can_publish) return;
    const t = W.key;
    let revoke = false;
    form({ web, title: t.title, confirm: () => revoke ? t.revoke : t.make,
      content: (box) => html`${box.gone ? nothing : html`<p>${t.about(web.name)}</p>`}<p>${revoke ? t.revokeAbout : t.makeAbout}</p>
        <label><span>${t.title}</span><span class="ok-select"><select name="mode" @change=${(e) => { revoke = e.target.value === "DELETE"; box.redraw(); }}>${option("POST", t.make)}${option("DELETE", t.revoke)}</select></span></label>`,
      save: async (box, fields) => {
        const { value, problem } = await webs.write(api(web) + "/publish-token", fields.mode === "POST" ? {} : undefined, fields.mode, web);
        if (problem) { box.problem = problem; return problemText(problem); }
        if (!box.active()) return;
        close();
        if (value.publish_token) secret(web, value.publish_token);
        else webs.done("revoke", web.name, web);
      } });
  }

  return { close, decide, path, create, upload, key };
}
