// OikSys frame v1 · how a page of the frame asks this site for something, and what happens when the session ends
// (docs/contracts/oiksys-frame-v1.md, «The end of the session»). Every script asks through `ask` (or `read` of dom.js,
// which does), so the rule is one for every page, block and button: after a 401 the portal says whether the session has
// ended, and then nothing personal stays on screen, no answer that was on its way is used and nothing else is asked.
// shell.js says how the page is cleared. Any other failure is of whoever asked.

const never = new Promise(() => {});

// closed: nobody's page yet (it is asking who the person is); then a 401 is an answer like any other. open: a person
// is working. over: their session ended while the page was open. It belongs to the document, because a module may load
// this file by another address than the frame's own scripts and has to find the same session.
const KEY = Symbol.for("oiksys.frame.session"), alone = { state: "closed" };
const sessionHere = () => (globalThis.document ? (document[KEY] ??= { state: "closed" }) : alone);

// The sign-in only brings back the path. The rest of the address (a client, a filter) waits in this tab, until pre.js puts
// it again and somebody is working there.
const PLACE = "ok:place";
export function keepPlace() {
  const { pathname, search = "", hash = "" } = location;
  try { if (search + hash) sessionStorage.setItem(PLACE, JSON.stringify({ path: pathname, rest: search + hash })); } catch { /* private mode: it comes back to the page alone */ }
}

// What is half written waits in this tab, by the person who writes it, and never outlives them.
const DRAFTS = "ok:draft:";
export const draftsOf = (id) => `${DRAFTS}${id}:`;
/** Leaves nothing half written in this tab, but what is of `id`, if it is given. */
export function forget(id = null) {
  try { for (const key of Object.keys(sessionStorage)) if (key.startsWith(DRAFTS) && (id === null || !key.startsWith(draftsOf(id)))) sessionStorage.removeItem(key); } catch { /* private mode */ }
}

/** The person of this page is known. `clear` leaves the page without anything of theirs when the session ends. */
export function openSession(clear) {
  Object.assign(sessionHere(), { state: "open", clear });
  try { sessionStorage.removeItem(PLACE); } catch { /* private mode */ }
}

function end(session) {
  if (session.state !== "open") return;
  session.state = "over";
  // Whoever keeps something personal that the frame does not clear (a module's content, a key in a field) lets it go.
  document.dispatchEvent?.(new Event("oiksys:session-ended"));
  session.clear();
}

/** The body as text, if it does not go over `most` bytes. What is longer is not read to the end. */
async function short(response, most) {
  const reader = response.body.getReader(), decoder = new TextDecoder();
  for (let text = "", size = 0; ;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    if ((size += value.length) > most) { reader.cancel().catch(() => {}); throw Object.assign(new Error("too_large"), { status: 502, code: "too_large" }); }
    text += decoder.decode(value, { stream: true });
  }
}

/**
 * `fetch` for this site with the person's session: the same arguments and the same answer, while the session lasts. `most`,
 * how many bytes it may have when whoever answers is an application of the installation, which could send any.
 */
export async function ask(url, options = {}) {
  const session = sessionHere(), over = () => session.state === "over";
  // What was asked before the end never arrives: neither the answer nor its failure, which would paint «Reintentar».
  const whileOpen = (promise) => promise.then((value) => (over() ? never : value), (error) => { if (over()) return never; throw error; });
  if (over()) return never;
  const response = await whileOpen(fetch(url, { credentials: "same-origin", cache: "no-store", ...options }));
  // A request that was taken back is nobody's any more, whatever it says.
  if (session.state === "open" && response?.status === 401 && !options.signal?.aborted) {
    // A module may say 401 of its own, and so may a list of the portal that Plane has refused. Only this address says that
    // the session has ended, with the check that serves the pages; it is asked once for all. If it cannot say, it has not.
    const ended = /^(?:https?:\/\/[^/]+)?\/auth\/session$/.test(url) || await (session.checking ??= fetch("/auth/session", { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(15_000) })
      .then((answer) => answer?.status === 401, () => false).finally(() => { session.checking = null; }));
    if (ended) end(session);
  }
  if (over()) return never;
  // The body arrives later than the status, and the session may end in between.
  for (const name of ["json", "text"]) if (typeof response?.[name] === "function") { const body = options.most ? () => short(response, options.most).then(name === "json" ? JSON.parse : String) : response[name].bind(response); response[name] = () => whileOpen(body()); }
  return response;
}
