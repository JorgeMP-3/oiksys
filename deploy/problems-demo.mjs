// The problems people tell, as the examples answer them: all of docs/contracts/oiksys-problems-v1.md, in memory and until it
// stops. `trial` says so to the page. A server that keeps them for real passes the same cases (test-support/problems-cases.mjs).
import { createHash, randomUUID } from "node:crypto";
import { API, KINDS, LIMITS, oneLine, SCHEMA, textProblem, titleProblem, UUID, written } from "../public/_frame/v1/problems-model.js";
import { onWorkday } from "./calendar.mjs";
import { demoOrigin } from "./demo.mjs";
import { cleanPng } from "./example/company-data.mjs";

const HOUR = 3_600_000, no = (status, code, more) => { throw Object.assign(new Error(code), { status, code, more }); };
const only = (body, fields) => (body && typeof body === "object" && !Array.isArray(body) && Object.keys(body).every((key) => fields.includes(key)) ? body : no(422, "invalid_request"));
const wrong = () => no(422, "invalid_request"), SOONER = "Lo estoy mirando yo.";

/**
 * @param {object} o
 * @param {(id: string) => { name: string | null, active: boolean } | null} o.person  as they are now
 * @param {{ who: string, title: string, text?: string, hours: number, kind?: string, page?: string, device?: string, answers?: { who: string, hours: number, text: string, did?: string }[] }[]} [o.first]  what was told before
 * @param {() => number} [o.now]  @param {(one: object, me: { id: string }) => string | null} [o.rival]  who writes before this person, when the example is told to
 */
export function problemsDesk({ person, first = [], now = Date.now, rival = () => null }) {
  let problems, receipts, sends;
  const deleted = [];
  const ago = (hours) => onWorkday(now() - hours * HOUR);
  function restart() {
    [problems, receipts, sends] = [new Map(), new Map(), []];
    for (const { who, title, text = "", hours, kind = "problem", page = null, device = null, answers = [] } of first) {
      const one = { id: randomUUID(), kind, title, author: who, page, device, state: "open", solved: null, revision: 0, seen: 0, messages: [] };
      add(one, { who, text, at: ago(hours) });
      for (const answer of answers) add(one, { ...answer, at: ago(answer.hours) });
      one.seen = one.messages.length;
      problems.set(one.id, one);
    }
  }
  function add(one, { who, text, picture = null, did = null, at = now() }) {
    one.messages.push({ id: randomUUID(), who, name: person(who)?.name ?? null, text, picture, did, at });
    if (did) Object.assign(one, { state: did, solved: did === "solved" ? at : null });
    if (who === one.author) one.seen = one.messages.length;
    one.updated = at;
    one.revision++;
    return one;
  }
  restart();

  // ── What each person is told ──
  const shown = (name) => (typeof name === "string" && name.trim() && !name.includes("@") ? name : null);
  const by = (id, name) => ({ id, name: shown(person(id)?.name) ?? shown(name) });
  const active = (id) => person(id)?.active === true;
  const may = (one, me) => one && (me.admin || one.author === me.id);
  const alone = (one) => one.messages.every(({ who }) => who === one.author);
  function waits(one) {
    if (one.state === "solved") return null;
    return one.messages.at(-1).who === one.author ? "admin" : active(one.author) ? "author" : null;
  }
  const news = (one, me) => (one.author === me.id ? one.messages.slice(one.seen).filter(({ who }) => who !== me.id) : []);
  const pictureOf = (one, { id, picture }) => (!picture ? null : picture.bytes ? { src: `${API}/${one.id}/pictures/${id}.png`, width: picture.width, height: picture.height } : { removed: true });
  const iso = (at) => new Date(at).toISOString();
  function row(one, me) {
    const last = one.messages.at(-1);
    return { id: one.id, kind: one.kind, title: one.title, state: one.state, waits_for: waits(one), unread: news(one, me).length, revision: one.revision,
      author: { ...by(one.author, one.messages[0].name), active: active(one.author) }, created_at: iso(one.messages[0].at), updated_at: iso(one.updated),
      last: { by: by(last.who, last.name), text: last.text, did: last.did },
      can: ["reply", one.state === "open" ? "solve" : "reopen", ...(me.admin || alone(one) ? ["delete"] : [])] };
  }
  const whole = (one, me) => ({ ...row(one, me), page: one.page, device: one.device,
    messages: one.messages.map((said) => ({ id: said.id, at: iso(said.at), by: by(said.who, said.name), text: said.text, did: said.did, picture: pictureOf(one, said) })) });
  const answer = (status, body) => [status, { schema_version: SCHEMA, ...body }];

  // ── What is sent ──
  /** The same send, again: what it made the first time. With something else inside, the first one is what counts. */
  function twice(me, request, content) {
    if (!UUID.test(request ?? "")) wrong();
    const key = `${me.id} ${request}`, print = createHash("sha256").update(JSON.stringify(content)).digest("hex"), before = receipts.get(key);
    if (!before) return { keep: (one) => receipts.set(key, { print, id: one.id }) };
    const one = problems.get(before.id);
    if (!may(one, me)) no(404, "not_found");
    if (before.print !== print) no(409, "already_sent", { item: whole(one, me) });
    return { answer: answer(200, { item: whole(one, me) }) };
  }
  function room(me) {
    sends = sends.filter(({ at }) => at > now() - HOUR);
    const own = sends.filter(({ who }) => who === me.id);
    if (own.length >= LIMITS.hourly) no(429, "too_many", { retry: Math.max(1, Math.ceil((own[0].at + HOUR - now()) / 1000)) });
  }
  const line = (value, most) => (value === null ? null : typeof value === "string" && value === oneLine(value) && value && value.length <= most && !titleProblem(value) ? value : wrong());
  const boxed = (value) => (typeof value !== "string" || textProblem(written(value)) ? wrong() : written(value));
  function drawn(sent) {
    if (sent === null) return null;
    if (typeof only(sent, ["png"]).png !== "string") no(422, "picture_invalid");
    const { png: bytes, width, height } = cleanPng(Buffer.from(sent.png, "base64"), LIMITS.picture, "picture_invalid");
    return { bytes, width, height };
  }
  function tell(body, me) {
    const { request_id, kind, title, text = "", page = null, device = null, picture = null } = only(body, ["request_id", "kind", "title", "text", "page", "device", "picture"]);
    const again = twice(me, request_id, [kind, title, text, page, device, picture]);
    if (again.answer) return again.answer;
    if (!KINDS.includes(kind) || typeof title !== "string" || titleProblem(oneLine(title))) wrong();
    const own = { kind, title: oneLine(title), page: line(page, LIMITS.page), device: line(device, LIMITS.device) }, said = { who: me.id, text: boxed(text), picture: drawn(picture) };
    room(me);
    const one = add({ id: randomUUID(), author: me.id, ...own, state: "open", solved: null, revision: 0, seen: 0, messages: [] }, said);
    problems.set(one.id, one);
    again.keep(one);
    sends.push({ who: me.id, at: now() });
    return answer(201, { item: whole(one, me) });
  }
  const read = (one, revision, me) => (one.revision === revision ? one : Number.isSafeInteger(revision) ? no(409, "changed", { by: by(one.messages.at(-1).who, one.messages.at(-1).name).name ?? undefined, item: whole(one, me) }) : wrong());
  function reply(one, body, me) {
    const { request_id, revision, text = "", picture = null, state = null } = only(body, ["request_id", "revision", "text", "picture", "state"]);
    // The version is not what is said: trying again after reading it again is the same send.
    const again = twice(me, request_id, [one.id, text, picture, state]);
    if (again.answer) return again.answer;
    if (![null, "open", "solved"].includes(state)) wrong();
    const own = { who: me.id, text: boxed(text), picture: drawn(picture), did: state };
    read(one, revision, me);
    if (state === one.state || (!own.text && !own.picture && !state)) wrong();
    room(me);
    add(one, own);
    again.keep(one);
    sends.push({ who: me.id, at: now() });
    return answer(201, { item: whole(one, me) });
  }
  function see(one, body, me) {
    const { last } = only(body, ["last"]);
    if (one.author !== me.id) no(403, "forbidden");
    const at = one.messages.findIndex(({ id }) => id === last);
    if (at < 0) wrong();
    one.seen = Math.max(one.seen, at + 1);
    return answer(200, { id: one.id });
  }
  function remove(one, body, me) {
    const { revision } = only(body, ["revision"]);
    if (!me.admin && !alone(one)) no(403, "forbidden");
    read(one, revision, me);
    problems.delete(one.id);
    deleted.unshift({ at: now(), by: me.id, of: one.author });
    return answer(200, { id: one.id });
  }
  function home(me) {
    const rows = [...problems.values()].flatMap((one) => {
      const unseen = news(one, me).at(-1), said = unseen ?? (me.admin && one.author !== me.id && waits(one) === "admin" ? one.messages.at(-1) : null);
      if (!said) return [];
      const what = !unseen ? "told" : said.did === "solved" ? "solved" : said.did === "open" ? "reopened" : "answered";
      return [{ id: one.id, kind: one.kind, title: one.title, what, from: by(said.who, said.name), text: said.text, at: iso(said.at), last: said.id }];
    }).sort((a, b) => b.at.localeCompare(a.at));
    return answer(200, { trial: true, items: rows.slice(0, LIMITS.home), more: Math.max(0, rows.length - LIMITS.home) });
  }
  function list(me, from) {
    const own = [...problems.values()].filter((one) => may(one, me)).sort((a, b) => (a.state === "solved") - (b.state === "solved") || b.updated - a.updated || a.id.localeCompare(b.id));
    const at = from === null ? 0 : /^p[1-9]\d{0,6}$/.test(from) ? Number(from.slice(1)) : wrong(), until = at + LIMITS.list;
    return answer(200, { trial: true, items: own.slice(at, until).map((one) => row(one, me)), next: until < own.length ? `p${until}` : null, counts: { open: own.filter(({ state }) => state === "open").length, solved: own.filter(({ state }) => state === "solved").length } });
  }
  /** What weighs and may show somebody's data does not stay for ever. */
  function tidy() {
    for (const one of problems.values()) if (one.solved && now() - one.solved > LIMITS.pictureDays * 24 * HOUR) for (const { picture } of one.messages) if (picture) delete picture.bytes;
  }

  /**
   * @param {{ method: string, path: string, query: URLSearchParams, body: any }} o  path: after /api/problems/v1
   * @param {{ id: string, admin: boolean }} me  somebody of the team
   * @returns {[number, object | Buffer]}
   */
  function ask({ method, path, query, body }, me) {
    const get = method === "GET", [, id, what, file] = /^(?:\/([^/]+)(?:\/([^/]+)(?:\/([^/]+))?)?)?$/.exec(path) ?? no(404, "not_found");
    tidy();
    if ([...query.keys()].some((key) => key !== "cursor" || id || !get) || query.getAll("cursor").length > 1) wrong();
    if (!id) return get ? list(me, query.get("cursor")) : method === "POST" ? tell(body, me) : no(405, "method_not_allowed");
    if (id === "home" && !what) return get ? home(me) : no(405, "method_not_allowed");
    // Whoever may not read it is not told that it exists, and a late retry of its deletion neither.
    const one = problems.get(id);
    if (!may(one, me)) no(404, "not_found");
    if (what === "pictures" && file) {
      const picture = one.messages.find((said) => said.id + ".png" === file)?.picture;
      return !get ? no(405, "method_not_allowed") : picture?.bytes ? [200, picture.bytes] : no(404, "not_found");
    }
    if (file || (what && !["messages", "seen", "delete"].includes(what))) no(404, "not_found");
    if (get === Boolean(what) || (!get && method !== "POST")) no(405, "method_not_allowed");
    return !what ? answer(200, { item: whole(one, me) }) : { messages: reply, seen: see, delete: remove }[what](one, body, me);
  }
  /** Somebody answers it an instant before this person. */
  function overtake(id, me) {
    const one = problems.get(id), who = may(one, me) ? rival({ author: one.author }, me) : null;
    if (who && one.messages.at(-1).who !== who) add(one, { who, text: SOONER });
  }
  return { ask, restart, overtake, deleted: () => deleted };
}

/**
 * The same over HTTP, for whoever is signed in. `origin`: the one of this portal. `failure`: how the example is told to
 * fail when something is saved (?guardar= in deploy/demo.mjs).
 * @returns {Promise<boolean>}  whether it was for here
 */
export async function answerProblems(desk, req, res, { url, session, origin, failure = null }) {
  const path = url.pathname, write = !["GET", "HEAD"].includes(req.method);
  if (path !== API && !path.startsWith(API + "/")) return false;
  const send = (status, body, headers = {}) => { res.writeHead(status, { "content-type": "application/json", "cache-control": "private, no-store", ...headers }).end(JSON.stringify(body)); return true; };
  const refuse = (status, code, { retry, item, ...more } = {}) => send(status, { ...(item ? { schema_version: SCHEMA } : {}), error: { code, ...more }, ...(item ? { item } : {}) }, retry ? { "retry-after": String(retry) } : {});
  try {
    let size = 0, body = null;
    const chunks = [];
    for await (const chunk of req) if ((size += chunk.length) <= LIMITS.body) chunks.push(chunk);
    if (!session?.user) no(401, "authentication_required");
    if (session.user.is_guest !== false) no(403, "forbidden");
    if (write && (req.headers["x-csrf-token"] !== session.csrf_token || (req.headers.origin && req.headers.origin !== origin))) no(403, "forbidden");
    if (size > LIMITS.body) no(413, "too_large");
    if (write) try { body = JSON.parse(Buffer.concat(chunks)); } catch { wrong(); }
    const lost = write && failure === "perdido", seen = path.endsWith("/seen");
    if (write && !seen && failure === "403") no(403, "forbidden");
    if (write && !seen && failure === "503") no(503, "unavailable");
    const me = { id: session.user.id, admin: session.user.can_manage_roles === true }, answered = /^\/([^/]+)\/messages$/.exec(path.slice(API.length))?.[1];
    if (failure === "409" && answered) desk.overtake(answered, me);
    const [status, given] = desk.ask({ method: req.method === "HEAD" ? "GET" : req.method, path: path.slice(API.length), query: url.searchParams, body }, me);
    if (lost && !seen) { res.destroy(); return true; }
    if (!Buffer.isBuffer(given)) return send(status, given);
    res.writeHead(status, { "content-type": "image/png", "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox" }).end(given);
    return true;
  } catch (error) {
    if (!error.status) throw error;
    return refuse(error.status, error.code, error.more);
  }
}

/**
 * All of it in front of the portal of an example: who they are and what they are called, as the directory says it now.
 * @param {{ transport: object, base: string, db: { query: Function }, first?: object[], now?: () => number, rival?: string[] }} o  `rival`: who may answer first
 */
export function problemsRoute({ transport, base, db, first, now, rival = [] }) {
  let people = new Map();
  const desk = problemsDesk({ person: (id) => people.get(id) ?? null, first, now, rival: ({ author }, me) => [...rival, author].find((id) => id !== me.id) ?? null });
  const route = async (req, res, url) => {
    if (url.pathname !== API && !url.pathname.startsWith(API + "/")) return false;
    const response = await fetch(base + "/auth/session", { headers: { cookie: transport.upstreamCookie(req.headers.cookie) } });
    people = new Map((await db.query("SELECT i.user_id, i.name, u.status FROM identities i LEFT JOIN oiksys_users u ON u.id = i.user_id")).map(({ user_id, name, status }) => [user_id, { name, active: status !== "disabled" }]));
    return answerProblems(desk, req, res, { url, session: response.ok ? await response.json() : null, origin: demoOrigin(req), failure: transport.failure(req) });
  };
  return Object.assign(route, { restart: desk.restart });
}
