// The door of Microsoft 365 for the mail, Microsoft Graph (docs/contracts/oiksys-mail-v1.md, «Microsoft»): one request and what its answer means. What is asked is in microsoft.mjs.
import { textOf } from "../mcp-out/client.mjs";
import { Failure, NOT_TAKEN } from "./failure.mjs";

/** How much of an answer is taken, how many requests at a time Microsoft lets each program have in one mailbox, and how many wait here for their turn. */
const MOST = 2 * 1024 * 1024, AT_ONCE = 4, WAITING = 64;
const no = (code, more) => { throw new Failure(code, more); };

/**
 * Gives how to ask for one thing.
 * @param {{ address: string, fetchImpl?: Function }} o `address`, the one of the door, without a bar at the end
 */
export function doorOf({ address, fetchImpl = fetch }) {
  const { origin, pathname } = new URL(address), lines = new Map();
  /** More at a time in one mailbox than what Microsoft takes would only be refused. */
  async function inLine(account, work) {
    const line = lines.get(account) ?? { busy: 0, waiting: [] };
    lines.set(account, line);
    if (line.busy < AT_ONCE) line.busy++; else if (line.waiting.length >= WAITING) no("try_later", { undone: true }); else await new Promise((go) => line.waiting.push(go));
    try { return await work(); } finally { if (line.waiting.length) line.waiting.shift()(); else if (--line.busy === 0) lines.delete(account); }
  }
  /**
   * `route`, what comes after the address, or the whole address of a next page as Microsoft gave it, which is only followed inside the door. `mime`, a letter that is submitted: without it, it only reads.
   * `may`, whether the key may still leave: it goes in each request. `before`, what has to be asked first, once there is a place: behind it there is no more waiting.
   * `undone` in the failure: Microsoft says that it did nothing with it. `refused`: that it does not take this access.
   */
  return (route, { account, access, signal, may = () => true, before = async () => {}, mime = null }) => inLine(account, async () => {
    const to = URL.parse(route.startsWith("/") ? address + route : route);
    if (to?.origin !== origin || !to.pathname.startsWith(pathname + "/")) no("unreachable", { undone: true });
    await before();
    // There is no wait between this and the key that leaves.
    if (!may() || signal?.aborted) no("unreachable", { undone: true });
    let response;
    try {
      response = await fetchImpl(to.href, { method: mime ? "POST" : "GET", redirect: "manual", signal, ...(mime ? { body: mime.toString("base64") } : {}),
        // An identifier is still good when the letter goes to another folder.
        headers: { authorization: "Bearer " + access, accept: "application/json", prefer: 'IdType="ImmutableId"', ...(mime ? { "content-type": "text/plain" } : {}) } });
      const { status } = response, undone = NOT_TAKEN.includes(status);
      if (status === 429) no("try_later", { undone });
      if (status === 401 || status === 403) no("not_allowed", { undone, refused: status === 401 });
      if (status === 404) no("gone", { undone });
      if (mime) return status === 202 ? null : no("unreachable", { undone });
      // A redirection is another address, and nobody accepted it.
      if (status !== 200) no("unreachable");
      const said = JSON.parse(await textOf(response, MOST));
      return said && typeof said === "object" ? said : no("unreachable");
    } catch (error) {
      throw error instanceof Failure ? error : new Failure("unreachable", { large: error?.large === true });
    } finally { if (response && !response.bodyUsed) await response.body?.cancel().catch(() => {}); }
  });
}
