// A private page may ask for these projections only. No inputs, client selection,
// URLs, descriptions, mail or changes come from its frame.
import { localDay } from "../public/_frame/v1/home-model.js";
import { programState } from "./agent-programs.mjs";
import { permitted } from "./app-reads.mjs";
import { resultOf } from "./app-read-schema.mjs";
import T from "./es.mjs";

const NEXT = "appointments.next@1", TASKS = "plane-tasks.mine@1", CONTACTS = "get_client_context";
const words = T.privatePages;
const apps = {
  [NEXT]: { owner: "appointments", project: ({ date, time }) => ({ date, time }) },
  [TASKS]: { owner: "plane-tasks", project: ({ title, state, due }) => ({ title, state, due }) },
};
export const PAGE_HOME = "my_home";
const ids = [CONTACTS, ...Object.keys(apps), PAGE_HOME];

// A quoted literal declares a read, even in a comment. A dynamically constructed
// name cannot enable one. The portal shows the whole declaration before a choice.
export function declaredReads(files) {
  const sources = Object.values(files);
  return ids.filter(id => sources.some(text => ['"', "'", "`"].some(q => text.includes(q + id + q))));
}

export function displayedReads(row) {
  return row.reads_revision === row.displayed ? ids.filter(id => row.page_reads.includes(id)) : [];
}

function answer(items, message = "", unavailable = []) {
  return { items, message, unavailable };
}

export function exampleRead(id, alias, clients, now, timeZone) {
  if (id === PAGE_HOME) {
    const today = localDay(new Date(now), timeZone);
    const { waits, visit } = words.examples;
    if (alias === "leo") return { today, items: [], day: [], message: "" };
    return { today, items: waits.map((one, i) => ({ ...one, client: clients[i].name, for_day: i === 1 ? null : today, withdrawn: false })),
      day: [{ time: "11:30", title: visit, client: clients[0].name, past: false }], message: "" };
  }
  const { names, tasks, states } = words.examples;
  const start = alias === "vera" ? 0 : 9;
  const day = n => new Date(now + (n + 1) * 86400000).toISOString().slice(0, 10);
  return answer(clients.flatMap(({ id: client_id }, i) => {
    const n = start + i;
    if (id === CONTACTS) return [{ client_id, name: names[n], phone: i === 1 ? null : "000 000 " + (100 + n) }];
    if (id === NEXT) return i % 4 === 2 ? [] : [{ client_id, date: day(i), time: i % 2 ? "12:30" : "09:15" }];
    if (id === TASKS) return i % 3 === 1 ? [] : [{ client_id, title: tasks[n % tasks.length], state: states[n % 2], due: i % 2 ? null : day(i) }];
    return [];
  }));
}

// Use the same current app, program switch, grant, client and project check as
// read_app. Include the complete scope in the document mark, never the app answer.
export async function pageScope(tx, reads, given, held, requested, clients, connection) {
  const mark = [], missing = [], calls = new Map(), visible = new Set(clients.map(one => one.id));
  let contacts;
  for (const id of requested) {
    if (id === CONTACTS) {
      // get_client_context and the names already share exactly this client scope.
      contacts = await tx.query(`SELECT client_id, name, nullif(phone, '') AS phone FROM oiksys_client_contacts
        WHERE client_id = ANY($1) ORDER BY client_id, created_at, id`, [[...visible]]);
      mark.push([id, contacts]);
      continue;
    }
    if (id === PAGE_HOME) {
      const op = reads.home?.op;
      if (!op || !held.has(op) || !permitted(held.who, op) || !(await programState(tx, op.dueno)).enabled) {
        missing.push(words.missing[id]);
        mark.push([id, null]);
        continue;
      }
      // Include the grants, programs and client scopes of Inicio's sources in
      // the document check so a change also invalidates a sheet about to print.
      const scope = await reads.home.scope(tx, given, connection);
      mark.push([id, scope.mark]);
      calls.set(id, { given });
      continue;
    }
    const op = reads.reads.get(id);
    const state = op?.dueno === apps[id].owner && op.tipo === "lectura" && op.por_cliente === true
      && held.has(op) && permitted(held.who, op) && await programState(tx, op.dueno);
    if (!state?.enabled) { missing.push(words.missing[id]); mark.push([id, null]); continue; }
    // Only this internally constructed call can ask for one next slot per client.
    // read_app requires a client, a period or a date pair.
    const call = { given, op, programVersion: state.version };
    if (id === NEXT) {
      call.op = { ...op, input: {} };
      call.asks = { by_client: true };
    }
    const scope = await reads.access(tx, call);
    mark.push([id, call.grant, state.version, scope]);
    calls.set(id, { call, scope });
  }
  return { mark, missing, contacts, calls, visible };
}

// No agent read history or Inicio receipts. The portal rechecks the document
// after this round trip, before any result can leave it.
export async function pageAnswer(reads, { contacts, calls, visible }, id) {
  if (id === CONTACTS) return answer(contacts);
  const known = calls.get(id);
  if (id === PAGE_HOME) {
    if (known) {
      try {
        const { today, items, day, incomplete } = await reads.home.forPage(known.given, visible);
        return { today, items, day, message: incomplete ? words.partial[id] : "" };
      } catch { /* No answer is not an empty day. */ }
    }
    return { today: "", items: [], day: [], message: known ? words.failed[id] : words.missing[id] };
  }
  if (!known) return answer([], words.missing[id], [...visible]);
  const { call, scope } = known, { op } = call;
  const allowed = new Set(scope.filter(one => !op.salida || one.project).map(one => one.id));
  const unavailable = [...visible].filter(client => !allowed.has(client));
  if (unavailable.length === visible.size) return answer([], visible.size ? words.partial[id] : "", unavailable);
  try {
    const schema = id === NEXT ? { ...op, output: { ...op.output, maxItems: scope.length } } : op;
    const result = await reads.ask(call, scope, op.url, null, response => resultOf(response, schema, scope));
    if (result.status === "no_key") return answer([], words.noKey, [...visible]);
    if (id === NEXT && new Set(result.items.map(item => item.client.id)).size !== result.items.length) throw Error();
    const items = result.items.filter(item => visible.has(item.client.id) && allowed.has(item.client.id))
      .map(item => ({ client_id: item.client.id, ...apps[id].project(item) }));
    const partial = result.status !== "complete";
    return answer(items, partial || unavailable.length ? words.partial[id] : "", partial ? [...visible] : unavailable);
  } catch {
    return answer([], words.failed[id], [...visible]);
  }
}
