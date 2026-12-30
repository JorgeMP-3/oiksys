// OikSys frame v1 · the photo of the people that a page names, asked for once and all together (docs/contracts/oiksys-bff-people-v1.md).
// Their names come from whoever names them: here only what is missing to draw a face is read. Without it, their initials.
import { photoOf } from "./application-work.js";

const PERSON = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, MOST = 60, LATE = 5_000;
/** @param {{ read: (url: string, o?: object) => Promise<any> }} o */
export function createPeople({ read }) {
  const known = new Map(), wanted = new Set(), listeners = new Set();
  let going = false;
  async function ask() {
    while (wanted.size) {
      const ids = [...wanted].sort().slice(0, MOST);
      for (const id of ids) { wanted.delete(id); known.set(id, null); }
      const body = await read("/api/bff/v1/people?ids=" + ids.join(), { timeout: LATE }).catch(() => null);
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
