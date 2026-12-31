// The way out of a program that has an MCP of its own (docs/contracts/oiksys-outside-mcp-v1.md). It is the only one with the keys of the people, and it is also
// the application: it answers what the portal asks for, and serves the page where a person connects their account. What it does is in the card of the
// program, and only the actions that whoever administers accepted go through. Nothing of a message, a key or an error of the outside goes to the output.
import { createCipheriv, createDecipheriv, createHash, createPublicKey, hkdfSync, randomBytes, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { bare } from "../mail-out/letter.mjs";
import { WEEKS } from "../mail-out/recent.mjs";
import { forAgent, fromChannel, withMembers } from "./recent.mjs";
import { repeated } from "../way-out/way-out.mjs";
import { conversation, textOf } from "./client.mjs";
import { Failure } from "./failure.mjs";
import { covered, layoutOf, proseReader } from "./prose.mjs";
import t from "./es.mjs";
import { cleaned, exactName, findArgs, pick, structured, structuredList, weekOf, when } from "./structured.mjs";
export { cleaned };

class Refused extends Error { constructor(status, code) { super(code); Object.assign(this, { status, code }); } }
const no = (status, code) => { throw new Refused(status, code); };

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, B64 = /^[A-Za-z0-9_-]{43}$/, KEY = /^[\x21-\x7e]{1,4096}$/;
const DAY = 86400_000, HOUR = 3600_000, MINUTE = 60_000, PER_MINUTE = 20, SIGNING_IN = 10 * MINUTE, BEGUN = 5;
const PROFILE_SCOPES = ["users:read", "users:read.email"];
/** How many times the program is asked for its places, page after page. */
const PAGES = 5;
const TIMES = { portal: 3000, sign: 8000, work: 9000 };
const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript", mjs: "text/javascript", css: "text/css" };
const FILES = ["page.html", "page.js", "page.css", "es.mjs"].map((name) => [name, TYPES[name.split(".").at(-1)], readFileSync(new URL(name, import.meta.url), "utf8")]);
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
/** What the place that gives the keys says when it has not looked at what was asked: asking again later is of use. Some say it inside a 200. */
const LATER = ["temporarily_unavailable", "server_error", "ratelimited", "rate_limited", "internal_error", "fatal_error", "service_unavailable", "request_timeout"];
/** The codes with which programs say no. They are of the program and of nobody, so the log may say them. */
const CODES = new Set(("access_denied account_inactive app_not_approved bad_client_secret bad_redirect_uri channel_not_found code_already_used code_expired ekm_access_denied feature_not_enabled free_team_not_allowed internal_error "
  + "invalid_arguments invalid_auth invalid_client invalid_client_id invalid_code invalid_grant invalid_refresh_token invalid_request invalid_scope invalid_token is_archived method_not_supported missing_scope msg_too_long no_permission no_text not_allowed "
  + "not_allowed_token_type not_authed not_in_channel org_login_required paid_only rate_limited ratelimited restricted_action team_access_not_granted token_expired token_revoked unauthorized_client user_is_restricted").split(" "));
const codesIn = (text) => [...new Set(String(text ?? "").match(/[a-z]+(?:_[a-z]+)*/g))].filter((one) => CODES.has(one));
/** The names that a program may give to its fields and that are of nobody. Another one is covered: a program could write there what somebody wrote. */
const FIELDS = ("access app at attachments authed bot channel channels code content count cursor data date email enterprise error errors expires files id in install is items link list message messages metadata name next note ok pagination permalink reader refresh response result "
  + "results scope status team text thread time token total ts type url user users value warning").split(" ");
const part = (text) => JSON.parse(Buffer.from(text, "base64url")), sha = (text) => createHash("sha256").update(text).digest("base64url"), day = (at) => (at ? new Date(at).toISOString() : null);

// ---- What the program wrote, for whoever reads it

/** Whether a text has one of these keys, looking at it as whoever reads it would copy it. A key has no accents or spaces, so one look finds it as it is too. */
const anyOf = (...keys) => (text) => { const copied = bare(text); return keys.some((key) => key && repeated(key)(copied)); };
/** The words of a name, without accents, capitals or the signs that a place has in its name. */
const plain = (text) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(" ");
/** The same name, with its accents and its signs. Only the `#` in front and the capitals do not count. */
const written = (text) => text.normalize("NFC").trim().replace(/^#/, "").toLowerCase();
const momentOf = (value) => { const at = /^\d{10}(?:\.\d{1,9})?$/.test(String(value)) ? Number(value) * 1000 : typeof value === "string" && /(?:Z|[+-]\d\d:?\d\d)$/.test(value) ? Date.parse(value) : NaN; return Number.isFinite(at) ? at : null; };
const filled = (say, values) => Object.fromEntries(Object.entries(say).map(([name, value]) => [name, typeof value === "string" && /^\{(?:where|id|text|weekStart|weekEnd|timeZone)\}$/.test(value) ? values[value.slice(1, -1)] : value]));

/**
 * @param {{ manifest: object, issuer: string, jwk: object, credential: string, outside: string, signIn: string[], keep: object, base?: string, times?: object, fetchImpl?: Function, tell?: (line: string) => void }} o
 *   `outside` and `signIn`, the accepted addresses; `credential`, the one of the application, to ask the portal
 * @returns the function that answers each request, with `round()`, which looks at every connection
 */
export function mcpOut({ manifest, issuer, jwk, credential, outside, signIn, keep, base = "http://proxy:8081/internal/", times = {}, fetchImpl = fetch, tell = () => {} }) {
  const application = manifest.nombre, path = manifest.ruta.slice(1, -1), card = manifest.servidor.mcp, names = Object.keys(card.actions);
  const operations = new Map(manifest.agent_operations.map((one) => [one.id + "@" + one.version, one]));
  const { now } = keep, publicKey = createPublicKey({ format: "jwk", key: jwk }), authorization = "Bearer " + credential, wait = { ...TIMES, ...times };
  const readers = new Map(manifest.agent_operations.flatMap(({ mcp }) => Object.values(mcp)).flatMap(({ prose }) => (prose ? [[prose, proseReader(prose)]] : [])));
  // What the keys are asked for: the whole address, or its name alone if that is what the program calls itself.
  const resource = card.sign_in.resource === "name" ? new URL(outside).origin : outside;
  const authorize = signIn[0] + card.sign_in.authorize, exchange = signIn.at(-1) + card.sign_in.token, back = `${issuer}/${path}/_key/return`;
  const files = new Map(FILES.map(([name, type, body]) => [name === "page.html" ? "" : name, { type, body: body.replaceAll("{{application}}", application).replaceAll("{{path}}", path) }]));
  const used = new Map(), spent = new Map(), last = new Map(), signing = new Map(), told = new Map(), hide = Buffer.from(hkdfSync("sha256", credential, Buffer.alloc(0), "oiksys.outside-mcp.v1 target", 32));
  /** Says in the log that something came in another way than the card says, once an hour. Whoever corrects the card reads it, with `how`, and no word that somebody wrote is in it. */
  function tellOnce(what, how = {}) {
    const key = JSON.stringify(what);
    for (const [one, at] of told) if (at <= now() - HOUR) told.delete(one);
    if (told.has(key) || told.size >= 50) return;
    told.set(key, now());
    tell(JSON.stringify({ ...what, ...how }));
  }
  const failed = (what, { seen }) => { if (seen && seen.status !== 401) tellOnce({ failed: what, status: seen.status, code: Number.isInteger(seen.code) ? seen.code : undefined, codes: codesIn(seen.text) }, { layout: typeof seen.text === "string" ? layoutOf(seen.text) : null }); };
  /** The names of the fields of an answer, also inside others, and nothing of what is in them. The ones that neither the card nor the list has are covered. */
  const words = new Set([...FIELDS, ...JSON.stringify([card.sign_in.answer, ...manifest.agent_operations.flatMap(({ mcp }) => Object.values(mcp).map(({ prose, ...one }) => one))]).match(/[A-Za-z]+/g)]), nameOf = (name) => covered(name.slice(0, 40), (word) => words.has(word));
  const fieldsOf = (said, before = "", deep = 3) => (said && typeof said === "object" && !Array.isArray(said) && deep ? Object.entries(said).flatMap(([name, value]) => [before + nameOf(name), ...fieldsOf(value, before + nameOf(name) + ".", deep - 1)]) : []).slice(0, 40);
  const telling = (what, work) => work.catch((error) => { if (error instanceof Failure) failed(what, error); throw error; });
  /** What is done with one thing goes one after another. */
  function inTurn(what, work) {
    const mine = (last.get(what) ?? Promise.resolve()).then(work, work), done = mine.catch(() => {});
    last.set(what, done);
    done.then(() => { if (last.get(what) === done) last.delete(what); });
    return mine;
  }
  /** Whoever asked stops waiting when `signal` ends. The work goes on. */
  const orLeave = (signal, work) => new Promise((good, bad) => {
    const leave = () => bad(new Failure("unreachable"));
    if (signal.aborted) leave();
    signal.addEventListener("abort", leave, { once: true });
    work.then(good, bad).finally(() => signal.removeEventListener("abort", leave));
  });

  // ---- Who asks

  function passOf(req, audience) {
    const token = req.headers["x-oiksys-identity"], [header, claims, signature, ...rest] = String(token ?? "").split(".");
    let pass;
    try {
      const { alg, kid, typ } = part(header), at = Math.floor(now() / 1000), one = part(claims);
      if (!rest.length && alg === "RS256" && kid === jwk.kid && typ === "oiksys.identity.v1+jwt" && verify("RSA-SHA256", Buffer.from(header + "." + claims), publicKey, Buffer.from(signature, "base64url"))
        && one.iss === issuer && one.aud === audience && UUID.test(one.sub) && [one.iat, one.exp].every(Number.isSafeInteger) && one.iat === one.nbf && one.nbf <= at && one.exp > one.iat && one.exp - one.iat <= 15) pass = one;
    } catch { /* not a pass */ }
    if (!pass) no(401, "authentication_required");
    if (pass.member_type !== "team") no(403, "forbidden");
    if (pass.exp * 1000 <= now()) no(401, "expired");
    return { ...pass, token };
  }
  async function portal(route, headers) {
    const response = await fetch(base + route, { headers, signal: AbortSignal.timeout(wait.portal) }).catch(() => no(503, "unavailable"));
    if (!response.ok) {
      await response.body?.cancel();
      no(...(headers["X-Oiksys-Identity"] && [401, 403, 404, 409].includes(response.status) ? [403, "forbidden"] : [503, "unavailable"]));
    }
    return response.json().catch(() => no(503, "unavailable"));
  }
  /** What the portal knows of a person now. An answer that is not whole is none. */
  async function person(id) {
    const said = await portal("permisos/v1/personas/" + id, { authorization });
    if (said?.user_id !== id || !["team", "client", null].includes(said.member_type) || !said.permisos || !(said.agents_generation === null || UUID.test(said.agents_generation))) no(503, "unavailable");
    return { generation: said.agents_generation, may: said.member_type === "team" && said.permisos[application]?.leer === "*" };
  }
  /** Who asks and what, from the portal and while the call goes on: the agent cannot say another thing. */
  async function live(pass, query = "") {
    const me = await portal("identity/v1/me" + query, { "X-Oiksys-Identity": pass.token });
    if (me?.user?.id !== pass.sub || me.user.member_type !== "team" || me.authorization_version !== pass.authorization_version || !UUID.test(me.agents_generation) || pass.exp * 1000 <= now()) no(403, "forbidden");
    return me;
  }
  /** One pass is good for one call. */
  function once(pass) {
    for (const [one, until] of used) if (until <= now()) used.delete(one);
    if (!UUID.test(pass.jti) || used.has(pass.jti)) no(403, "forbidden");
    used.set(pass.jti, pass.exp * 1000);
  }
  function charge(id) {
    const at = now(), recent = (spent.get(id) ?? []).filter((one) => at - one < MINUTE);
    for (const [one, those] of spent) if (at - those.at(-1) >= MINUTE) spent.delete(one);
    if (recent.length >= PER_MINUTE) throw new Failure("try_later");
    spent.set(id, [...recent, at]);
  }

  // ---- How a connection ends

  function end(one, reason, by = null) {
    // The program goes on letting OikSys in until its owner takes that away there.
    if (one.state === "connected") keep.leave(one, reason);
    keep.remove(one);
    keep.note(by, "disconnected", reason);
  }
  /** The account of a person, once it is known that nothing has ended since they connected it. */
  function alive(id, generation) {
    const one = keep.own(id);
    if (one && one.generation !== generation) { end(one, "access_ended"); return null; }
    return one;
  }
  // A copy of the installation has no key, and then not the secret either: OikSys has to be registered again.
  const registered = () => { const one = keep.registration(); return one && keep.secretOf(one) !== null ? one : null; };
  const stateOf = (one) => (!registered() ? "not_ready" : !one ? "not_connected" : one.state === "refused" || one.until <= now() || !keep.keysOf(one) ? "reconnect" : "connected");
  /** Looks at everybody. If the portal does not answer whole, nothing is erased. */
  async function round() {
    for (const { person: who } of keep.connections()) await inTurn(who, async () => {
      const said = await person(who).catch(() => null), one = keep.own(who);
      if (!one || !said) return;
      if (one.generation !== said.generation) end(one, "access_ended");
      else if (!said.may) end(one, "no_permission");
      else if (one.until <= now()) end(one, "a_year");
    });
    keep.tidy();
    keep.rounded();
  }

  // ---- The keys

  /** Asks for keys where they are given. `refused`: the program said no, and asking again is of no use. */
  async function keysFrom(form, signal) {
    const known = registered(), secret = known && keep.secretOf(known);
    if (!secret) throw new Failure("not_ready");
    let said;
    try {
      const response = await fetchImpl(exchange, { method: "POST", redirect: "manual", signal, headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ ...form, client_id: known.client, client_secret: secret, resource }).toString() });
      if (response.status === 429 || response.status >= 500 || response.status >= 300 && response.status < 400 || response.status < 200) { tellOnce({ failed: "keys", status: response.status }); await response.body?.cancel(); throw Error(); }
      said = JSON.parse(await textOf(response));
      if (LATER.includes(said?.error)) throw Error();
      // Some say no inside a 200, and what comes beside it is not a key to use.
      const no = !response.ok || Boolean(said?.error) || said?.ok === false;
      if (no) { tellOnce({ failed: "keys", status: response.status, codes: codesIn(said?.error) }); return { refused: true }; }
    } catch { throw new Failure("unreachable"); }
    const { access, refresh, expires, account, name } = card.sign_in.answer, key = pick(said, access), again = refresh && pick(said, refresh), seconds = Number(expires && pick(said, expires));
    // An answer without the key, or without whose it is, may only have them in another place.
    const raw = account && pick(said, account);
    if (typeof key !== "string" || account && form.code && !card.sign_in.optional_account && !raw) tellOnce({ not_understood: "keys" }, { fields: fieldsOf(said) });
    if (typeof key !== "string" || !KEY.test(key)) return { refused: true };
    const fresh = typeof again === "string" && KEY.test(again) ? again : null, has = anyOf(key, fresh, secret), called = (path) => { const one = cleaned(path && pick(said, path), 200)?.text; return one && !has(one) ? one : null; };
    const profiles = typeof said.scope === "string" && PROFILE_SCOPES.every(scope => said.scope.split(/[ ,]+/).includes(scope));
    const id = called(account);
    // A supplied identifier must survive intact. A malformed one cannot opt out of the uniqueness check.
    if (raw != null && (!id || id !== String(raw))) return { refused: true };
    return { keys: { access: key, refresh: fresh, ends: seconds > 0 ? now() + seconds * 1000 : null }, profiles, account: id, name: called(name) };
  }
  /** The key of a person, renewed if it has ended or if the program has just refused `old`. One request at a time: the one before is good once.
   *  Nor is it stopped with the question that needed it: the program may have changed the key already, and the new one would be lost. */
  const accessOf = (one, signal, old = null) => orLeave(signal, inTurn(one.person, async () => {
    if (keep.own(one.person)?.id !== one.id || keep.own(one.person).state !== "connected") throw new Failure("reconnect");
    const keys = keep.keysOf(one);
    if (!keys) throw new Failure("reconnect");
    if (keys.access !== old && (!keys.ends || keys.ends - MINUTE > now())) return keys;
    const said = keys.refresh ? await keysFrom({ grant_type: "refresh_token", refresh_token: keys.refresh }, AbortSignal.timeout(wait.sign)) : { refused: true };
    // OikSys was registered again meanwhile, and nobody is connected.
    const current = keep.own(one.person);
    if (current?.id !== one.id) throw new Failure("reconnect");
    // A renewal may be the first time the program identifies the account.
    if (said.refused || said.account && (current.account ? current.account !== said.account : keep.holder(said.account))) {
      keep.refused(one); keep.note(null, "refused", one.id); throw new Failure("reconnect");
    }
    if (said.account && !current.account) keep.marked(one, said.account);
    const fresh = { ...said.keys, refresh: said.keys.refresh ?? keys.refresh, ...(keys.messages && said.profiles ? { messages: true } : {}) };
    // On the disk before it is used: the one before is no longer good.
    keep.renewed(one, fresh);
    return fresh;
  }));

  // ---- One operation in the program

  /** Enters with the account of a person, and gives `work` how to call an action. Every one of the operation has to be the one that was accepted, and it is looked at before each call: it may be turned off or change while the one before is done. */
  async function inside(one, actions, signal, work, privateRead = false) {
    if (stateOf(one) !== "connected") throw new Failure(stateOf(one));
    const secret = keep.secretOf(keep.registration());
    const enter = async (keys) => {
      const talk = conversation({ address: outside, access: keys.access, signal, fetchImpl, has: anyOf(keys.access, keys.refresh, secret) });
      await telling("initialize", talk.open());
      return talk;
    };
    let keys = await accessOf(one, signal), talk;
    // The program refuses a key at the door, before anything is asked: only there is it renewed and tried again, once.
    try { talk = await enter(keys); } catch (error) {
      if (error.code !== "reconnect") throw error;
      keys = await accessOf(one, signal, keys.access);
      talk = await enter(keys).catch((again) => { if (again.code === "reconnect") { keep.refused(one); keep.note(null, "refused", one.id); } throw again; });
    }
    const found = await telling("tools/list", talk.actions());
    look(found);
    const stillOpen = () => {
      const known = keep.actions();
      return actions.every(name => found.has(name) && known.get(name)?.state === "on" && known.get(name).accepted.print === found.get(name).print);
    };
    const answer = await work((name, say) => {
      if (!stillOpen()) throw new Failure("action_closed", { undone: true });
      return privateRead ? talk.call(name, say) : telling(name, talk.call(name, say));
    }, found);
    return [answer, stillOpen];
  }
  /** Keeps what the program says of its actions. What changed closes for everybody. */
  function look(found) {
    for (const name of keep.saw(found, names)) keep.note(null, "action_changed", name);
    tellOnce({ offers: [...found.keys()].filter((name) => /^[\w.-]{1,80}$/.test(name)).sort().slice(0, 60), missing: names.filter((name) => !found.has(name)) });
  }
  /** The rows of an answer, and whether the program says that it has more. They are in a list, or in a text that the card says how to read. */
  function rowsOf(said, { action, list, prose, more }, quiet = false) {
    const found = pick(said, list), sentence = more && pick(said, more), { rows, wrong, more: left, next = null } = prose ? readers.get(prose)(found) ?? {} : { rows: found, more: Boolean(sentence) };
    if (!Array.isArray(rows) || !rows.every((row) => row && typeof row === "object")) {
      if (quiet) throw new Failure("unreachable");
      // If the text is not where the card says, it may be in another field.
      const texts = typeof found === "string" ? [[list, found]] : Object.entries(said ?? {}).filter(([, value]) => typeof value === "string" && value.includes("\n")).slice(0, 3);
      tellOnce({ not_understood: action }, { ...wrong, fields: fieldsOf(said, "", 1), layout: Object.fromEntries(texts.map(([name, text]) => [nameOf(name), layoutOf(text, prose)])) });
      throw new Failure("unreachable");
    }
    // Beside a text, a sentence says whether this is all. If it is not one of the known ones, it may not be.
    if (!prose || !more || typeof sentence !== "string" || !sentence.trim() || prose.end.some((one) => sentence.trim().startsWith(one))) return { rows, more: left, next };
    if (!quiet) tellOnce({ more: action }, { layout: { [nameOf(more)]: layoutOf(sentence, prose) } });
    return { rows, more: true, next };
  }
  /** The places of this person, as the program calls them, among which `find` looks: page after page, until there are no more or until the one that is `sought`. `more`: some have not come. */
  async function placesOf(call, find, where, { sought = () => false, quiet = false, exact = false } = {}) {
    const all = new Map();
    for (let page = 0, from = null; page < PAGES; page++) {
      const said = await call(find.action, { ...filled(find.say, { where }), ...findArgs(find, where), ...(from === null ? {} : { [find.next]: from }) });
      const { rows, more, next } = exact ? structuredList(said, find) : rowsOf(said, find, quiet);
      for (const row of rows) {
        const key = pick(row, find.id), original = pick(row, find.name), called = cleaned(original, 200)?.text;
        if (exact) {
          if (typeof key !== "string" || !key.trim() || key.length > 200 || original != null && typeof original !== "string") throw new Failure("unreachable");
          // An unrelated untitled or unrepresentable result cannot be chosen. Never hide a lookalike of the requested name.
          if (!called) continue;
          if (called !== original) {
            if (exactName(called) === exactName(where)) throw new Failure("unreachable");
            continue;
          }
          if (exactName(called) !== exactName(where)) continue;
          const owned = find.owned && pick(row, find.owned), trashed = find.trashed && pick(row, find.trashed);
          if ([owned, trashed].some(value => value !== undefined && typeof value !== "boolean")) throw new Failure("unreachable");
          // A repeated result on a later page cannot erase a warning or bring a discarded file back.
          const index = JSON.stringify([key, called]), before = all.get(index);
          all.set(index, { id: key, name: called, shared: owned === false || before?.shared, trashed: trashed || before?.trashed });
          continue;
        }
        // A place may move from one page to the next one while they are asked for.
        if (["string", "number"].includes(typeof key) && String(key).length <= 200 && called) all.set(JSON.stringify([key, called]), { id: key, name: called });
      }
      if (!more || [...all.values()].some(sought)) return { more, all: [...all.values()] };
      if (next === null || next === from) break;
      from = next;
    }
    return { more: true, all: [...all.values()] };
  }
  /** The place that a person means: the one with that whole name, or the only one that has those words. If some have not come, one of them may be called almost the same: only the name as it is written says which one. */
  async function placeOf(call, find, where, exact = false) {
    const { all, more } = await placesOf(call, find, where, { exact });
    if (exact) {
      const matches = all.filter(one => !one.trashed);
      if (more || matches.length > 1) throw new Failure("several");
      if (!matches.length) throw new Failure("no_match");
      return matches[0];
    }
    const asked = plain(where), whole = all.filter((one) => (more ? written(one.name) === written(where) : plain(one.name) === asked));
    const fit = !asked ? [] : whole.length || more ? whole : all.filter((one) => ` ${plain(one.name)} `.includes(` ${asked} `));
    if (fit.length !== 1) throw new Failure(fit.length || asked && more ? "several" : "no_match");
    return fit[0];
  }
  const actionsOf = (op) => Object.values(op.mcp).map(({ action }) => action);
  const within = (closed, most) => AbortSignal.any([closed, AbortSignal.timeout(most)]);
  const failureOf = (error) => { if (error instanceof Refused) throw error; return error instanceof Failure ? error : new Failure("unreachable"); };
  /** Whether it is still the same connection at the end. */
  const same = (one) => { const current = keep.own(one.person); return current?.id === one.id && stateOf(current) === "connected"; };

  // ---- A client card and the same read with a separate agent grant

  const recent = operations.get("slack.recent@1");
  const enabled = one => Boolean(recent && one && keep.keysOf(one)?.messages === true);
  async function recentChannel(pass, me, one, closed) {
    const empty = status => ({ messages: [], status });
    if (stateOf(one) !== "connected") return empty(stateOf(one));
    if (!enabled(one)) return empty("not_connected");
    if (!me.contacts.length) return empty("complete");
    const { channel, members } = recent.mcp, { find, read } = operations.get(channel).mcp;
    try {
      charge(pass.sub);
      const [answer, stillOpen] = await inside(one, [find.action, read.action, members.action], within(closed, wait.work), async call => {
        // Never send the client's name or addresses to Slack. No partial channel names or guesses on an unfinished list.
        const { all, more } = await placesOf(call, find, undefined, { quiet: true });
        const name = plain(me.client_name), matches = all.filter(place => name && plain(place.name) === name);
        if (more || matches.length > 1) return empty("several");
        if (!matches.length) return empty("no_match");
        const [place] = matches, { id } = place, since = now() - WEEKS * 7 * DAY;
        if (!/^[CG][A-Z0-9]{2,30}$/.test(id) || place.name.length >= 200) return empty("unreachable");
        const said = await call(read.action, { ...filled(read.say, { id }), oldest: String(Math.floor(since / 1000)) });
        if (typeof said?.messages !== "string" || said.messages.split("\n", 1)[0].trimEnd() !== `Channel: #${place.name} (${id})`) return empty("unreachable");
        const rows = rowsOf(said, read, true);
        const names = withMembers(one.account, me.contacts, await call(members.action, filled(members.say, { id })));
        return fromChannel({ ...rows, place, account: one.account, names, since, now: now(), momentOf });
      }, true);
      return { ...answer, stillOpen };
    } catch (error) { return empty(failureOf(error).code); }
  }

  async function messages(req, pass, closed) {
    const agent = pass.canal === "agent", client = /^\?client=(cl_[0-9a-hjkmnp-tv-z]{26})$/.exec(req.url.slice(recent.path.length))?.[1];
    if (req.method !== "GET" || ["herramienta", "intento", "approval", "membership_check"].some(key => Object.hasOwn(pass, key))) no(403, "forbidden");
    if (agent) {
      if (pass.operation !== "slack.recent@1" || !UUID.test(pass.connection_id) || req.url !== recent.path) no(403, "forbidden");
      once(pass);
    } else if (pass.canal !== undefined || pass.operation !== undefined || !client) no(403, "forbidden");
    const query = agent ? "" : "?client=" + client, me = await live(pass, query), target = me.clientes?.[0]?.id;
    if (!target || me.clientes.length !== 1 || !agent && target !== client || typeof me.client_name !== "string" || !Array.isArray(me.contacts)) no(403, "forbidden");
    const one = alive(pass.sub, me.agents_generation);
    const read = await recentChannel(pass, me, one, closed), after = await live(pass, query);
    const result = read.stillOpen && !read.stillOpen() ? { messages: [], status: "action_closed" } : read;
    if (after.agents_generation !== me.agents_generation || after.clientes?.[0]?.id !== target || after.client_name !== me.client_name
        || JSON.stringify(after.contacts) !== JSON.stringify(me.contacts) || keep.own(pass.sub)?.id !== one?.id || result.messages.length && (!same(one) || !enabled(one))) no(403, "forbidden");
    if (agent) return forAgent(target, result, when);
    if (["not_connected", "reconnect", "not_ready"].includes(result.status)) no(404, "not_found");
    if (!["complete", "incomplete", "no_match"].includes(result.status)) no(503, "unavailable");
    return { schema_version: "oiksys-work.v1", client_id: target, messages: result.messages, ...(result.status === "incomplete" ? { incomplete: true } : {}) };
  }

  // ---- What an agent reads

  async function read(pass, op, closed) {
    const operation = pass.operation, none = (status) => ({ operation, status, items: [] });
    if (pass.canal !== "agent") no(403, "forbidden");
    once(pass);
    const me = await live(pass), where = me.input?.where, one = alive(pass.sub, me.agents_generation);
    const { read: how, find } = op.mcp, { fields, maxItems } = op.output;
    if (how.columns ? me.input !== undefined : typeof where !== "string" || !where.trim()) no(403, "forbidden");
    if (stateOf(one) !== "connected") return none(stateOf(one));
    const exact = Boolean(how.document || how.week), range = how.week ? weekOf(now()) : {};
    let place, rows, more, result, stillOpen;
    try {
      charge(pass.sub);
      [{ place, rows, more, result }, stillOpen] = await inside(one, actionsOf(op), within(closed, wait.work), async (call) => {
        const place = find && await placeOf(call, find, where, exact), said = await call(how.action, filled(how.say, { where, id: place?.id, ...range }));
        if (exact || how.columns) {
          try { return { result: structured(said, op, place?.name, range, place) }; }
          catch (error) { tellOnce({ not_understood: how.action }, { fields: fieldsOf(said, "", 1) }); throw error; }
        }
        return { place, ...rowsOf(said, how) };
      });
      const strange = rows?.find((row) => momentOf(pick(row, how.at)) === null);
      if (strange) { tellOnce({ not_understood: how.action, field: nameOf(how.at) }, { layout: { [nameOf(how.at)]: layoutOf(pick(strange, how.at)) } }); throw new Failure("unreachable"); }
    } catch (error) { return none(failureOf(error).code); }
    // Between what was read and whoever asked for it, everything is asked again.
    const after = await live(pass);
    if (alive(pass.sub, after.agents_generation)?.id !== one.id || !same(one)) return none("reconnect");
    if (!stillOpen()) return none("action_closed");
    if (result) return { operation, ...result };
    const since = now() - how.days * DAY, moments = rows.map((row) => momentOf(pick(row, how.at))), all = rows.map((row, n) => ({ row, at: moments[n] })).filter(({ at }) => at >= since).sort((a, b) => a.at - b.at);
    // The newest come first. If the last one is from before those days, all the ones of those days have come, although the program has more.
    const reached = moments.length > 0 && moments.at(-1) < since && moments[0] >= moments.at(-1);
    // Anybody can choose their name. Who it is, only the program says, and it is not given: only that two have the same one, or that it is not a person.
    const { by } = how, whoOf = (row) => (by ? String(pick(row, by.id) ?? "") : ""), calledOf = (row) => plain(cleaned(by && pick(row, how.fields[by.field]), 200)?.text ?? ""), sameName = new Map();
    for (const { row } of all) sameName.set(calledOf(row), (sameName.get(calledOf(row)) ?? new Set()).add(whoOf(row)));
    const items = all.slice(-maxItems).map(({ row, at }) => {
      const texts = Object.entries(how.fields).map(([name, from]) => [name, cleaned(pick(row, from), fields[name].maxLength, true)]);
      const notes = [texts.some(([, one_]) => one_?.cut) && t.cut, by && calledOf(row) && sameName.get(calledOf(row)).size > 1 && t.same_name, by?.bots && whoOf(row).startsWith(by.bots) && t.bot, how.prose && row.added && t.added].filter(Boolean);
      return { ...when(at), note: notes.join(" ") || null, where: place.name, ...Object.fromEntries(texts.map(([name, one_]) => [name, one_?.text ?? null])) };
    });
    return { operation, status: more && !reached || all.length > maxItems ? "incomplete" : "complete", items };
  }

  // ---- What its person says yes to

  /** A place, for the portal to keep without reading it, and of no use to anybody else. */
  function targetOf(who, one, place) {
    const nonce = randomBytes(12), cipher = createCipheriv("aes-256-gcm", hide, nonce).setAAD(Buffer.from(who)), body = Buffer.concat([cipher.update(JSON.stringify([one.id, place.id, place.name])), cipher.final()]);
    return Buffer.concat([nonce, cipher.getAuthTag(), body]).toString("base64url");
  }
  function placeIn(who, target) {
    try {
      const bytes = Buffer.from(target, "base64url"), decipher = createDecipheriv("aes-256-gcm", hide, bytes.subarray(0, 12)).setAAD(Buffer.from(who)).setAuthTag(bytes.subarray(12, 28));
      const [connection, id, name] = JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]));
      return { connection, id, name };
    } catch { return no(403, "forbidden"); }
  }
  async function prepare(pass, op, closed) {
    once(pass);
    const me = await live(pass), where = me.input?.where, one = alive(pass.sub, me.agents_generation);
    if (typeof where !== "string" || !where.trim()) no(403, "forbidden");
    if (stateOf(one) !== "connected") no(409, stateOf(one));
    let place, stillOpen;
    try {
      charge(pass.sub);
      [place, stillOpen] = await inside(one, actionsOf(op), within(closed, wait.work), call => placeOf(call, op.mcp.find, where));
    } catch (error) { no(409, failureOf(error).code); }
    const after = await live(pass);
    if (alive(pass.sub, after.agents_generation)?.id !== one.id || !same(one)) no(409, "reconnect");
    if (!stillOpen()) no(409, "action_closed");
    return { account: one.name, where: place.name, target: targetOf(pass.sub, one, place) };
  }
  const receipt = (pass) => { const result = keep.outcome(pass.approved_part, pass.sub); return { done: true, items: [result === "sent" ? "done" : result ?? "none"] }; };
  async function send(pass, op, closed) {
    once(pass);
    const me = await live(pass), { approval, agents_generation: generation } = me, id = pass.approved_part, seal = approval?.seal?.[0];
    if (approval?.id !== pass.approval || approval.part !== id || approval.operation !== pass.operation || approval.client !== null || approval.seal?.length !== 1
      || typeof seal?.target !== "string" || typeof seal.text !== "string" || !seal.text.trim() || seal.text.length > op.input.text.maxLength) no(403, "forbidden");
    // It was asked for before: only what was written down then can be said.
    if (keep.outcome(id, pass.sub)) return receipt(pass);
    const place = placeIn(pass.sub, seal.target), one = alive(pass.sub, generation);
    if (stateOf(one) !== "connected") no(409, stateOf(one));
    if (one.id !== place.connection || place.name !== seal.where || one.name !== seal.account) no(409, "changed");
    try {
      await inside(one, actionsOf(op), within(closed, wait.work), async (call) => {
        // Their yes was for a place with that name. If it is called another way or is not theirs any more, it is not what they read.
        const still = (one_) => one_.id === place.id && one_.name === place.name;
        if (!(await placesOf(call, op.mcp.find, place.name, { sought: still })).all.some(still)) no(409, "changed");
        const fresh = await live(pass);
        if (fresh.agents_generation !== generation || JSON.stringify(fresh.approval) !== JSON.stringify(approval) || closed.aborted) no(403, "forbidden");
        if (!same(one)) no(409, "changed");
        // From here on nobody knows, until the program says that it is there.
        if (!keep.claim(id, pass.sub)) no(409, "already_asked");
        const said = await call(op.mcp.send.action, filled(op.mcp.send.say, { where: place.name, id: place.id, text: seal.text })), proof = op.mcp.send.sent && said?.ok !== false && pick(said, op.mcp.send.sent);
        // An answer without an error may say inside that it was not done. It is there only if it has what the card says that a good one has.
        if (typeof proof === "number" || typeof proof === "string" && proof.trim()) keep.settled(id, "sent");
        else tellOnce({ not_confirmed: op.mcp.send.action }, { fields: fieldsOf(said) });
      });
    } catch (error) {
      const known = keep.outcome(id, pass.sub);
      // The program did not let the request in (HTTP 401 or 403), so it did nothing with it.
      if (known === "unknown" && error instanceof Failure && error.undone) keep.settled(id, "none");
      else if (known) return receipt(pass);
      if (error instanceof Refused) throw error;
      const { code } = failureOf(error);
      no(409, code === "unreachable" ? "unavailable" : code);
    }
    return receipt(pass);
  }
  async function operate(req, closed) {
    const pass = passOf(req, application), op = operations.get(pass.operation), [route] = req.url.split("?");
    if (!op || !UUID.test(pass.connection_id) || pass.herramienta !== undefined || pass.intento !== undefined) no(403, "forbidden");
    if (op.tipo === "lectura") return req.method === "GET" && route === op.path ? read(pass, op, closed) : no(403, "forbidden");
    if (pass.canal === "agent" && req.method === "POST" && route === op.prepare) return prepare(pass, op, closed);
    if (pass.canal !== "approved" || !UUID.test(pass.approval) || !UUID.test(pass.approved_part)) no(403, "forbidden");
    if (req.method === "GET" && req.url === op.check + "?id=" + pass.approved_part) return receipt(pass);
    return req.method === "POST" && route === op.do ? send(pass, op, closed) : no(403, "forbidden");
  }

  // ---- The page of the key

  async function bodyOf(req, ...fields) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) { if ((size += chunk.length) > 16384) no(413, "too_large"); chunks.push(chunk); }
    try {
      const body = JSON.parse(Buffer.concat(chunks));
      if (body && typeof body === "object" && Object.keys(body).length === fields.length && fields.every((name) => Object.hasOwn(body, name))) return body;
    } catch { /* the same as a body of another shape */ }
    return no(422, "invalid_request");
  }
  const readOnly = !manifest.agent_operations.some(op => op.tipo === "accion");
  const about = (id, generation, administers) => {
    const one = alive(id, generation), state = stateOf(one);
    const unknown = state === "connected" ? !one.account : !card.sign_in.answer.account;
    return { schema_version: "oiksys.outside-mcp.v1", program: card.programa, state, account: one?.name ?? null, since: day(one?.since), until: day(one?.until), administers,
      ...(recent ? { messages: enabled(one) } : {}), ...(readOnly ? { read_only: true } : {}), ...(unknown ? { unverified_account: true } : {}) };
  };

  /** The address to open. Only the tab that has the secret of this mark can end what begins here. */
  function begin(who, generation, { mark }, messages = false) {
    const known = registered();
    if (!known) no(409, "not_ready");
    const connection = messages && keep.own(who);
    if (messages && (stateOf(connection) !== "connected" || connection.generation !== generation)) no(409, "sign_in_over");
    if (typeof mark !== "string" || !B64.test(mark)) no(422, "invalid_request");
    for (const [one, { until }] of signing) if (until <= now()) signing.delete(one);
    const own = [...signing].filter(([, one]) => one.who === who);
    if (own.length >= BEGUN) signing.delete(own[0][0]);
    const state = randomBytes(32).toString("base64url"), verifier = randomBytes(32).toString("base64url");
    signing.set(state, { who, generation, mark, verifier, messages, connection: connection?.id, client: known.id, until: now() + SIGNING_IN });
    const scope = recent && !messages ? card.sign_in.scope.split(" ").filter(word => !PROFILE_SCOPES.includes(word)).join(" ") : card.sign_in.scope;
    return { go: authorize + "?" + new URLSearchParams({ ...card.sign_in.fixed, response_type: "code", client_id: known.client, redirect_uri: back, scope, state, code_challenge: sha(verifier), code_challenge_method: "S256", resource }) };
  }
  async function finish(who, generation, { code, state, secret }) {
    const begun = typeof state === "string" ? signing.get(state) : null;
    if (!begun || begun.who !== who || typeof secret !== "string" || begun.mark !== sha(secret)) no(409, "sign_in_over");
    // Once, whatever comes out of it.
    signing.delete(state);
    if (begun.until <= now() || begun.generation !== generation || keep.registration()?.id !== begun.client) no(409, "sign_in_over");
    if (typeof code !== "string" || !KEY.test(code)) no(422, "refused");
    await inTurn(who, async () => {
      const said = await keysFrom({ grant_type: "authorization_code", code, redirect_uri: back, code_verifier: begun.verifier }, AbortSignal.timeout(wait.sign)).catch(() => no(503, "outside_unavailable"));
      // OikSys was registered again meanwhile: these keys are of the one before.
      if (keep.registration()?.id !== begun.client) no(409, "sign_in_over");
      // Without knowing whose the account is, two people could have the same one.
      if (said.refused || card.sign_in.answer.account && !card.sign_in.optional_account && !said.account) no(422, "refused");
      // It has taken a while outside: whoever left meanwhile is not connected.
      const current = await person(who);
      if (!current.may || current.generation !== generation) no(403, "forbidden");
      const before = keep.own(who);
      if (begun.messages && (before?.id !== begun.connection || before.account !== said.account)) no(409, "sign_in_over");
      if (begun.messages && !said.profiles) no(422, "refused");
      const holder = said.account && keep.holder(said.account);
      if (holder && holder.person !== who) { keep.note(who, "account_taken"); no(409, "account_taken"); }
      if (before && before.account !== said.account && before.state === "connected") keep.leave(before, "replaced");
      keep.connect({ person: who, generation, account: said.account, name: said.name, keys: begun.messages ? { ...said.keys, messages: true } : said.keys });
      keep.note(who, "connected");
    });
    // So that whoever administers has them to read. If it fails, the first question asks again.
    await lookAs(who).catch(() => {});
  }
  /** Asks for the list of actions with the account of this person, or gives null: they have none. */
  async function lookAs(who) {
    const one = keep.own(who);
    if (stateOf(one) !== "connected") return null;
    const [found] = await inside(one, [], AbortSignal.timeout(wait.sign), (call, found) => found);
    return found;
  }
  const shown = (one) => {
    if (!one) return null;
    let schema = null;
    try { schema = JSON.parse(one.schema); } catch { /* it is shown as it is */ }
    const fields = schema && typeof schema.properties === "object" && schema.properties ? Object.entries(schema.properties).slice(0, 40) : [], needed = Array.isArray(schema?.required) ? schema.required : [];
    return { description: cleaned(one.description, 4000, true)?.text ?? "", asks: fields.map(([name, spec]) => ({ name: cleaned(name, 200)?.text ?? "", type: cleaned(Array.isArray(spec?.type) ? spec.type.join(", ") : spec?.type ?? "", 60)?.text ?? null, required: needed.includes(name), description: cleaned(spec?.description, 1000)?.text ?? null })), schema: cleaned(one.schema, 16000)?.text ?? "" };
  };
  async function actions(who) {
    // `found`: what there is at this moment. Without an account of whoever administers, what was seen last.
    const found = await lookAs(who).catch(() => null), known = keep.actions(), listed = keep.listed();
    return { schema_version: "oiksys.outside-mcp.v1", program: card.programa, seen_at: day(listed?.at), others: listed?.others ?? null, actions: names.map((name) => {
      const one = known.get(name), missing = Boolean(one && found && !found.has(name)), state = !one ? "unseen" : missing ? "missing" : one.state;
      return { name, words: card.actions[name].words, writes: card.actions[name].writes, state, print: !one || missing ? null : one.seen.print, accepted_at: day(one?.accepted_at),
        now: !one || missing ? null : shown(one.seen), before: ["changed", "missing"].includes(state) ? shown(one.accepted) : null,
        ...(state === "changed" && one.accepted?.print === one.seen.print ? { back: true } : {}) };
    }) };
  }
  function turn(who, name, { on, print }) {
    const one = keep.actions().get(name);
    if (!Object.hasOwn(card.actions, name) || !one) no(404, "not_found");
    if (on === false) { keep.close(name); keep.note(who, "action_off", name); return; }
    if (on !== true) no(422, "invalid_request");
    // Their yes is for what they read.
    if (print !== one.seen.print) no(409, "changed");
    keep.accept(name);
    keep.note(who, "action_on", `${name} ${print}`);
  }
  async function keyPage(req, route) {
    const pass = passOf(req, "clave:" + application), by = pass.sub, api = `/api/${path}/_key/`, page = `/${path}/_key/`, { method } = req;
    if (["canal", "herramienta", "intento", "approval", "membership_check"].some((claim) => Object.hasOwn(pass, claim))) no(403, "forbidden");
    if (route.startsWith(page)) {
      // Whoever comes back from the program finds the same page, that ends what it began.
      const name = route.slice(page.length), file = name === "open" ? null : files.get(name === "return" ? "" : name) ?? no(404, "not_found");
      if (!["GET", "HEAD"].includes(method)) no(405, "method_not_allowed");
      // The program itself, at the address that whoever installed accepted to sign in. Never one that somebody wrote there.
      if (name === "open") return { status: 302, headers: { location: new URL("/", signIn[0]).href, "referrer-policy": "no-referrer" } };
      return { status: 200, type: file.type, body: file.body, headers: { "content-security-policy": CSP, "x-content-type-options": "nosniff" } };
    }
    const [me, { may, generation }] = await Promise.all([portal("identity/v1/me", { "X-Oiksys-Identity": pass.token }), person(by)]);
    if (me?.user?.id !== by || me.user.member_type !== "team" || !may || !generation) no(403, "forbidden");
    const administers = me.capabilities?.manage_people === true, [what, name, ...rest] = route.slice(api.length).split("/");
    if (rest.length) no(404, "not_found");
    if (recent && what === "connected" && name === undefined && method === "GET") {
      const one = keep.own(by);
      return json(200, { connected: Boolean(one && one.generation === generation && stateOf(one) === "connected" && enabled(one)) });
    }
    if (recent && what === "messages" && name === undefined && method === "POST") return json(200, begin(by, generation, await bodyOf(req, "mark"), true));
    if (what === "me" && name === undefined) {
      if (method === "POST") return json(200, begin(by, generation, await bodyOf(req, "mark")));
      if (method === "PUT") await finish(by, generation, await bodyOf(req, "code", "state", "secret"));
      else if (method === "DELETE") await inTurn(by, async () => { const one = keep.own(by); if (one) end(one, "disconnected", by); });
      else if (method !== "GET") no(405, "method_not_allowed");
      return json(200, about(by, generation, administers));
    }
    if (!["registration", "actions"].includes(what)) no(404, "not_found");
    if (!administers) no(403, "forbidden");
    if (what === "actions") {
      if (name !== undefined) {
        if (method !== "PUT") no(405, "method_not_allowed");
        turn(by, decodeURIComponent(name), await bodyOf(req, "on", "print"));
      } else if (method !== "GET") no(405, "method_not_allowed");
      return json(200, await actions(by));
    }
    if (name !== undefined) no(404, "not_found");
    if (method === "PUT") {
      const { client_id: client, client_secret: secret } = await bodyOf(req, "client_id", "client_secret");
      if (![client, secret].every((one) => typeof one === "string" && /^[\x21-\x7e]{1,512}$/.test(one.trim()))) no(422, "invalid_request");
      // The keys of the people are of the registration of before.
      if (keep.registration() && keep.registration().client !== client.trim()) for (const one of keep.connections()) end(one, "registration", by);
      keep.register(client.trim(), secret.trim());
      keep.note(by, "registered");
    } else if (method !== "GET") no(405, "method_not_allowed");
    const known = registered();
    return json(200, { schema_version: "oiksys.outside-mcp.v1", client_id: known?.client ?? null, since: day(known?.since), return_address: back, steps: card.steps });
  }
  const json = (status, body, headers = {}) => ({ status, type: "application/json", body: JSON.stringify(body), headers });

  async function health(req) {
    // The installer tries it from the network of the application, by the name of its container and with the gateway away: there it only says that it is up.
    if (req.headers.host === `app-${application}:8080`) return json(200, { ok: true });
    const ok = await fetch(base + "permisos/v1/personas/00000000-0000-4000-8000-000000000000", { headers: { authorization }, signal: AbortSignal.timeout(wait.portal) }).then(async (one) => { await one.body?.cancel(); return one.ok; }, () => false);
    return json(ok ? 200 : 503, { ok });
  }
  async function answer(req, res) {
    const [route] = req.url.split("?"), closed = new AbortController(), key = route.startsWith(`/${path}/_key/`) || route.startsWith(`/api/${path}/_key/`);
    let out;
    res.on("close", () => closed.abort());
    try {
      if (route === manifest.servidor.salud && req.method === "GET") out = await health(req);
      else if (key) out = await keyPage(req, route);
      else {
        const pass = passOf(req, application);
        if (recent && route === recent.path) out = json(200, await messages(req, pass, closed.signal));
        else if (pass.canal !== undefined) out = json(200, await operate(req, closed.signal));
        else if (pass.herramienta !== undefined) no(403, "forbidden");
        else if (!["GET", "HEAD"].includes(req.method)) no(405, "method_not_allowed");
        else if (route === manifest.ruta) out = { status: 302, headers: { location: `/${path}/_key/` } };
        else if (route === manifest.servidor.protegida) out = json(200, { page: `/${path}/_key/` });
        else no(404, "not_found");
      }
    } catch (error) {
      const { status, code } = error instanceof Refused ? error : { status: 503, code: "unavailable" };
      // The page of whoever took a while to open it asks for a new pass by itself.
      if (code === "expired" && ["GET", "HEAD"].includes(req.method) && route.startsWith(`/${path}/_key/`)) out = { status: 302, headers: { location: req.url } };
      // What they brought from the page of the program does not stay in the address of an answer that is not the page.
      else if (["GET", "HEAD"].includes(req.method) && route === `/${path}/_key/return` && req.url !== route) out = { status: 302, headers: { location: route } };
      else out = json(status, { error: { code } });
    }
    res.writeHead(out.status, { ...(out.type ? { "content-type": out.type } : {}), "cache-control": "private, no-store", ...out.headers }).end(req.method === "HEAD" ? undefined : out.body);
  }
  return Object.assign(answer, { round });
}
