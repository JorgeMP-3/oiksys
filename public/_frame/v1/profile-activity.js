// The same questions, changes and proposed texts as Inicio. Their existing pages make the decision.
// A stopped change is the one exception: the person can still discard it here.
import { requestRows } from "./requests.js";
import { changeRows, PROPOSALS } from "./proposals-model.js";
import { readProposed } from "./proposed-home.js";
import { addressOf, isAbsent } from "./home-model.js";
import pages from "./pages.js";

const recent = (a, b) => Date.parse(b.at) - Date.parse(a.at);

async function questions(read, me) {
  const body = await read("/api/bff/v1/requests");
  const rows = requestRows(body, { me, read: () => false });
  // An answer by hand or somebody else's agent is not a proposal from mine.
  const mine = new Set([...body.to_answer, ...body.to_reply ?? []].filter(one =>
    one.prepared_message || one.drafted_program && one.drafted_by?.id === me).map(one => one.id));
  return { rows: rows.filter(one => one.prepared || one.waits && mine.has(one.id)), more: Boolean(rows.more?.length) };
}

export async function waitingForMe(read, { sources = [], person, time_zone: zone }) {
  const parts = {
    requests: () => questions(read, person?.id),
    proposed: async () => ({ rows: await readProposed(read, { page: pages.clients }) }),
    changes: async () => ({ rows: changeRows(await read(PROPOSALS), zone).filter(row => row.list.state === "prepared") }),
  };
  const answers = await Promise.all(Object.entries(parts).filter(([id]) => sources.includes(id))
    .map(([, run]) => run().catch(error => ({ rows: [], failed: !isAbsent(error) }))));
  const rows = answers.flatMap(answer => answer.rows).sort(recent).map(row => ({ ...row,
    href: row.href ?? pages.home + addressOf("", { view: "mine", open: row.key }) }));
  return { rows, failed: answers.some(answer => answer.failed), more: answers.some(answer => answer.more) };
}

/** A decision comes first. Fill the three places with the latest activity, without repeating a proposal. */
export function highlights({ rows }, { lines = [], asked, changes }) {
  const known = lines.map(one => ({ ...one, source: "known" }));
  const decided = (changes?.lines ?? []).filter(one => one.state !== "waiting").map(one => ({ ...one, at: one.prepared ?? one.at }));
  const others = [...known, ...asked?.lines ?? [], ...decided].sort(recent);
  return [...rows, ...others].slice(0, 3);
}
