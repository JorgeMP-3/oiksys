// OikSys frame v1 · the photo of the people that a page names, asked for once and all together (docs/contracts/oiksys-bff-people-v1.md).
// Their names come from whoever names them: here only what is missing to draw a face is read. Without it, their initials.
import { photoOf } from "./application-work.js";

const PERSON = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, MOST = 60, LATE = 5_000;
const PEOPLE = "/api/bff/v1/people?ids=";

/** While Inicio or Clientes opens, the list, the application rows and their photos ask about the same people and clients.
 * Share only that first round. A return, an action or a retry can have different permissions. */
export function openingDirectory(read, events = globalThis) {
  const people = new Map(), opening = new AbortController();
  let clients;
  const end = () => { opening.abort(); people.clear(); clients = null; };
  for (const event of ["click", "keydown", "popstate", "pagehide", "visibilitychange", "online"]) events.addEventListener(event, end, { capture: true, signal: opening.signal });
  const failed = (error) => { end(); throw error; };
  async function shared(url, options) {
    if (opening.signal.aborted) return read(url, options);
    if (url === "/api/bff/v1/my-clients") return clients ??= read(url, options).catch(failed);
    if (!url.startsWith(PEOPLE)) return read(url, options);
    const ids = url.slice(PEOPLE.length).split(",");
    if (ids.length > MOST || !ids.every((id) => PERSON.test(id))) return read(url, options);
    const missing = ids.filter((id) => !people.has(id));
    if (missing.length) {
      // Photos can normally wait longer. Keep the shorter deadline of an application row.
      const batch = read(PEOPLE + missing.join(), { timeout: 2_000 }).then((body) => new Map(body.people.map((one) => [one.id, one]))).catch(failed);
      for (const id of missing) people.set(id, batch);
    }
    const rows = await Promise.all(ids.map(async (id) => (await people.get(id)).get(id)));
    return { schema_version: "oiksys.bff-people.v1", people: rows.filter(Boolean) };
  }
  return { read: shared, end };
}

/** @param {{ read: (url: string, o?: object) => Promise<any> }} o */
export function createPeople({ read }) {
  const known = new Map(), wanted = new Set(), listeners = new Set();
  let going = false;
  async function ask() {
    while (wanted.size) {
      const ids = [...wanted].sort().slice(0, MOST);
      for (const id of ids) { wanted.delete(id); known.set(id, null); }
      const body = await read(PEOPLE + ids.join(), { timeout: LATE }).catch(() => null);
      let some = false;
      for (const one of Array.isArray(body?.people) ? body.people : []) { const photo = photoOf(one?.photo, one?.id); if (photo && known.has(one.id)) { known.set(one.id, photo); some = true; } }
      if (some) for (const tell of listeners) tell();
    }
    going = false;
  }
  return {
    /** A person as face() draws them. The first time that somebody is named their photo is asked for, and the page is drawn again with it. */
    of(person) {
      const { id, display_name: said, name = said ?? "" } = person ?? {};
      if (PERSON.test(id ?? "") && !known.has(id) && !wanted.has(id)) { wanted.add(id); if (!going) { going = true; queueMicrotask(ask); } }
      return { id, name, photo: known.get(id) ?? null };
    },
    /** What was known of their photos is of before. */
    fresh() { known.clear(); },
    subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); },
  };
}
