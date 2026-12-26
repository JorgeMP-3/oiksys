// OikSys frame v1 · changing a to-do or giving it to another person: the same question in Inicio and in the page of its
// client. It asks for nothing: whoever opens it saves, and gives back the problem.
import { html, nothing } from "./lib/lit-html.js";
import T from "./es-work.js";
import { problemText } from "./work-actions.js";
import { ask, askEnd, button, dayField, problemLine } from "./work-controls.js";

/**
 * @param {object} row  the to-do (home-model.js → todoRows)
 * @param {{ people: { id: string, name: string, client_ids: string[] }[] | null, clients: { id: string, name: string }[] | null, save: (change: { title: string, due: string | null, client: string | null, at: object | null, person: string | null, people: object[], name?: string }) => Promise<{ kind: string } | null> }} o
 */
export function editTodo(row, { people, clients, save }) {
  // Whoever has it and its client stay in their lists, also when it could not be read what else there is.
  const w = T.todo, now = row.people[0], own = row.client, withOwn = (list, one) => (one?.id && !list.some(({ id }) => id === one.id) ? [one, ...list] : list);
  const all = withOwn(people ?? [], now), places = withOwn(clients ?? [], own), form = { title: row.title, due: row.due ?? "", client: own?.id ?? "", person: now?.id ?? "" };
  // As in «Nuevo pendiente»: whoever does not see the client may not have it, and the one who was chosen stays, said.
  const sees = (one) => !form.client || (one.client_ids ? one.client_ids.includes(form.client) : form.client === (own?.id ?? ""));
  const chosenOf = () => all.find((one) => one.id === form.person), unable = () => { const one = chosenOf(); return one && !sees(one) ? w.unable(one.name) : ""; };
  // Who wrote it, and may therefore delete it, decides alone whether it is of a client or of nobody else (oiksys-work.v1,
  // what the portal keeps). For the others the client only changes for another one.
  const wrote = row.actions.includes("delete"), closed = !wrote && !own;
  // `still`: nothing else can be written, because it is being saved or because it is no longer theirs to change.
  let problem = "", still = false, refused = false;
  const change = (name) => (event) => { form[name] = event.target.value; problem = ""; box.draw(); };
  const send = async (event, close) => {
    event.preventDefault();
    if (still) return;
    const title = form.title.trim(), due = form.due || null, client = form.client || null, chosen = chosenOf();
    if (!title) { problem = w.missing; box.draw(); return document.querySelector(".ok-ask input")?.focus(); }
    if (unable()) return document.querySelector(".ok-ask select[aria-invalid]")?.focus();
    if (title === row.title && due === row.due && client === (own?.id ?? null) && form.person === (now?.id ?? "")) return close();
    // What is on its way is what will be there when it closes: nothing else can be written until it is known.
    still = true;
    problem = "";
    box.draw();
    const why = await save({ title, due, client, at: places.find((one) => one.id === client) ?? null, person: chosen?.id ?? null, people: chosen ? [chosen] : [], name: chosen?.name });
    if (!why) return close();
    // After a no it is not offered again; what was written stays, to be copied.
    refused = still = why.kind === "denied";
    problem = problemText(why);
    box.draw();
  };
  const choose = (name, nobody, list, { bad = false, off = false } = {}) => html`<span class="ok-select"><select ?disabled=${still || off} @change=${change(name)} aria-invalid=${bad ? "true" : nothing} aria-describedby=${bad ? "ok-edit-problem" : nothing}>${nobody ? html`<option value="" .selected=${!form[name]}>${nobody}</option>` : nothing}${list.map((one) => html`<option value=${one.id} .selected=${one.id === form[name]}>${one.name}</option>`)}</select></span>`;
  const box = ask({ title: w.edit, body: (close) => { const wrong = unable() || problem; return html`<form class="ok-fill" novalidate @submit=${(event) => send(event, close)}>
      <label><span>${w.title}</span><input type="text" maxlength="200" autocomplete="off" enterkeyhint="done" ?readonly=${still} .value=${form.title} @input=${change("title")} aria-invalid=${problem === w.missing ? "true" : nothing} aria-describedby=${wrong ? "ok-edit-problem" : nothing}></label>
      <label><span>${w.client}</span>${choose("client", wrote || !own ? w.none : "", places, { off: closed })}</label>
      <div class="ok-fill-pair">
        <label><span>${w.due}</span>${dayField(form.due, change("due"), still)}</label>
        <label><span>${w.who}</span>${choose("person", T.home.nobody, all.filter((one) => sees(one) || one.id === form.person), { bad: Boolean(unable()) })}</label>
      </div>
      ${wrong ? problemLine(wrong, nothing, "ok-edit-problem") : nothing}
      ${askEnd(close, refused ? nothing : button({ label: w.keep, type: "submit", variant: "primary", needs: "todos", disabled: still }))}
    </form>`; } });
}
