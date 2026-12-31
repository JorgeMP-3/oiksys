// The way out of the bot of the company (docs/contracts/oiksys-telegram-v1.md). It is the only one with its key and with the chat of each person, and it is also the
// application, as in a program with an MCP: it answers what the portal asks for, links each person with a code, and sends. Of what people write to the bot only
// a code is looked for. Nothing of a message, a key or an error of the outside goes to the output.
import { createHmac, createPublicKey, randomBytes, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { bare } from "../mail-out/letter.mjs";
import { bot, KEY, says } from "./bot.mjs";
import t from "./es.mjs";

class Refused extends Error { constructor(status, code) { super(code); Object.assign(this, { status, code }); } }
const no = (status, code) => { throw new Refused(status, code); };

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, USERNAME = /^[A-Za-z0-9_]{3,64}$/, NOBODY = "00000000-0000-4000-8000-000000000000";
const SECOND = 1000, MINUTE = 60 * SECOND, DAY = 86400, CODE = 10 * MINUTE, WRONG = 5, PER_MINUTE = 20, STRANGERS = 30;
/** `listen`: the seconds that Telegram may keep a question open. `told`: the same for the one that only tells it what has been read. `in_use`: the ones that show whether somebody else is asking. `rest`: between two that failed. */
const TIMES = { portal: 3000, work: 8000, sign: 8000, listen: 50, told: 1, in_use: 3, rest: 5 * SECOND };
const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript", mjs: "text/javascript", css: "text/css" };
const FILES = ["page.html", "page.js", "page.css", "es.mjs"].map((name) => [name, TYPES[name.split(".").at(-1)], readFileSync(new URL(name, import.meta.url), "utf8")]);
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const part = (text) => JSON.parse(Buffer.from(text, "base64url")), day = (at) => (at ? new Date(at).toISOString() : null);

// Without the four letters that are read as others. Whoever writes one of them by hand meant the other.
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ", MEANT = { O: "0", I: "1", L: "1" };
const newCode = () => { let bits = BigInt("0x" + randomBytes(5).toString("hex")), code = ""; for (let n = 0; n < 8; n++, bits >>= 5n) code += LETTERS[Number(bits & 31n)]; return code; };
/** What somebody wrote, if it looks like a code: alone or after `/start`, with a hyphen or a space in the middle, in any case. */
const codeIn = (text) => { const found = typeof text === "string" && text.length <= 200 && /^\s*(?:\/start(?:@\w+)?\s+)?([a-z0-9]{4})[- ]?([a-z0-9]{4})\s*$/i.exec(text); return found ? (found[1] + found[2]).toUpperCase().replace(/[OIL]/g, (one) => MEANT[one]) : null; };
/** A name from outside, in one line and only with what is seen. */
function named(value, most) {
  const clean = String(value ?? "").toWellFormed().replace(/[\p{Default_Ignorable_Code_Point}\u2800]/gu, "").replace(/[\p{C}\p{Z}\s]+/gu, " ").trim();
  return clean ? [...clean].slice(0, most).join("") : null;
}

/**
 * @param {{ manifest: object, issuer: string, jwk: object, credential: string, outside: string, page: string, keep: object, base?: string, times?: object, fetchImpl?: Function, idle?: () => boolean }} o
 *   `outside`, the accepted address of the Bot API; `page`, the one that a browser opens; `keep`, the one of deploy/server/mcp-out/keep.mjs; `idle`, whether an update is being tried
 * @returns the function that answers each request, with `round()`, which looks at every link, `listen()`, which asks Telegram what has come, and `stop()`
 */
export function telegramOut({ manifest, issuer, jwk, credential, outside, page, keep, base = "http://proxy:8081/internal/", times = {}, fetchImpl = fetch, idle = () => false }) {
  const application = manifest.nombre, path = manifest.ruta.slice(1, -1), card = manifest.servidor.bot, operations = new Map(manifest.agent_operations.map((one) => [one.id + "@" + one.version, one]));
  const { now } = keep, publicKey = createPublicKey({ format: "jwk", key: jwk }), authorization = "Bearer " + credential, wait = { ...TIMES, ...times };
  const files = new Map(FILES.map(([name, type, body]) => [name === "page.html" ? "" : name, { type, body: body.replaceAll("{{application}}", application).replaceAll("{{path}}", path) }]));
  // The installer knows by this table that it is a bot (deploy/server/way_out.py).
  keep.db.exec("CREATE TABLE IF NOT EXISTS bot (one INTEGER PRIMARY KEY CHECK (one = 1), state TEXT); CREATE TABLE IF NOT EXISTS waits (what TEXT PRIMARY KEY, until INTEGER NOT NULL)");
  /** `joining`: the code of each person that is being used at this moment. Whoever undoes theirs, or asks for another one, takes it out of here. */
  const used = new Map(), spent = new Map(), last = new Map(), codes = new Map(), joining = new Map(), wrong = new Map(), told = new Map();
  /** Until when Telegram asked us not to ask it for this: `getUpdates` or `sendMessage`. One does not stop the other. */
  const waits = new Map(keep.db.prepare("SELECT what, until FROM waits").all().map(({ what, until }) => [what, until])), quiet = (what) => (waits.get(what) ?? 0) > now();
  /** `trouble`: what Telegram says of our bot. `asking`: the question that is open there. */
  let trouble = keep.db.prepare("SELECT state FROM bot").get()?.state ?? null, stopped = false, busy = false, asking = new AbortController(), wake = () => {};
  function troubled(state) {
    if (state === trouble) return;
    trouble = state;
    written(() => {
      keep.db.prepare("INSERT INTO bot VALUES (1, ?) ON CONFLICT (one) DO UPDATE SET state = excluded.state").run(state);
      if (state) keep.note(null, "bot_" + state);
    });
  }
  /** With the disk full, or the file busy, it goes on with what it has in memory: ending would lose the codes that wait, and would not write it either. */
  function written(work) { try { work(); } catch { /* said again the next time that it changes */ } }
  function waitFor(what, seconds) {
    const until = Math.max(waits.get(what) ?? 0, now() + Math.min(seconds, DAY) * SECOND);
    waits.set(what, until);
    written(() => keep.db.prepare("INSERT INTO waits VALUES (?, ?) ON CONFLICT (what) DO UPDATE SET until = excluded.until").run(what, until));
  }
  /** What is done with one thing goes one after another. */
  function inTurn(what, work) {
    const mine = (last.get(what) ?? Promise.resolve()).then(work, work), done = mine.catch(() => {});
    last.set(what, done);
    done.then(() => { if (last.get(what) === done) last.delete(what); });
    return mine;
  }

  // ---- Who asks

  function passOf(req, audience, type = "oiksys.identity.v1+jwt") {
    const token = req.headers["x-oiksys-identity"], [header, claims, signature, ...rest] = String(token ?? "").split(".");
    let pass;
    try {
      const { alg, kid, typ } = part(header), at = Math.floor(now() / 1000), one = part(claims);
      if (!rest.length && alg === "RS256" && kid === jwk.kid && typ === type && verify("RSA-SHA256", Buffer.from(header + "." + claims), publicKey, Buffer.from(signature, "base64url"))
        && one.iss === issuer && one.aud === audience && UUID.test(one.sub) && [one.iat, one.exp].every(Number.isSafeInteger) && one.iat === one.nbf && one.nbf <= at && one.exp > one.iat && one.exp - one.iat <= 15) pass = one;
    } catch { /* not a pass */ }
    if (!pass) no(401, "authentication_required");
    if (pass.exp * 1000 <= now()) no(401, "expired");
    return { ...pass, token };
  }
  const ofTeam = (pass) => (pass.member_type === "team" ? pass : no(403, "forbidden"));
  /** One pass is good for one call. */
  function once(pass) {
    for (const [one, until] of used) if (until <= now()) used.delete(one);
    if (!UUID.test(pass.jti) || used.has(pass.jti)) no(403, "forbidden");
    used.set(pass.jti, pass.exp * 1000);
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
    if (said?.user_id !== id || !["team", "client", null].includes(said.member_type) || !said.permisos || !(said.agents_generation === null || UUID.test(said.agents_generation)) || !(said.name === null || typeof said.name === "string")) no(503, "unavailable");
    return { generation: said.agents_generation, name: said.name, may: said.member_type === "team" && said.agents_generation !== null && said.permisos[application]?.leer === "*" };
  }
  /** Who asks and what, from the portal and while the call goes on: the agent cannot say another thing. */
  async function live(pass) {
    const me = await portal("identity/v1/me", { "X-Oiksys-Identity": pass.token });
    if (me?.user?.id !== pass.sub || me.user.member_type !== "team" || me.authorization_version !== pass.authorization_version || !UUID.test(me.agents_generation) || pass.exp * 1000 <= now()) no(403, "forbidden");
    return me;
  }
  /** Whether there is still room in this minute for one more of `what`. */
  function room(what, most) {
    const at = now(), recent = (spent.get(what) ?? []).filter((one) => at - one < MINUTE);
    for (const [one, those] of spent) if (at - those.at(-1) >= MINUTE) spent.delete(one);
    if (recent.length >= most) return false;
    spent.set(what, [...recent, at]);
    return true;
  }

  // ---- The bot, and the link of each person

  // `client` is whose key it is, as Telegram said when it was put. A copy of the installation has no key, and then there is no bot.
  function own() {
    const one = keep.registration(), key = one && keep.secretOf(one);
    return key ? { ...JSON.parse(one.client), key, since: one.since } : null;
  }
  const ready = () => { const one = own(); return one && trouble !== "refused" ? one : null; };
  /** The Telegram of a person, to know it again without having its number in the database, that a copy takes. The secret is where no copy looks: there are few numbers, and with it they could all be tried. */
  let mark = null;
  const account = (chat) => createHmac("sha256", mark ??= keep.ownSecret()).update("oiksys.telegram.v1 " + chat).digest("base64url");
  /** The chat of a link, if it opens and is with the bot that there is now: with another one nobody has spoken. */
  function chatOf(one) { const keys = one && keep.keysOf(one), bot_ = own()?.id; return Number.isSafeInteger(keys?.chat) && (!keys.bot || !bot_ || keys.bot === bot_) ? keys.chat : null; }
  const linked = (one) => one?.state === "connected" && chatOf(one) !== null;
  const stateOf = (one) => (chatOf(one) === null ? "not_linked" : one.state === "refused" ? "blocked" : "linked");
  function end(one, reason, by = null) { keep.remove(one); keep.note(by, "unlinked", reason); }
  /** What the portal says of a person now, and their link if it is still theirs. If it does not answer whole, nothing ends and nothing goes on. */
  const theirs = (id) => inTurn(id, async () => {
    const said = await person(id), one = keep.own(id);
    if (one && (one.generation !== said.generation || !said.may)) { end(one, said.may ? "access_ended" : "no_permission"); return { ...said, link: null }; }
    return { ...said, link: one };
  });
  async function round() {
    for (const one of keep.connections()) {
      await theirs(one.person).catch(() => {});
      const keys = keep.own(one.person)?.id === one.id && keep.keysOf(one), chat = keys && chatOf(one);
      // It was cut while another bot was being put.
      if (keys && chat === null) end(one, "another_bot");
      // A link from before the mark had a secret of its own.
      if (chat && one.account !== account(chat) && !keep.holder(account(chat))) keep.marked(one, account(chat));
    }
    keep.tidy();
    keep.rounded();
  }
  /** Sends a text to a chat. `left`: true, Telegram has it; false, it surely did not leave; null, nobody knows. */
  async function say({ key }, chat, text, closed) {
    if (quiet("sendMessage")) return { left: false, why: "try_later" };
    const said = await bot({ outside, key, fetchImpl })("sendMessage", { chat_id: chat, text, link_preview_options: { is_disabled: true } }, AbortSignal.any([...(closed ? [closed] : []), AbortSignal.timeout(wait.work)]));
    if (!said) return { left: null };
    if (!said.refused) return { left: true };
    return { left: false, why: heed(key, said, "sendMessage") ?? (said.refused === 403 ? "blocked" : "unavailable") };
  }
  /** What Telegram says of our bot, or of all that we ask. Null: it was of this one thing. */
  function heed(key, { refused, after }, what) {
    if (refused === 429) { waitFor(what, after ?? 60); return "try_later"; }
    if (![401, 404].includes(refused)) return null;
    // Of a key that is not the one there is now, nothing is said.
    if (own()?.key === key) troubled("refused");
    return "not_ready";
  }
  /** The same to the person of a link. If they blocked the bot it stays like that, until they link again. */
  async function tell(link, one, text, closed) {
    const said = await say(one, keep.keysOf(link).chat, text, closed);
    if (said.why === "blocked") { keep.refused(link); keep.note(null, "blocked", link.id); }
    return said;
  }

  // ---- What arrives to the bot

  const rest = (most) => new Promise((resolve) => { const at = setTimeout(resolve, most); at.unref?.(); wake = () => { clearTimeout(at); resolve(); }; });
  /** Leaves the question that is open there, and looks again at what there is. */
  const again = () => { asking.abort(); asking = new AbortController(); wake(); };
  async function listen() {
    // `next`: from which one to ask, only until Telegram knows what has been read. Then nothing is asked by number: after a week without messages it chooses
    // the next one at random, also a lower one, and whatever is below the number that is asked for counts as read.
    for (let next = null, confirmed = null, whose = null; !stopped;) {
      const one = own(), { signal } = asking;
      if (!one || trouble === "refused" || busy || idle()) { await rest(MINUTE); continue; }
      if (quiet("getUpdates")) { await rest(Math.min(waits.get("getUpdates") - now(), MINUTE)); continue; }
      if (whose !== one.id) { whose = one.id; next = null; }
      const began = Date.now();
      // Few at a time: whoever writes a lot to the bot cannot make an answer too large to read.
      const said = await bot({ outside, key: one.key, fetchImpl })("getUpdates", { ...(next === null ? { timeout: wait.listen } : { offset: next, timeout: wait.told }), limit: 10, allowed_updates: ["message"] }, AbortSignal.any([signal, AbortSignal.timeout(wait.listen * SECOND + wait.work)]));
      if (signal.aborted || stopped) continue;
      if (Array.isArray(said?.result)) {
        troubled(null);
        const before = next, given = said.result.filter((one_) => Number.isSafeInteger(one_?.update_id));
        for (const { message } of given) heard(one, message).catch(() => {});
        next = given.length ? Math.max(...given.map(({ update_id: id }) => id)) + 1 : null;
        // It answered at once and there was nothing new, or the same again.
        if ((next === before || next !== null && next === confirmed) && Date.now() - began < SECOND) await rest(SECOND);
        confirmed = next ?? confirmed;
        continue;
      }
      // Two that read the same bot take each other's messages, and no code can be trusted to arrive.
      if (said?.refused === 409) troubled("taken"); else if (said) heed(one.key, said, "getUpdates");
      await rest(wait.rest);
    }
  }
  async function heard(one, message) {
    const { chat, from, text, date } = message ?? {};
    // Only its owner speaks in a private conversation. What is older than a code has nothing to say any more.
    if (chat?.type !== "private" || !Number.isSafeInteger(chat.id) || from?.id !== chat.id || from.is_bot !== false || !(now() - date * SECOND < CODE)) return;
    const code = codeIn(text), found = code && take(chat.id, code);
    if (found) {
      const answer = await join(found, one, chat.id, named([from.first_name, from.last_name].filter((name) => typeof name === "string").join(" "), 100));
      await say(one, chat.id, answer);
      return;
    }
    for (const [who, at] of told) if (now() - at >= MINUTE) told.delete(who);
    // Whoever writes a lot gets one answer, and all the strangers together cannot take the place of the messages.
    if (told.has(chat.id) || !room("strangers", STRANGERS)) return;
    told.set(chat.id, now());
    await say(one, chat.id, linked(keep.holder(account(chat.id))) ? t.bot.nobody : t.bot.ask);
  }
  /** Whose code this is, once. After some wrong ones, those of that conversation are not looked at. */
  function take(chat, code) {
    for (const [who, those] of wrong) if (now() - those.at(-1) >= CODE) wrong.delete(who);
    const missed = wrong.get(chat) ?? [];
    if (missed.length >= WRONG) return null;
    const [who, one] = [...codes].find(([, given]) => given.code === code && given.until > now()) ?? [];
    if (!who) { wrong.set(chat, [...missed, now()]); return null; }
    codes.delete(who);
    joining.set(who, one);
    return { who, given: one };
  }
  /** Links a Telegram with the person who asked for the code, and gives what the bot says. */
  const join = ({ who, given }, { id: bot_ }, chat, name) => inTurn("join", async () => {
    const { generation, until } = given, over = () => joining.get(who) !== given;
    const said = await person(who).catch(() => null), mark_ = account(chat);
    if (!said?.may || said.generation !== generation) return t.bot.ask;
    const holder = keep.holder(mark_);
    // One that does not open holds nothing: its key stayed out of the copy that brought it.
    if (holder && chatOf(holder) === null) end(holder, "does_not_open");
    // It may be of somebody who has left since the last round.
    else if (holder && holder.person !== who && (await theirs(holder.person).catch(() => ({ link: holder }))).link) {
      if (!over()) codes.set(who, { code: null, generation, until });
      keep.note(who, "account_taken");
      return t.bot.taken;
    }
    return inTurn(who, async () => {
      // Another bot was put meanwhile: they have not spoken to that one, and it cannot write to them.
      const one = own(), key = one?.key;
      if (one?.id !== bot_ || over()) return t.bot.ask;
      // Its name there is of whoever wrote it, and nobody sees our key in it.
      keep.connect({ person: who, generation, account: mark_, name: name && !says(key, bare(name)) && !says(key, name) ? name : null, keys: { chat, bot: bot_ } });
      keep.note(who, "linked");
      return t.bot.linked(named(said.name, 100) ?? "una persona");
    });
  }).catch(() => t.bot.ask).finally(() => { if (joining.get(who) === given) joining.delete(who); });

  // ---- A notice

  async function notice(req, closed) {
    if (req.method !== "POST") no(405, "method_not_allowed");
    const pass = passOf(req, application, "oiksys.work-notices.v1+jwt");
    once(pass);
    const { link } = await theirs(pass.sub), one = ready();
    if (!one || !linked(link)) return json(200, { mail: true });
    const { left, why } = await tell(link, one, t.bot.notice(issuer + "/pendiente/"), closed);
    // Nobody knows whether it is there, and a second one is worse than none.
    if (left === null) no(503, "unknown");
    return json(200, left ? { sent: true } : why === "try_later" ? { retry: true } : { mail: true });
  }

  // ---- A message that its person says yes to

  async function prepare(pass) {
    once(pass);
    const me = await live(pass), to = me.input?.to;
    if (!(to === null || UUID.test(to))) no(403, "forbidden");
    if (!ready()) no(409, "not_ready");
    // For nobody, whoever asks is looked at: whoever waits for the answer does not learn which it was, nor by the time.
    const { link } = await theirs(to ?? pass.sub);
    if (!to || !linked(link)) no(409, "not_linked");
    return { linked: true };
  }
  const receipt = (pass) => { const result = keep.outcome(pass.approved_part, pass.sub); return { done: true, items: [result === "sent" ? "done" : result ?? "none"] }; };
  async function send(pass, op, closed) {
    once(pass);
    const me = await live(pass), { approval, agents_generation: generation } = me, id = pass.approved_part, seal = approval?.seal?.[0];
    if (approval?.id !== pass.approval || approval.part !== id || approval.operation !== pass.operation || approval.client !== null || approval.seal?.length !== 1 || !UUID.test(seal?.to)
      || [seal.name, seal.from, seal.text].some((one) => typeof one !== "string" || !one.trim()) || seal.text.length > op.input.text.maxLength) no(403, "forbidden");
    // It was asked for before: only what was written down then can be said.
    if (keep.outcome(id, pass.sub)) return receipt(pass);
    const [from, to] = await Promise.all([person(pass.sub), theirs(seal.to)]);
    // Their yes was for a message with these two names.
    if (from.name !== seal.from) no(409, "sender_name");
    if (!to.may || to.name !== seal.name) no(409, "cannot_receive");
    if (!linked(to.link)) no(409, "not_linked");
    if (!room(pass.sub, PER_MINUTE) || quiet("sendMessage")) no(409, "try_later");
    const fresh = await live(pass), link = keep.own(seal.to), one = ready();
    if (fresh.agents_generation !== generation || JSON.stringify(fresh.approval) !== JSON.stringify(approval) || closed.aborted) no(403, "forbidden");
    if (!one) no(409, "not_ready");
    if (link?.id !== to.link.id || !linked(link)) no(409, "not_linked");
    // From here on nobody knows, until Telegram says that it has it. It is not cut if the portal goes away: what comes back is written down.
    if (!keep.claim(id, pass.sub)) no(409, "already_asked");
    const { left, why } = await tell(link, one, t.bot.message(seal.from, seal.text));
    if (left !== null) keep.settled(id, left ? "sent" : "none");
    if (left === false) no(409, why === "blocked" ? "not_linked" : why);
    return receipt(pass);
  }
  async function operate(req, closed) {
    const pass = ofTeam(passOf(req, application)), op = operations.get(pass.operation), [route] = req.url.split("?");
    if (!op || !UUID.test(pass.connection_id) || pass.herramienta !== undefined || pass.intento !== undefined) no(403, "forbidden");
    if (pass.canal === "agent" && req.method === "POST" && route === op.prepare) return prepare(pass);
    if (pass.canal !== "approved" || !UUID.test(pass.approval) || !UUID.test(pass.approved_part)) no(403, "forbidden");
    if (req.method === "GET" && req.url === op.check + "?id=" + pass.approved_part) return receipt(pass);
    return req.method === "POST" && route === op.do ? send(pass, op, closed) : no(403, "forbidden");
  }

  // ---- The page of the bot, and the link in «Mi perfil»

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
  const address = (username, code) => `${page}/${username}${code ? "?start=" + code : ""}`;
  function about(who, link, administers) {
    const one = ready(), waiting = codes.get(who), left = waiting?.until > now() ? waiting : null;
    return { schema_version: "oiksys.telegram.v1", program: card.programa, state: one ? stateOf(link) : "not_ready", account: link?.name ?? null, since: day(link?.since), bot: one?.name ?? null,
      code: one && left ? { until: day(left.until), state: left.code ? "waiting" : "taken" } : null, administers };
  }
  function begin(who, generation) {
    const one = ready();
    if (!one) no(409, "not_ready");
    for (const [id, { until }] of codes) if (until <= now()) codes.delete(id);
    // Two that are the same would link one of them with the Telegram of the other.
    let code;
    do code = newCode(); while ([...codes.values()].some((given) => given.code === code));
    const until = now() + CODE;
    joining.delete(who);
    codes.set(who, { code, generation, until });
    return { code: `${code.slice(0, 4)}-${code.slice(4)}`, open: address(one.username, code), until: day(until) };
  }
  /** Keeps a key once Telegram has said whose it is and that nobody else reads that bot. */
  async function put(key, pass) {
    const by = pass.sub;
    const ask = bot({ outside, key, fetchImpl }), within = (most) => AbortSignal.timeout(most), [, id] = KEY.exec(key) ?? no(422, "key_refused");
    const me = await ask("getMe", {}, within(wait.sign));
    if (me?.refused && me.refused !== 429) no(422, "key_refused");
    if (!me?.result) no(503, "outside_unavailable");
    const { result } = me, username = result.username;
    if (result.is_bot !== true || String(result.id) !== id || typeof username !== "string" || !USERNAME.test(username)) no(422, "key_refused");
    // Ours is left first, or it would be the other one that is found. The answer waits long enough for another program to ask again.
    busy = true;
    again();
    try {
      const alone = await ask("getUpdates", { limit: 1, timeout: wait.in_use, allowed_updates: ["message"] }, within(wait.in_use * SECOND + wait.sign));
      if (alone?.refused === 409) no(409, "bot_in_use");
      if (!Array.isArray(alone?.result)) no(503, "outside_unavailable");
      // It has taken a while outside: whoever left, or does not administer any more, puts nothing. Without an answer in the time of their pass, neither.
      if (pass.exp * 1000 <= now()) no(503, "outside_unavailable");
      const [{ administers }, { may }] = await Promise.all([asker(pass), person(by)]);
      if (!administers || !may) no(403, "forbidden");
      const before = keep.registration(), another = before && JSON.parse(before.client).id !== id, name = named(result.first_name, 64);
      keep.register(JSON.stringify({ id, username, name: name && !says(key, bare(name)) ? name : username }), key);
      // Nobody has spoken to another bot yet, so it cannot write to them. After the key: if it cannot be kept, everything stays as it was.
      if (another) { for (const those of [codes, joining, waits]) those.clear(); written(() => keep.db.exec("DELETE FROM waits")); for (const one of keep.connections()) end(one, "another_bot", by); }
      keep.note(by, "bot", id);
      troubled(null);
    } finally { busy = false; again(); }
  }
  /** Whoever opened the page, if they are still who the pass says. */
  async function asker(pass) {
    const me = await portal("identity/v1/me", { "X-Oiksys-Identity": pass.token });
    if (me?.user?.id !== pass.sub || me.user.member_type !== "team") no(403, "forbidden");
    return { administers: me.capabilities?.manage_people === true };
  }
  async function keyPage(req, route) {
    const pass = ofTeam(passOf(req, "clave:" + application)), by = pass.sub, api = `/api/${path}/_key/`, base_ = `/${path}/_key/`, { method } = req;
    if (["canal", "herramienta", "intento", "approval", "membership_check"].some((claim) => Object.hasOwn(pass, claim))) no(403, "forbidden");
    if (route.startsWith(base_)) {
      const file = files.get(route.slice(base_.length)) ?? no(404, "not_found");
      if (!["GET", "HEAD"].includes(method)) no(405, "method_not_allowed");
      return { status: 200, type: file.type, body: file.body, headers: { "content-security-policy": CSP, "x-content-type-options": "nosniff" } };
    }
    const [{ administers }, { may, generation, link }] = await Promise.all([asker(pass), theirs(by)]), what = route.slice(api.length);
    if (!may) no(403, "forbidden");
    if (what === "me") {
      if (method === "POST") { await bodyOf(req); return json(200, begin(by, generation)); }
      if (method === "DELETE") { codes.delete(by); joining.delete(by); await inTurn(by, async () => { const one = keep.own(by); if (one) end(one, "unlinked", by); }); } else if (method !== "GET") no(405, "method_not_allowed");
      return json(200, about(by, method === "DELETE" ? null : link, administers));
    }
    if (what !== "registration") no(404, "not_found");
    if (!administers) no(403, "forbidden");
    if (method === "PUT") {
      const { key } = await bodyOf(req, "key");
      if (typeof key !== "string") no(422, "invalid_request");
      await inTurn("bot", () => put(key.trim(), pass));
    } else if (method === "DELETE") await inTurn("bot", async () => { if (own()) { keep.forget(); keep.note(by, "bot_out"); codes.clear(); joining.clear(); again(); } });
    else if (method !== "GET") no(405, "method_not_allowed");
    const one = own(), until = (what) => day(one && quiet(what) ? waits.get(what) : null);
    return json(200, { schema_version: "oiksys.telegram.v1", program: card.programa, state: one ? trouble ?? "on" : "none", bot: one?.name ?? null, open: one ? address(one.username) : null, since: day(one?.since), wait: { messages: until("sendMessage"), links: until("getUpdates") }, steps: card.steps });
  }
  const json = (status, body) => ({ status, type: "application/json", body: JSON.stringify(body) });

  async function health(req) {
    // The installer tries it from the network of the application, by the name of its container and with the gateway away: there it only says that it is up.
    if (req.headers.host === `app-${application}:8080`) return json(200, { ok: true });
    const ok = await person(NOBODY).then(() => true, () => false);
    return json(ok ? 200 : 503, { ok });
  }
  async function answer(req, res) {
    const [route] = req.url.split("?"), closed = new AbortController(), key = route.startsWith(`/${path}/_key/`) || route.startsWith(`/api/${path}/_key/`);
    let out;
    res.on("close", () => closed.abort());
    try {
      if (route === manifest.servidor.salud && req.method === "GET") out = await health(req);
      else if (key) out = await keyPage(req, route);
      else if (route === "/internal/notice") out = await notice(req, closed.signal);
      else {
        const pass = ofTeam(passOf(req, application));
        if (pass.canal !== undefined) out = json(200, await operate(req, closed.signal));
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
      else out = json(status, { error: { code } });
    }
    res.writeHead(out.status, { ...(out.type ? { "content-type": out.type } : {}), "cache-control": "private, no-store", ...out.headers }).end(req.method === "HEAD" ? undefined : out.body);
  }
  return Object.assign(answer, { round, listen, stop() { stopped = true; again(); } });
}
