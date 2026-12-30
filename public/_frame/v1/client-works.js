// OikSys frame v1 · the latest work of each client, to tell one from another by what is done for them. It is asked for only when the
// client is in sight, a few at a time, so that a page with forty of them asks for the ones that somebody looks at. No DOM here
// (tests/client-works.test.mjs): clients-view.js draws it.
import { worksOf } from "./application-work.js";

const AT_ONCE = 3, FRESH = 5 * 60_000;

/**
 * @param {{ read: (url: string) => Promise<any>, blocks: { id: string, endpoint?: string, href?: string }[], tell: () => void }} o  `blocks`: what each application says of a client
 */
export function createWorks({ read, blocks, tell, now = Date.now }) {
  const works = new Map(), queue = [], pictures = new Map();
  let going = 0, round = 0, asked = now();
  // Whoever has given pictures is asked first: with its answer there is no need of the others.
  const order = () => blocks.filter(({ id, endpoint }) => id.startsWith("app:") && endpoint).sort((a, b) => (pictures.get(b.id) ?? 0) - (pictures.get(a.id) ?? 0));
  async function latestOf(client) {
    let whole = true, other = null;
    for (const { id, endpoint, href } of order()) {
      const found = await read(`${endpoint}?client=${encodeURIComponent(client)}`).then((body) => (body?.client_id === client ? worksOf(body, { endpoint, href }).work : Promise.reject(new Error("other_client"))))
        .catch((error) => { if (![403, 404].includes(error?.status)) whole = false; return []; });
      const seen = found.find(({ picture }) => picture);
      if (seen) { pictures.set(id, (pictures.get(id) ?? 0) + 1); return seen; }
      other ??= found.find(({ hour }) => !hour) ?? null;
    }
    return other ?? (whole ? "none" : null);
  }
  function next() {
    while (going < AT_ONCE && queue.length) {
      const client = queue.shift(), own = round;
      going++;
      latestOf(client).then((found) => { if (own === round) works.set(client, found); }).finally(() => { going--; tell(); next(); });
    }
  }
  return {
    /** Its latest piece, "none" when every application has said that there is none, or null while nobody knows. */
    of: (client) => works.get(client) ?? null,
    ask(client) { if (works.has(client)) return; works.set(client, null); queue.push(client); next(); },
    /** Somebody has come back: what was read a while ago is asked for again, and stays until there is something newer. */
    again() { if (now() - asked < FRESH) return; asked = now(); round++; queue.splice(0, queue.length, ...works.keys()); next(); },
  };
}
