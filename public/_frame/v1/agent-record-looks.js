// OikSys frame v1 · the logo of each client and the photo of each person that the record of the agents names. They are read once, apart from it and only
// when there is something to draw (oiksys.bff-my-clients.v1, oiksys.bff-people.v1): without them there are initials, and the record is there all the same.
const PERSON = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, MOST = 60, LATE = 5_000;
const side = (n) => Number.isInteger(n) && n > 0, picture = (one, from) => (typeof one?.src === "string" && one.src.startsWith(from) && side(one.width) && side(one.height) ? one : null);

/** @param {{ read: (url: string, o?: object) => Promise<any>, redraw: () => void }} o */
export function createLooks({ read, redraw }) {
  const people = new Map(), wanted = new Set();
  let clients = null, going = false;
  async function readClients() {
    clients = new Map();
    const body = await read("/api/bff/v1/my-clients", { timeout: LATE }).catch(() => null);
    for (const { id, logo, colour } of Array.isArray(body?.clients) ? body.clients : []) clients.set(id, { logo: picture(logo, `/api/bff/v1/clients/${id}/logo/`), colour: typeof colour?.value === "string" && typeof colour.ink === "string" ? colour : null });
    if (clients.size) redraw();
  }
  async function readPeople() {
    while (wanted.size) {
      const ids = [...wanted].slice(0, MOST);
      for (const id of ids) { wanted.delete(id); people.set(id, null); }
      const body = await read("/api/bff/v1/people?ids=" + ids.join(), { timeout: LATE }).catch(() => null);
      for (const { id, photo } of Array.isArray(body?.people) ? body.people : []) people.set(id, picture(photo, `/api/bff/v1/people/${id}/photo/`));
      redraw();
    }
    going = false;
  }
  return {
    client(one) { if (!clients) readClients(); return { ...one, ...clients.get(one.id) }; },
    person(one) {
      if (PERSON.test(one?.id ?? "") && !people.has(one.id)) { wanted.add(one.id); if (!going) { going = true; queueMicrotask(readPeople); } }
      return { name: one?.name ?? "", photo: people.get(one?.id) ?? null };
    },
  };
}
