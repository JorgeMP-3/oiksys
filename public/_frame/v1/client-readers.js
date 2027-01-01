// OikSys frame v1 · who else can read this client's texts. The list comes from the same rule as the agent's. Only what the
// viewer already has on this page says who did what here (docs/contracts/oiksys-context-v1.md).
import { callsOf, dayOf, onDay } from "./client-model.js";
import T from "./es-client-readers.js";

const PERSON = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Only a complete list can establish a sole reader of the texts. The card and contacts have a wider audience. */
export function colleaguesOf(body, client) {
  const valid = (one) => PERSON.test(one?.id ?? "") && typeof one.name === "string" && one.name.trim() && !one.name.normalize("NFKC").includes("@");
  if (body?.schema_version !== "oiksys.client-colleagues.v1" || body.client_id !== client || !Array.isArray(body.people) ||
      !body.people.every(valid) || new Set(body.people.map(({ id }) => id)).size !== body.people.length || !Number.isSafeInteger(body.unnamed) || body.unnamed < 0)
    throw new Error("colleagues_invalid");
  return { kind: "ready", people: body.people, unnamed: body.unnamed };
}

/** Newest action of each reader first, then the people without one, by name. No guesses from a matching name. */
export function readersOf({ people, unnamed }, { work, texts, questions, timeZone, today }) {
  const by = new Map(people.map(({ id, name }) => [id, { id, name, at: -Infinity, did: "" }]));
  function did(person, iso, words) {
    const reader = by.get(person?.id), at = Date.parse(iso);
    if (reader && at > reader.at) Object.assign(reader, { at, did: words });
  }
  for (const { id, answer } of work) {
    for (const item of answer?.work ?? []) {
      if (item.last) did(item.last.person, item.last.at, T.last(item, id));
      if (item.since) did(item.person, item.since, T.piece(item, id));
    }
  }
  for (const one of questions) {
    did(one.asked_by, one.asked_at, T.asked);
    did(one.last?.by, one.last?.at, T.said);
    did(one.answered?.by, one.answered?.at, T.answered);
  }
  for (const text of texts) {
    if (text.confirmed) did(text.confirmed.by, text.confirmed.at, T.confirmed(text.title));
    did(text.written_by, text.written_at, T.wrote(text.title));
  }
  const all = [...by.values()].sort((a, b) => b.at - a.at || a.name.localeCompare(b.name, "es"));
  const short = callsOf(all.map(({ name }) => name));
  const rows = all.map(({ id, name, at, did }) => ({ id, name, short: short(name), did: did && T.when(did, onDay(dayOf(at, timeZone), today)) }));
  const count = all.length + unnamed, names = rows.slice(0, count > 3 ? 2 : 3).map((one) => one.short);
  if (names.length < count) names.push(T.others(count - names.length));
  const line = !rows.length ? T.count(unnamed) : count === 1 ? rows[0].name : T.join(names);
  return { rows, count, line, unnamed };
}
