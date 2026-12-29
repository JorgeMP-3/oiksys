// A new piece with its steps, or a copy of one for another client: what is chosen, and creating it. The server does all of it and
// says how much there is (docs/contracts/oiksys-plane-tasks-v1.md, «Creating»); here it is only asked again until it is whole.
import { ask } from "/_frame/v1/session.js";
import t from "/tareas/es.mjs";

const API = "/api/tareas/v1/", p = t.piece;
// The gateway waits twelve seconds for the application. A piece that needs longer than the second one is left for later, and the list says so.
const LATE = 15_000, MOST = 90_000;
const pause = (seconds) => new Promise((go) => setTimeout(go, seconds * 1000));

/**
 * Asks for a piece until it is whole. What it gives: what the server said of it, or `code`, why not; `unknown`, when nobody knows.
 * It is always the same one: whoever asks twice with the same `id` gets the first.
 */
export async function finishPiece({ read, body, say }) {
  const end = Date.now() + MOST, given = [];
  for (;;) {
    let said = null, expired = false;
    try {
      const { csrf_token: csrf } = await read("/auth/session");
      const response = await ask(API + "crear", { method: "POST", headers: { "content-type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify(body), signal: AbortSignal.timeout(LATE) }), answer = await response.json().catch(() => null);
      if (response.ok && answer) said = answer;
      // The pass ran out on its way: nothing was done, and the next one is new. If it is the session, `ask` stops the page by itself.
      else if (response.status === 401) expired = true;
      else if (response.status < 500 && response.status !== 429 && answer?.error?.code || answer?.error?.code === "kinds_unreadable") return { code: answer.error.code };
    } catch { /* nobody knows whether it arrived: it is asked again */ }
    if (said) { given.push(...said.given ?? []); if (said.done) return { ...said, given: [...new Set(given)] }; say(said.made, said.of); }
    if (Date.now() > end) return { code: "unknown" };
    await pause(said ? said.wait : expired ? 0.3 : 3);
  }
}

/**
 * The form. `from`, the task that is copied, or null; `names`, the ones of the clients, that are on their way; `draw`, puts something in the
 * page; `made`, what is done when it is in Plane.
 */
export async function openPiece({ el, read, button, alert, from, draw, names: coming, leave, made }) {
  // The identifier is of this form, and not of each press: however many times it is asked for, it is one piece.
  const id = crypto.randomUUID(), path = from ? `copiar?item=${encodeURIComponent(from.id)}` : "crear?";
  let names = new Map(), place = null, steps = [], turn = 0, began = false;
  const kept = { title: from?.title ?? "", due: "", people: new Map(), marks: null };
  const back = button(p.back, () => leave()), screen = (...body) => draw(el("section", { class: "tar-piece" }, el("h2", {}, from ? p.copying(from.title) : p.create), ...body));
  const unread = (error, again) => screen(alert(t.piece.not[error.code] ?? p.unread), el("div", { class: "tar-do" }, button(t.retry, again), back));
  screen(el("p", { role: "status" }, p.loading));
  let clients;
  try { [{ clients }, names] = await Promise.all([read(API + path), coming]); } catch (error) { return unread(error, () => openPiece({ el, read, button, alert, from, draw, names: coming, leave, made })); }
  if (!clients.length) return screen(alert(from ? p.none : p.nowhere, ""), back);
  clients = clients.filter((one) => names.has(one)).sort((a, b) => names.get(a).localeCompare(names.get(b), "es"));
  if (!clients.length) return screen(alert(p.unread), back);

  const field = (label, control, ...more) => el("label", { class: "ok-field" }, el("span", { class: "ok-field-label" }, label), control, ...more);
  const select = (name, pick, options, chosen, onchange) => { const one = el("select", { name, required: true, onchange }, pick ? el("option", { value: "" }, pick) : null, ...options.map(([value, text]) => el("option", { value, selected: value === chosen }, text))); return el("div", { class: "ok-select" }, one); };
  const form = el("form", { class: "tar-piece", onsubmit: submit }), notes = el("div", { role: "status" }), rest = el("div", { class: "tar-piece" }), go = el("button", { type: "submit", class: "ok-btn is-primary", disabled: true }, from ? p.sendCopy : p.send);
  const client = select("client", clients.length > 1 ? p.pickClient : null, clients.map((one) => [one, names.get(one)]), clients.length === 1 ? clients[0] : "", (event) => choose(event.target.value));
  form.append(field(p.client, client), rest, notes, el("div", { class: "tar-do" }, go, back));
  screen(...(from ? [el("p", {}, p.goes)] : []), form);
  if (clients.length === 1) choose(clients[0]);

  async function choose(chosen) {
    const mine = ++turn;
    place = null; go.disabled = true; notes.replaceChildren();
    if (!chosen) return rest.replaceChildren();
    rest.replaceChildren(el("p", { role: "status" }, p.loading));
    try {
      const said = await read(`${API}${path}&client=${encodeURIComponent(chosen)}`);
      if (mine !== turn) return;
      place = said;
      fill();
    } catch (error) { if (mine === turn) rest.replaceChildren(alert(t.piece.not[error.code] ?? p.unread), button(t.retry, () => choose(chosen))); }
  }
  /** What there is to write for this client. What had been written stays, if it is still worth something here. */
  function fill() {
    const kinds = place.kinds ?? [], kind = from ? null : kinds.find((one) => one.id === kept.kind) ?? (kinds.length === 1 ? kinds[0] : null);
    steps = from ? place.steps : (kind?.steps ?? []).map((name) => ({ name, people: null, away: [] }));
    const longest = Math.max(0, ...steps.map(({ name }) => name.length + 3)), called = new Map(place.people.map((one) => [one.id, one.name]));
    const title = el("input", { class: "ok-input", name: "title", required: true, maxlength: 255 - longest, autocomplete: "off", value: kept.title, oninput: (event) => { kept.title = event.target.value; } });
    const due = el("input", { class: "ok-input", type: "date", name: "due", required: !from, value: kept.due, oninput: (event) => { kept.due = event.target.value; } });
    const step = ({ name, people, away }, n) => {
      const key = `${n} ${name}`, before = kept.people.get(key) ?? (people && (people.length || !away.length) ? people.join() : null), known = before !== null && before.split(",").filter(Boolean).every((one) => called.has(one));
      // Several at once can only come from the original: they stay together as one more of what can be chosen.
      const several = people?.length > 1 ? [[people.join(), people.map((one) => called.get(one)).join(", ")]] : [];
      const who = select("step-" + n, p.pick, [...several, ...called, ["-", p.nobody]], known ? before || "-" : "", (event) => { kept.people.set(key, event.target.value === "-" ? "" : event.target.value || null); });
      return field(name, who, away.length ? el("span", { class: "ok-hint" }, p.away(new Intl.ListFormat("es").format(away.map((one) => one ?? p.someone)))) : null);
    };
    const marks = (choice) => el("fieldset", { class: "tar-marks" }, el("legend", {}, choice.name), ...choice.options.map((one) => el("label", { class: "ok-check" }, el("input", { type: "checkbox", name: "label", value: one.id, checked: kept.marks ? kept.marks.has(one.name) : one.on, onchange: remember }), one.name)));
    const remember = () => { kept.marks = new Set([...form.querySelectorAll('input[name="label"]:checked')].map((one) => one.closest("label").textContent)); };
    const lacks = kind?.missing.length ? alert(p.missing(kind.missing.map((one) => `«${one}»`).join(", "))) : null;
    rest.replaceChildren(...[from ? null : field(p.kind, select("kind", kinds.length > 1 ? p.pickKind : null, kinds.map((one) => [one.id, one.name]), kind?.id, (event) => { kept.kind = event.target.value; fill(); form.elements.kind.focus(); })), lacks,
      ...(kind || from ? [field(p.title, title), field(p.due, due, el("span", { class: "ok-hint" }, from ? p.dueCopy : p.dueAbout)), ...place.choices.map(marks), steps.length ? el("fieldset", {}, el("legend", {}, p.who), ...steps.map(step)) : el("p", {}, p.noSteps), el("p", {}, p.mine)] : []),
      place.left?.length ? el("p", {}, p.left(place.left.map((one) => `«${one}»`).join(", "))) : null].filter(Boolean));
    go.disabled = !(kind || from) || Boolean(lacks);
  }
  let body = null;
  async function submit(event) {
    event.preventDefault();
    if (began || !place) return;
    const chosen = (name) => form.elements[name].value;
    // Once it has left, what is asked again is the same: what is written cannot change under it.
    body ??= { id, client: place.client, ...(from ? { from: from.id } : { kind: chosen("kind") }), title: chosen("title"), ...(chosen("due") ? { due: chosen("due") } : {}), labels: [...form.querySelectorAll('input[name="label"]:checked')].map((one) => one.value),
      steps: steps.map(({ name }, n) => ({ name, people: chosen("step-" + n) === "-" ? [] : chosen("step-" + n).split(",") })) };
    began = true;
    const all = [...form.elements];
    for (const one of all) one.disabled = true;
    const say = el("p", {}, p.working(0, 0));
    notes.replaceChildren(say);
    const said = await finishPiece({ read, body, say: (some, of) => { say.textContent = p.working(some, of); } });
    if (said.item) return made({ ...said, client: body.client }, body.title.trim(), names);
    began = false;
    back.disabled = false; go.disabled = false;
    notes.replaceChildren(alert(said.code === "unknown" ? p.unknown : p.not[said.code] ?? p.not.failed));
    // Of what is not known, or of what is already there in part, only the rest can be asked for.
    if (["unknown", "half_refused", "different"].includes(said.code)) { go.textContent = p.go; return; }
    body = null;
    for (const one of all) one.disabled = false;
  }
}
