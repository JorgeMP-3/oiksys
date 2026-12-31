// A new piece with its steps, or a copy of one for another client: what is chosen, and creating it. The server does all of it and
// says how much there is (docs/contracts/oiksys-plane-tasks-v1.md, «Creating»); here it is only asked again until it is whole.
import { ask } from "/_frame/v1/session.js";
import t from "/tareas/es.mjs";

const API = "/api/tareas/v1/", p = t.piece;
// The gateway waits twelve seconds for the application. A piece that needs longer than the second one is left for later, and the list says so.
const LATE = 15_000, MOST = 90_000;
// From how many seconds of waiting it is said why.
const BUSY = 10;
const pause = (seconds) => new Promise((go) => setTimeout(go, seconds * 1000));

/**
 * Asks for a piece until it is whole. What it gives: what the server said of it, or `code`, why not; `unknown`, when nobody knows.
 * It is always the same one: whoever asks twice with the same `id` gets the first.
 */
export async function finishPiece({ read, body, say }) {
  const end = Date.now() + MOST, given = [];
  let at = [0, 0];
  for (;;) {
    let said = null, expired = false, busy = false;
    try {
      const { csrf_token: csrf } = await read("/auth/session");
      const response = await ask(API + "crear", { method: "POST", headers: { "content-type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify(body), signal: AbortSignal.timeout(LATE) }), answer = await response.json().catch(() => null);
      if (response.ok && answer) said = answer;
      // The pass ran out on its way: nothing was done, and the next one is new. If it is the session, `ask` stops the page by itself.
      else if (response.status === 401) expired = true;
      else if (answer?.error?.code === "too_many") busy = true;
      else if (response.status < 500 && response.status !== 429 && answer?.error?.code || answer?.error?.code === "kinds_unreadable") return { code: answer.error.code };
    } catch { /* nobody knows whether it arrived: it is asked again */ }
    if (said) { at = [said.made, said.of]; given.push(...said.given ?? []); if (said.done) return { ...said, given: [...new Set(given)] }; say(said.made, said.of, said.wait >= BUSY); }
    if (busy) say(...at, true);
    if (Date.now() > end) return { code: "unknown" };
    await pause(said ? said.wait : expired ? 0.3 : busy ? 10 : 3);
  }
}

/**
 * The form. `from`, the task that is copied, or null; `names`, the ones of the clients, that are on their way; `draw`, puts something in the
 * page; `made`, what is done when the only one that was asked for is in Plane. A copy can go to several clients: each one is a piece of its own, with its own result.
 */
export async function openPiece({ el, read, button, alert, refused, from, draw, names: coming, leave, made }) {
  // The identifier is of this form and of each client, and not of each press: however many times it is asked for, it is one piece.
  const ids = new Map(), idOf = (client) => ids.get(client) ?? ids.set(client, crypto.randomUUID()).get(client), path = from ? `copiar?item=${encodeURIComponent(from.id)}` : "crear?";
  let names = new Map(), chosen = [], turn = 0, began = false, steps = [], done = [];
  // What each client has, once it is read, and what has already left for it: that is asked for again as it was.
  const places = new Map(), left = new Map(), kept = { title: from?.title ?? "", due: "", people: new Map(), marks: null };
  const back = button(p.back, () => leave()), screen = (...body) => draw(el("section", { class: "tar-piece" }, el("h2", {}, from ? p.copying(from.title) : p.create), ...body));
  const unread = (error, again) => screen(refused(p.not, error.code, p.unread), el("div", { class: "tar-do" }, button(t.retry, again), back));
  screen(el("p", { role: "status" }, p.loading));
  let clients;
  try { [{ clients }, names] = await Promise.all([read(API + path), coming]); } catch (error) { return unread(error, () => openPiece({ el, read, button, alert, refused, from, draw, names: coming, leave, made })); }
  if (!clients.length) return screen(alert(from ? p.none : p.nowhere, ""), back);
  clients = clients.filter((one) => names.has(one)).sort((a, b) => names.get(a).localeCompare(names.get(b), "es"));
  if (!clients.length) return screen(alert(p.unread), back);

  const several = Boolean(from) && clients.length > 1, listed = (all) => new Intl.ListFormat("es").format(all);
  const field = (label, control, ...more) => el("label", { class: "ok-field" }, el("span", { class: "ok-field-label" }, label), control, ...more);
  const select = (name, pick, options, now, onchange) => { const one = el("select", { name, required: true, onchange }, pick ? el("option", { value: "" }, pick) : null, ...options.map(([value, text]) => el("option", { value, selected: value === now }, text))); return el("div", { class: "ok-select" }, one); };
  const check = (name, value, text, checked, onchange) => el("label", { class: "ok-check" }, el("input", { type: "checkbox", name, value, checked, onchange }), text);
  const form = el("form", { class: "tar-piece", onsubmit: submit }), results = el("ul", { class: "tar-results", "aria-live": "polite" }), notes = el("div", { class: "tar-piece", role: "status" }), where = el("div", {}), rest = el("div", { class: "tar-piece" }), go = el("button", { type: "submit", class: "ok-btn is-primary", disabled: true }, from ? p.sendCopy : p.send);
  form.append(where, rest, notes, el("div", { class: "tar-do" }, go, back));
  screen(...(from ? [el("p", {}, p.goes)] : []), results, form);
  pickers();
  if (clients.length === 1) choose(clients);

  /** Where it goes. The ones where it already is are not offered again. */
  function pickers() {
    const open = clients.filter((one) => !done.includes(one));
    where.replaceChildren(several ? el("fieldset", { class: "tar-marks" }, el("legend", {}, p.clients), ...open.map((one) => check("client", one, names.get(one), chosen.includes(one), () => choose([...form.querySelectorAll('input[name="client"]:checked')].map(({ value }) => value)))))
      : field(p.client, select("client", clients.length > 1 ? p.pickClient : null, open.map((one) => [one, names.get(one)]), clients.length === 1 ? clients[0] : "", (event) => choose(event.target.value ? [event.target.value] : []))));
  }
  async function choose(these) {
    const mine = ++turn;
    chosen = these;
    go.disabled = true; notes.replaceChildren();
    if (!these.length) return rest.replaceChildren();
    const missing = these.filter((one) => !places.has(one));
    if (missing.length) {
      rest.replaceChildren(el("p", { role: "status" }, p.loading));
      const read_ = await Promise.allSettled(missing.map((one) => read(`${API}${path}&client=${encodeURIComponent(one)}`).then((said) => places.set(one, said))));
      if (mine !== turn) return;
      const failed = missing.filter((_, n) => read_[n].status === "rejected"), code = read_.find(({ status }) => status === "rejected")?.reason.code;
      if (failed.length) { rest.replaceChildren(refused(p.not, code, p.unread, several ? listed(failed.map((one) => names.get(one))) + ": " : ""), button(t.retry, () => choose(these))); return code; }
    }
    fill();
  }
  /** What there is to write for these clients. What had been written stays, if it is still worth something here. */
  function fill() {
    const all = chosen.map((one) => places.get(one)), [first] = all, kinds = first.kinds ?? [], kind = from ? null : kinds.find((one) => one.id === kept.kind) ?? (kinds.length === 1 ? kinds[0] : null);
    // Of a person or a label that only some of the clients have, the others say what to do.
    const called = new Map(all.flatMap(({ people }) => people).map((one) => [one.id, one.name]).sort(([, a], [, b]) => a.localeCompare(b, "es")));
    steps = from ? first.steps.map(({ name }, n) => ({ name, people: [...new Set(all.flatMap((one) => one.steps[n].people))], away: first.steps[n].away.filter((who) => all.every((one) => one.steps[n].away.includes(who))) })) : (kind?.steps ?? []).map((name) => ({ name, people: null, away: [] }));
    const longest = Math.max(0, ...steps.map(({ name }) => name.length + 3));
    const title = el("input", { class: "ok-input", name: "title", required: true, maxlength: 255 - longest, autocomplete: "off", value: kept.title, oninput: (event) => { kept.title = event.target.value; } });
    const due = el("input", { class: "ok-input", type: "date", name: "due", required: !from, value: kept.due, oninput: (event) => { kept.due = event.target.value; } });
    const step = ({ name, people, away }, n) => {
      const key = `${n} ${name}`, common = kept.people.get(key) ?? (people && (people.length || !away.length) ? people.join() : null), own = several && chosen.length === 1 ? kept.people.get(`${key} ${chosen[0]}`) : undefined;
      // Of the only client that is left, who had been chosen for it alone.
      const before = own !== undefined && (common === null || !common.split(",").every((one) => !one || called.has(one))) ? own : common, known = before !== null && before.split(",").filter(Boolean).every((one) => called.has(one));
      // Several at once can only come from the original: they stay together as one more of what can be chosen.
      const together = people?.length > 1 ? [[people.join(), listed(people.map((one) => called.get(one)))]] : [];
      const others = el("div", { class: "tar-piece" }), instead = (value) => others.replaceChildren(...chosen.filter((one) => !fits(places.get(one), value)).map((one) => {
        const own = `${key} ${one}`, here = places.get(one).people.map(({ id, name: who }) => [id, who]), now = kept.people.get(own);
        return field(p.instead(name, names.get(one)), select(`step-${n}-${one}`, p.pick, [...here, ["-", p.nobody]], now === undefined ? "" : now || "-", (event) => { event.target.value ? kept.people.set(own, event.target.value === "-" ? "" : event.target.value) : kept.people.delete(own); }), el("span", { class: "ok-hint" }, p.notThere(listed(value.split(",").filter((id) => !here.some(([who]) => who === id)).map((id) => called.get(id))))));
      }));
      const value = known ? before || "-" : "", who = select("step-" + n, p.pick, [...together, ...called, ["-", p.nobody]], value, (event) => { kept.people.set(key, event.target.value === "-" ? "" : event.target.value || null); instead(event.target.value); });
      instead(value);
      return el("div", { class: "tar-piece" }, field(name, who, away.length ? el("span", { class: "ok-hint" }, p.away(listed(away.map((one) => one ?? p.someone)))) : null), others);
    };
    const choices = [...new Set(all.flatMap((one) => one.choices.map(({ name }) => name)))].map((name) => {
      const options = all.flatMap((one) => one.choices.filter((choice) => choice.name === name).flatMap((choice) => choice.options));
      return { name, options: [...new Set(options.map((one) => one.name))].sort((a, b) => a.localeCompare(b, "es")).map((one) => ({ name: one, on: options.some((option) => option.name === one && option.on) })) };
    });
    const without = el("div", {}), lacking = () => { const on = marked(); without.replaceChildren(...(several ? chosen : []).flatMap((one) => { const has = labelsAt(places.get(one)), not = on.filter((mark) => !has.has(mark)); return not.length ? [el("p", {}, p.without(names.get(one), listed(not.map((mark) => `«${mark.split("\n")[1]}»`))))] : []; })); };
    const marks = (choice) => el("fieldset", { class: "tar-marks" }, el("legend", {}, choice.name), ...choice.options.map((one) => { const mark = `${choice.name}\n${one.name}`; return check("label", mark, one.name, kept.marks ? kept.marks.has(mark) : one.on, () => { kept.marks = new Set([...(kept.marks ?? []), ...marked()]); for (const input of form.querySelectorAll('input[name="label"]:not(:checked)')) kept.marks.delete(input.value); lacking(); }); }));
    const lacks = kind?.missing.length ? alert(p.missing(kind.missing.map((one) => `«${one}»`).join(", "))) : null, stays = all.map((one, n) => [chosen[n], (one.left ?? []).filter((label) => all.length === 1 || !choices.some(({ options }) => options.some(({ name }) => label.endsWith(name))))]).filter(([, some]) => some.length);
    rest.replaceChildren(...[from ? null : field(p.kind, select("kind", kinds.length > 1 ? p.pickKind : null, kinds.map((one) => [one.id, one.name]), kind?.id, (event) => { kept.kind = event.target.value; fill(); form.elements.kind.focus(); })), lacks,
      ...(kind || from ? [field(p.title, title), field(p.due, due, el("span", { class: "ok-hint" }, from ? p.dueCopy : p.dueAbout)), ...choices.map(marks), without, steps.length ? el("fieldset", {}, el("legend", {}, p.who), ...steps.map(step)) : el("p", {}, p.noSteps), el("p", {}, p.mine)] : []),
      ...stays.map(([one, some]) => el("p", {}, p.left(some.map((label) => `«${label}»`).join(", "), all.length > 1 ? names.get(one) : null)))].filter(Boolean));
    lacking();
    go.disabled = !(kind || from) || Boolean(lacks);
  }
  const fits = (place, value) => value.split(",").every((id) => !id || id === "-" || place.people.some((one) => one.id === id));
  const marked = () => [...form.querySelectorAll('input[name="label"]:checked')].map(({ value }) => value), labelsAt = (place) => new Map(place.choices.flatMap(({ name, options }) => options.map((one) => [`${name}\n${one.name}`, one.id])));
  /** What is asked for in one client. */
  function bodyOf(client) {
    const place = places.get(client), has = labelsAt(place), value = (name) => form.elements[name].value;
    const who = (n) => { const all = value("step-" + n), own = fits(place, all) ? all : value(`step-${n}-${client}`); return own === "-" ? [] : own.split(","); };
    return { id: idOf(client), client, ...(from ? { from: from.id } : { kind: value("kind") }), title: value("title"), ...(value("due") ? { due: value("due") } : {}), labels: marked().flatMap((mark) => has.get(mark) ?? []), steps: steps.map(({ name }, n) => ({ name, people: who(n) })) };
  }
  const link = (href, text) => el("a", { class: "ok-link", href, rel: "noopener noreferrer" }, text);
  async function submit(event) {
    event.preventDefault();
    if (began || !chosen.length || chosen.some((one) => !places.has(one))) return;
    // Once it has left, what is asked again is the same: what is written cannot change under it.
    for (const one of chosen) if (!left.has(one)) left.set(one, bodyOf(one));
    began = true;
    const say = el("p", {}, p.working(0, 0)), failed = [], many = chosen.length > 1;
    for (const one of form.elements) one.disabled = true;
    notes.replaceChildren(say, ...(many ? [el("p", {}, p.stay)] : []));
    for (const client of chosen) {
      const body = left.get(client), name = many ? names.get(client) + ": " : "";
      say.textContent = name + p.working(0, 0);
      const said = await finishPiece({ read, body, say: (some, of, busy) => { say.textContent = name + p.working(some, of) + (busy ? " " + p.busy : ""); } });
      if (said.item && !several) return made({ ...said, client }, body.title.trim(), names);
      if (said.item && clients.length > 1 && !many && !done.length) return made({ ...said, client }, body.title.trim(), names);
      if (said.item) {
        done.push(client);
        results.append(el("li", {}, el("p", { class: "ok-alert is-good" }, el("span", {}, p.done(body.title.trim(), names.get(client), said.made - 1), ...["given", "kept"].flatMap((what) => (said[what]?.length ? [" ", p[what](listed(said[what]))] : [])), " ", link("?item=" + encodeURIComponent(said.item), p.see), " · ", link(said.url, t.open)))));
        continue;
      }
      failed.push([client, said.code]);
      // Of what is not known, or of what is already there in part, only the rest can be asked for.
      if (!["unknown", "half_refused", "different"].includes(said.code)) { left.delete(client); places.delete(client); }
    }
    began = false;
    chosen = failed.map(([client]) => client);
    back.disabled = false;
    if (!chosen.length) return form.replaceChildren(el("div", { class: "tar-do" }, back));
    if (several) pickers();
    const why = failed.map(([client, code]) => { const of = several ? names.get(client) + ": " : ""; return code === "unknown" ? alert(of + p.unknown) : refused(p.not, code, p.not.failed, of); });
    if (chosen.every((one) => left.has(one))) { go.disabled = false; go.textContent = p.go; for (const one of where.querySelectorAll("input")) one.disabled = true; return notes.replaceChildren(...why); }
    for (const one of form.elements) one.disabled = false;
    // What stopped it may not let its place be read either, and then it is already said there.
    const again = await choose(chosen);
    notes.replaceChildren(...why.filter((_, n) => !again || failed[n][1] !== again));
  }
}
