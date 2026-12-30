// OikSys frame v1 · what each agent has done, drawn: in the record of Administración and in Mi perfil. By days, and in each day by agents: what it
// proposed, with its yes and its result as steps of their own, and under it, smaller, what it read. The style is in agent-record.css.
import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import { stepsOf } from "./agent-record.js";
import { longDay, shortDay } from "./work-dates.js";
import D from "./es-agent-record.js";

// The agents' piece of brand/oiksys-mark.svg: an agent is always this square, whatever program it is.
const PIECE = "M62.69,7.86c8.41,2.53 15.76,7.51 21.22,14.11c-1.21,0.23 -2.41,0.46 -3.62,0.69c-5.53,1.05 -11.03,2.29 -14.81,6.85c-3.13,3.77 -4.83,8.75 -5.97,13.44c-2.88,11.92 -1.56,25.91 -8.04,36.73c-2.59,4.34 -5.46,9.27 -10.35,11.37c-1.17,0.5 -2.46,0.85 -3.76,1.11c-8.4,-2.51 -15.74,-7.47 -21.2,-14.04c1.11,-0.21 2.21,-0.45 3.31,-0.73c4.51,-1.13 8.81,-1.59 12.63,-4.55c4.7,-3.64 6.96,-9.95 8.33,-15.54c2.85,-11.56 1.78,-24.6 7.24,-35.43c2.45,-4.86 5.98,-10.68 11.2,-12.92c1.19,-0.51 2.51,-0.84 3.81,-1.09z";
// More names than these are opened by whoever wants to read them.
const NAMED = 4;
const two = (n) => String(n).padStart(2, "0"), localDay = (at) => `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
const hourOf = (at) => new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit" }).format(at);
/** The hour, and before it the day when it is not the one of the title that it is under. */
export const momentIn = (day, iso) => { const at = new Date(iso), own = localDay(at); return own === day ? hourOf(at) : `${shortDay(own)}, ${hourOf(at)}`; };
const time = (day, iso, say = (text) => text) => html`<time datetime=${iso}>${say(momentIn(day, iso))}</time>`;
const initial = (name) => [...(name ?? "").trim()][0]?.toUpperCase() ?? "";

const sign = (name) => html`<span class="ok-act-sign" aria-hidden="true"><svg viewBox="6 6 88 88"><path d=${PIECE}/></svg>${initial(name) ? html`<span>${initial(name)}</span>` : nothing}</span>`;

function change(one, day, who) {
  const names = one.clients.map((client) => client.name), sum = (key) => one.clients.reduce((all, client) => all + client[key], 0);
  const title = D.title({ ...one, app: one.app.name, clients: names, to: one.to?.name, things: sum("things") }), told = { who, app: one.app.name, change: one.change, things: sum("things"), made: sum("made"), unknown: sum("unknown") };
  // How each client is, only when they are not all the same.
  const apart = one.clients.length > 1 && ["doing", "partly", "unknown"].includes(one.state);
  return html`<li class="ok-act" data-state=${one.state}><h4>${one.href ? html`<a href=${one.href}>${title}</a>` : title}</h4>
    <ol>${stepsOf(one).map(({ mark, what, at }) => html`<li data-mark=${mark}><span>${D.steps[what](told)}</span>${at ? time(day, at) : nothing}</li>`)}</ol>
    ${apart ? html`<ul>${one.clients.map((client) => html`<li>${D.part(client)}</li>`)}</ul>` : nothing}</li>`;
}
function read(one, day) {
  if (one.kind === "texts") {
    const { client, known, questions } = one, said = !questions ? D.known(client.name, known) : !known ? D.questions(client.name, questions) : D.both(client.name, known, questions);
    return html`<li><span>${said}</span>${time(day, one.at, known + questions > 1 ? D.last : undefined)}</li>`;
  }
  const names = one.clients.map((client) => client.name), many = names.length > NAMED;
  return html`<li><span>${D.asked(one.app.name, many ? D.more(names.slice(0, NAMED - 1), names.length - NAMED + 1) : D.list(names), one.times)}
    ${many ? html`<details class="ok-more-of"><summary>${D.everyone(names.length)}</summary><p>${D.list(names)}</p></details>` : nothing}</span>${time(day, one.at, one.times > 1 ? D.last : undefined)}</li>`;
}

/**
 * @param {ReturnType<typeof import("./agent-record.js").daysOf>["days"]} days
 * @param {{ called: (agent: object) => string, own?: string }} o  called: the name of an agent, between quotes and told apart from another one with the
 *   same name. own: how whoever looks is called, when they are all theirs: an agent is then named where it changes, and not every day.
 *   Without it, each one says whose it is.
 */
export function recordDays(days, { called, own }) {
  const mine = own !== undefined;
  let before;
  return html`<div class="ok-acts">${repeat(days, ({ day }) => day, ({ day, agents }) => html`<section class="ok-acts-day"><h3>${longDay(day).replace(/^el /, "").replace(/^./, (letter) => letter.toUpperCase())}</h3>
    ${repeat(agents, ({ agent }) => agent.id, ({ agent, person, changes, reads }) => { const name = mine ? own : person?.name ?? "", named = !mine || agent.id !== before; before = agent.id; return html`<div class="ok-acts-of">
      ${named ? html`<p class="ok-acts-who">${sign(name)}<span>${mine ? html`<b>${called(agent)}</b>` : html`<b>${D.of(name)}</b><small>${called(agent)}</small>`}</span></p>` : nothing}
      <div>${changes.length ? html`<ul class="ok-acts-changes">${repeat(changes, (one) => one.id, (one) => change(one, day, mine ? null : name))}</ul>` : nothing}
        ${reads.length ? html`<ul class="ok-acts-reads">${reads.map((one) => read(one, day))}</ul>` : nothing}</div>
    </div>`; })}</section>`)}</div>`;
}
