// OikSys frame v1 · changing a to-do or giving it to another person: the same question in Inicio and in the page of its
// client. It asks for nothing: whoever opens it saves, and gives back the problem.
import { html, nothing } from "./lib/lit-html.js";
import T from "./es-work.js";
import { fieldsOf, overNow, problemText } from "./work-actions.js";
import { ask, askEnd, button, dayField, problemLine } from "./work-controls.js";
import { namedDay } from "./work-dates.js";

/**
 * @param {object} row  the to-do (home-model.js → todoRows), as it was when the question was opened
 * @param {{ people: { id: string, name: string, client_ids: string[] }[] | null, clients: { id: string, name: string }[] | null, latest: () => object | null, save: (change: { was: object, title: string, due: string | null, client: string | null, at: object | null, person: string | null, people: object[], name?: string, lost: object | null }) => Promise<{ kind: string } | null> }} o  latest: the same to-do as it is now, or null; lost: what was sent before and nobody answered
 */
export function editTodo(row, { people, clients, latest, save }) {
  // Whoever has it and its client stay in their lists, also when it could not be read what else there is.
  const w = T.todo, withOwn = (list, one) => (one?.id && !list.some(({ id }) => id === one.id) ? [one, ...list] : list), form = {};
  let own, all = people ?? [], places = clients ?? [];
  const fill = ({ title, due, client, person }) => { own = row.client; all = withOwn(all, row.people[0]); places = withOwn(places, own); Object.assign(form, { title, due: due ?? "", client: client ?? "", person: person ?? "" }); };
  fill(fieldsOf(row));
  // As in «Nuevo pendiente»: whoever does not see the client may not have it, and the one who was chosen stays, said.
  const sees = (one) => !form.client || (one.client_ids ? one.client_ids.includes(form.client) : form.client === (own?.id ?? ""));
  const chosenOf = () => all.find((one) => one.id === form.person), unable = () => { const one = chosenOf(); return one && !sees(one) ? w.unable(one.name) : ""; };
  // Who wrote it, and may therefore delete it, decides alone whether it is of a client or of nobody else (oiksys-work.v1,
  // what the portal keeps). For the others the client only changes for another one.
  const wrote = row.actions.includes("delete");
  // `still`: nothing else can be written, because it is being saved or because it is no longer theirs to change.
  let problem = "", still = false, refused = false, lost = null;
  const change = (name) => (event) => { form[name] = event.target.value; problem = ""; box.draw(); };
  const written = () => { const chosen = chosenOf(), client = form.client || null; return { title: form.title.trim(), due: form.due || null, client, at: places.find((one) => one.id === client) ?? null, person: chosen?.id ?? null, people: chosen ? [chosen] : [], name: chosen?.name, was: fieldsOf(row) }; };
  /** Puts what this person has changed over how it is now, and says what the two have changed, as it is now. */
  const follow = () => {
    const now = latest() ?? row, { change, both } = overNow(now, written(), lost), said = { title: now.title, due: namedDay(now.due), client: now.client?.name, person: now.people[0]?.name };
    row = now;
    fill(change);
    return both.map((field) => w.now[field](said[field]));
  };
  const send = async (event, close) => {
    event.preventDefault();
    if (still) return;
    if (!form.title.trim()) { problem = w.missing; box.draw(); return document.querySelector(".ok-ask input")?.focus(); }
    const both = follow(), asked = written();
    if (both.length) problem = w.changed("", both);
    if (both.length || unable()) { box.draw(); return document.querySelector(".ok-ask select[aria-invalid]")?.focus(); }
    // While nobody knows whether the last one was saved, how it was may not be how it is: that is looked at first.
    if (!lost && overNow(row, asked).same) return close();
    // What is on its way is what will be there when it closes: nothing else can be written until it is known.
    still = true;
    problem = "";
    box.draw();
    const before = row.revision, why = await save({ ...asked, lost });
    if (!why) return close();
    if (why.kind === "unknown") lost = asked;
    // After a no it is not offered again; what was written stays, to be copied.
    refused = still = why.kind === "denied";
    // Whoever was first has not lost anything, and neither has this person: each one sees what the other has put.
    if (why.kind !== "changed") problem = problemText(why);
    else { const now = follow(); problem = row.revision === before ? w.changedUnread(why.who) : w.changed(why.who, now); }
    box.draw();
  };
  const choose = (name, nobody, list, { bad = false, off = false } = {}) => html`<span class="ok-select"><select ?disabled=${still || off} @change=${change(name)} aria-invalid=${bad ? "true" : nothing} aria-describedby=${bad ? "ok-edit-problem" : nothing}>${nobody ? html`<option value="" .selected=${!form[name]}>${nobody}</option>` : nothing}${list.map((one) => html`<option value=${one.id} .selected=${one.id === form[name]}>${one.name}</option>`)}</select></span>`;
  const box = ask({ title: w.edit, body: (close) => { const wrong = unable() || problem; return html`<form class="ok-fill" novalidate @submit=${(event) => send(event, close)}>
      <label><span>${w.title}</span><input type="text" maxlength="200" autocomplete="off" enterkeyhint="done" ?readonly=${still} .value=${form.title} @input=${change("title")} aria-invalid=${problem === w.missing ? "true" : nothing} aria-describedby=${wrong ? "ok-edit-problem" : nothing}></label>
      <label><span>${w.client}</span>${choose("client", wrote || !own ? w.none : "", places, { off: !wrote && !own })}</label>
      <div class="ok-fill-pair">
        <label><span>${w.due}</span>${dayField(form.due, change("due"), still)}</label>
        <label><span>${w.who}</span>${choose("person", T.home.nobody, all.filter((one) => sees(one) || one.id === form.person), { bad: Boolean(unable()) })}</label>
      </div>
      ${wrong ? problemLine(wrong, nothing, "ok-edit-problem") : nothing}
      ${askEnd(close, refused ? nothing : button({ label: w.keep, type: "submit", variant: "primary", disabled: still }))}
    </form>`; } });
}
