// Tareas · linking a client to its project of Plane, for whoever administers. The portal keeps the link and says who may
// (docs/contracts/oiksys-client-registry-v1.md): nothing of it passes through the server of this application. A project is of one
// client for ever, so the page says so before, and takes only an address of the Plane of this company.
import { ask } from "/_frame/v1/session.js";
import t from "/tareas/es.mjs";

const REGISTRY = "/api/admin/client-registry", LATE = 15_000, UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** The project of an address of the Plane that is in `place`, or null. Some browsers copy it without its beginning. */
function projectOf(text, place) {
  const from = new URL(place + "/projects/");
  let url;
  try { url = new URL(/^\w+:\/\//.test(text) ? text : `${from.protocol}//${text}`); } catch { return null; }
  const id = url.origin === from.origin && url.pathname.startsWith(from.pathname) ? url.pathname.slice(from.pathname.length).split("/")[0].toLowerCase() : "";
  return UUID.test(id) ? id : null;
}

/**
 * @param {object} o  `el`, `read`, `button` and `alert`, of the page; `unlinked`, the clients without a project; `place`, the address of Plane
 *   with its workspace; `done(name)`, once one is linked; `none()`, when there is none left
 */
export function openLinks({ el, read, button, alert, unlinked, place, done, none }) {
  const f = t.link;
  let clients = [], sending = false;
  const who = el("select", { name: "client", onchange: () => mark(who) }), address = el("input", { class: "ok-input", name: "address", inputmode: "url", autocomplete: "off", autocapitalize: "off", spellcheck: "false", placeholder: f.example(place), oninput: () => mark(address) });
  const lines = new Map([who, address].map((control) => { const line = el("p", { class: "ok-field-error", id: "tar-wrong-" + control.name, hidden: true }); control.setAttribute("aria-describedby", line.id); return [control, line]; }));
  /** What is wrong with one field, beside it. It goes when the field is changed. */
  function mark(control, problem = "") {
    const line = lines.get(control);
    line.hidden = !problem; line.textContent = problem;
    problem ? control.setAttribute("aria-invalid", "true") : control.removeAttribute("aria-invalid");
    return problem !== "";
  }
  const body = el("form", { id: "tar-link", class: "ok-dialog-b", novalidate: true, onsubmit: submit }), go = el("button", { type: "submit", form: "tar-link", class: "ok-btn is-primary", disabled: true }, f.send), leave = button(f.cancel, () => box.close());
  const box = el("dialog", { class: "ok-dialog tar-dialog", "aria-label": f.start, onclose: () => box.remove(), oncancel: (event) => { if (sending) event.preventDefault(); } },
    el("div", { class: "ok-dialog-h" }, el("h2", { class: "ok-h2", tabindex: "-1", autofocus: true }, f.start)), body, el("div", { class: "ok-dialog-f" }, leave, go));
  const labelled = (text, control, inside, ...more) => el("div", { class: "tar-field" }, el("label", { class: "ok-field" }, el("span", { class: "ok-field-label" }, text), inside), lines.get(control), ...more);
  const registry = async () => (await read(REGISTRY)).clients;

  /** The clients that have none now, by what the portal says and not by what the page had. `before`: what there is to say first. */
  async function offer(before = null) {
    const chosen = who.value;
    go.disabled = true;
    body.replaceChildren(el("p", { role: "status" }, f.loading));
    try { clients = (await registry()).filter(({ id, state, plane }) => unlinked.includes(id) && state === "active" && !plane).sort((a, b) => a.name.localeCompare(b.name, "es")); }
    catch { return body.replaceChildren(el("div", { role: "alert" }, el("p", {}, f.unread), button(t.retry, () => offer(before)))); }
    if (!clients.length) { box.close(); return none(); }
    who.replaceChildren(...(clients.length > 1 ? [el("option", { value: "" }, f.pick)] : []), ...clients.map(({ id, name }) => el("option", { value: id }, name)));
    if (clients.some(({ id }) => id === chosen)) who.value = chosen;
    body.replaceChildren(...[before, labelled(f.client, who, el("span", { class: "ok-select" }, who)),
      labelled(f.address, address, address, el("p", {}, f.about + " ", el("a", { class: "ok-link", href: place + "/projects/", target: "_blank", rel: "noopener noreferrer" }, f.see))), el("p", {}, f.forever)].filter(Boolean));
    go.disabled = false;
  }
  /** What came of it: `done`, or why not. When nobody knows, the portal says how it is. */
  async function send({ id, version }, project) {
    let csrf, response;
    try { ({ csrf_token: csrf } = await read("/auth/session")); } catch { return { why: "failed" }; }
    try { response = await ask(`${REGISTRY}/${id}`, { method: "PATCH", headers: { "content-type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify({ version, plane_project_id: project }), signal: AbortSignal.timeout(LATE) }); } catch { /* it is looked at below */ }
    if (response?.ok) return { done: true };
    if (response && response.status < 500) {
      const { error, client_id: client } = await response.json().catch(() => ({}));
      if (error?.code === "plane_project_taken") return { why: "taken", client };
      return { why: { version_conflict: "changed", agent_grant_out_of_scope: "agent" }[error?.code] ?? (response.status === 403 ? "forbidden" : "failed") };
    }
    const now = await registry().catch(() => null);
    return now?.find((one) => one.id === id)?.plane?.project_id === project ? { done: true } : { why: now ? "failed" : "unknown" };
  }
  async function submit(event) {
    event.preventDefault();
    if (sending) return;
    const text = address.value.trim(), project = projectOf(text, place), one = clients.find(({ id }) => id === who.value);
    // All that is missing is said at once, and the first one is ready to be filled in.
    const [first] = [[who, one ? "" : f.missing.client], [address, !text ? f.missing.address : project ? "" : f.missing.wrong(place)]].filter(([control, problem]) => mark(control, problem));
    if (first) return first[0].focus();
    const all = [go, leave, who, address];
    sending = true;
    for (const control of all) control.disabled = true;
    go.textContent = f.sending;
    const said = await send(one, project), other = said.why === "taken" ? (await registry().catch(() => [])).find(({ id }) => id === said.client)?.name : "";
    sending = false;
    go.textContent = f.send;
    for (const control of all) control.disabled = false;
    if (said.done) { box.close(); return done(one.name); }
    offer(alert(said.why === "taken" ? f.not.taken(other) : f.not[said.why]));
  }
  document.body.append(box);
  box.showModal();
  offer();
}
