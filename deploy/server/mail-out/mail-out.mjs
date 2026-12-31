// The way out of the mail (docs/contracts/oiksys-mail-v1.md): the only program that signs in to the mailboxes of the company, each one in the provider that its
// person chose by its name, among the ones that whoever administers allows (providers.mjs). It keeps their keys and gives them to nobody. It is apart from the way out of the other programs (oiksys.way-out.v1), whose
// keys go in a header and whose routes have a project. Nothing of a letter, a key or an error of the outside goes to the output.
import { createCipheriv, createDecipheriv, createHmac, createPublicKey, hkdfSync, randomBytes, randomUUID, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { Failure } from "./failure.mjs";
import { holds } from "./letter.mjs";
import { WEEKS } from "./recent.mjs";
import { isSame, legible, ownPages, turnOf, unanswered } from "./own-page.mjs";
import { OWN, stampOf } from "./providers.mjs";

class Refused extends Error { constructor(status, code, more) { super(code); Object.assign(this, { status, code, more }); } }
const no = (status, code, more = {}) => { throw new Refused(status, code, more); };

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, EMAIL = /^[^\s@"<>(),:;\\]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/, KEY = /^[^\p{Cc}\p{Cf}]{1,255}$/u;
const mailAddress = value => typeof value === "string" && value.length <= 254 && !value.includes("..")
  && /^[a-z0-9_+-][a-z0-9._+-]{0,63}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(value);
/** One line for a header, that says something. The portal has looked at every character of it. */
const line = value => typeof value === "string" && value.trim() !== "" && value.length <= 200 && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value);
export const READS = "mail.written-by@1", REPLY = "mail.reply@1", WRITE = "mail.write@1", HOMES = "mail.home@1", RECENT = "mail.recent@1";
/** How far back an agent reads, and how many letters each time. The person is told both. */
export const DAYS = 90, MOST = 10;
/** The list of what came these days, from anybody and without its text: since the beginning of today, of yesterday, or of six days ago, and how many letters. */
export const SINCE = { today: 0, yesterday: 1, week: 6 }, LISTED = 20;
/** `whole`, what somebody does in the page of the key, all of it together: the gateway stops waiting after 25 s, and they would read that it failed when it did not. */
const TIMES = { portal: 3000, connect: 10_000, read: 9000, leaving: 20_000, whole: 21_000 }, MINUTE = 60_000, PER_MINUTE = 20, AT_ONCE = 8, OF_ONE = 5, WAITING = 32, MANY = 200;
const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript", mjs: "text/javascript", css: "text/css" };
const FILES = ["page.html", "page.js", "page.css", "es.mjs"].map((name) => [name, TYPES[name.split(".").at(-1)], readFileSync(new URL(name, import.meta.url), "utf8")]);
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const part = (text) => JSON.parse(Buffer.from(text, "base64url"));

/** So many at a time. The rest wait in the order they came, and with too many waiting it says so. */
function gate(most, waiting) {
  let busy = 0;
  const line = [];
  return async (work) => {
    if (busy < most) busy++; else if (line.length >= waiting) throw new Failure("try_later"); else await new Promise((go) => line.push(go));
    try { return await work(); } finally { line.length ? line.shift()() : busy--; }
  };
}

/**
 * @param {{ application: string, path: string, issuer: string, jwk: object, credential: string, program: string, steps: string[], providers: object[], keep: object, base?: string, times?: object }} o
 *   `path`, the one of the application, without bars; `credential`, its own, to ask the portal; `program` and `steps`, what its manifest says; `providers`, who can have the mailboxes (providers.mjs)
 * @returns the function that answers each request, with `round()`, which looks at every connection
 */
export function mailOut({ application, path, issuer, jwk, credential, program, steps, providers, keep, base = "http://proxy:8081/internal/", times = {} }) {
  const { now } = keep, publicKey = createPublicKey({ format: "jwk", key: jwk }), authorization = "Bearer " + credential, wait = { ...TIMES, ...times };
  const files = new Map(FILES.map(([name, type, body]) => [name === "page.html" ? "" : name, { type, body: body.replace("{{application}}", application) }]));
  const known = new Map(providers.map((one) => [one.id, one]));
  /** A provider that the people may use now, or null. It is asked each time: whoever administers may have just taken it off. */
  const open = (id) => { const one = known.get(id); return one && keep.allowed(one) ? one : null; };
  /** One with a page of its own can be chosen when the company is registered there. */
  const choosable = (one) => open(one.id) !== null && (!one.page || keep.registration(one) !== null);
  const room = gate(AT_ONCE, WAITING), gates = new Map();
  /** A place for what the agents of one person ask. They never have them all: when a provider does not answer, the other people go on, and so does what this one sends. */
  async function roomOf(person, work) {
    const one = gates.get(person) ?? { pass: gate(OF_ONE, WAITING), uses: 0 };
    gates.set(person, one);
    one.uses++;
    try { return await one.pass(() => room(work)); } finally { if (--one.uses === 0) gates.delete(person); }
  }
  const used = new Map(), spent = new Map(), last = new Map(), hide = Buffer.from(hkdfSync("sha256", credential, Buffer.alloc(0), "oiksys.mail.v1 reference", 32));
  /** What is done to one mailbox goes one after another. */
  function inTurn(what, work) {
    const mine = (last.get(what) ?? Promise.resolve()).then(work, work), done = mine.catch(() => {});
    last.set(what, done);
    done.then(() => { if (last.get(what) === done) last.delete(what); });
    return mine;
  }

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
  async function portal(route, headers, body) {
    const response = await fetch(base + route, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { ...headers, ...(body ? { "content-type": "application/json" } : {}) }, signal: AbortSignal.timeout(wait.portal) }).catch(() => no(503, "unavailable"));
    if (!response.ok) {
      await response.body?.cancel();
      // With the pass of a person it is about them. With the credential of the application, it is that nobody could answer.
      no(...(headers["X-Oiksys-Identity"] && [401, 403, 404, 409].includes(response.status) ? [403, "forbidden"] : [503, "unavailable"]));
    }
    return response.json().catch(() => no(503, "unavailable"));
  }
  /** What the portal knows of a person now. An answer that is not whole is none. `email`: the address that they have proved there, or null. */
  async function person(id) {
    const said = await portal("permisos/v1/personas/" + id, { authorization });
    if (said?.user_id !== id || !["team", "client", null].includes(said.member_type) || !said.permisos || !(said.agents_generation === null || UUID.test(said.agents_generation))) no(503, "unavailable");
    return { generation: said.agents_generation, team: said.member_type === "team", may: said.member_type === "team" && said.permisos[application]?.leer === "*", sends: ["responder", "escribir"].some(action => said.permisos[application]?.[action] === "*"),
      administers: said.member_type === "team" && said.manage_people === true, email: said.member_type === "team" && typeof said.email === "string" ? said.email.toLowerCase() : null };
  }

  // ---- How a connection ends

  /** Writes down that a key may still work there, with the registration that it was given to. */
  const leave = (one, reason) => { const provider = known.get(one.provider); return keep.leave(one, reason, provider?.page ? keep.registration(provider, "read")?.client : null); };
  /**
   * Takes a connection away. Gives whether its key may still work there: nobody has said that it is of no use, and only its owner can change it.
   * What a provider gave with its page is ended there too, right after what is being done with that mailbox: then it is a promise, that never fails. Whoever has the mailbox in turn does not wait for it inside.
   * `again`: the account that has just said yes there. If it is the same one, ending what it gave before would end that too, and nobody else has it.
   */
  function end(one, reason, by = null, again = null) {
    const page = known.get(one.provider)?.page, ours = one.does === "read" && !(page && again && isSame(one, again)), key = ours && page ? keep.keyOf(one) : null;
    // One that was refused may go on there for something else: its provider is asked too.
    const works = ours && (one.state === "connected" || key !== null), left = works ? leave(one, reason) : null;
    keep.remove(one, reason === "disconnected" ? null : reason);
    keep.note(by, one.address, "disconnected", reason);
    return key ? endThere(one, key, left) : works;
  }
  const endThere = ({ provider, address, signed }, key, left) => inTurn(turnOf({ provider, address, signed }), async () => {
    try {
      // They have connected it again meanwhile, or are doing it: the provider would end that one too, so the line stays.
      if (pages.comes({ provider, address, signed }) || keep.connections().some((one) => isSame(one, { provider, address, signed }))) return true;
      if (!await known.get(provider).page.end({ key, signal: AbortSignal.timeout(wait.connect) })) return true;
      keep.unleave(left);
      return false;
    } catch { return true; }
  });
  let telling = Promise.resolve();
  /** The portal deletes what was prepared from each mailbox that is not connected any more, however it ended. What it cannot do now, or is leaving at this moment, is asked for again: in a while, and at each round. */
  const tell = () => telling = telling.then(async () => {
    for (const { n, person: person_id, address, at, by_others } of keep.gone()) try {
      // Whoever did not do it finds in Inicio that a letter was waiting, without a word of it. The others have just read what goes with it.
      // Until now and not until it ended, if they have not connected it again: an agent could still be preparing one at that moment.
      const { left } = await portal("proposals/v1/mail-gone", { authorization }, { person_id, address, at: keep.own(person_id)?.address === address ? at : now(), ...(by_others ? { told: false } : {}) });
      if (left === 0) keep.told(n); else setTimeout(tell, wait.leaving).unref();
    } catch { /* it is still written down */ }
  }).catch(() => {});
  /** The own mailbox of a person, once it is known that nothing has ended since they connected it. */
  function alive(id, generation) {
    const one = keep.own(id);
    if (one && one.generation !== generation) { end(one, "access_ended"); return null; }
    return one;
  }
  /** Looks at everybody. The portal has to give a whole answer: with any other, nothing is erased, and nothing opens either. */
  async function round() {
    for (const { id } of keep.connections()) await inTurn(keep.connection(id)?.address, async () => {
      const one = keep.connection(id), said = one?.person ? await person(one.person).catch(() => null) : null;
      if (!one || one.person && !said || !keep.connection(id)) return;
      if (said && one.generation !== said.generation) end(one, "access_ended");
      else if (said && (!said.may || one.does === "send" && !said.sends)) end(one, "no_permission");
      else if (one.until <= now()) end(one, "a_year");
      // A cut while it was being taken off. One that is not in this version is only not used: nobody has said that it ends.
      else if (known.has(one.provider) && !open(one.provider)) end(one, "provider_off");
    });
    await tell();
    keep.tidy();
    keep.rounded();
  }

  // ---- What an agent reads

  /** A reference that says nothing to whoever has it, and is of no use to anybody else. */
  function referenceOf(who, one, ref) {
    const nonce = randomBytes(12), cipher = createCipheriv("aes-256-gcm", hide, nonce).setAAD(Buffer.from(who)), body = Buffer.concat([cipher.update(JSON.stringify([one.id, ref])), cipher.final()]);
    return Buffer.concat([nonce, cipher.getAuthTag(), body]).toString("base64url");
  }
  function refersTo(who, reference) {
    try {
      const bytes = Buffer.from(reference, "base64url"), decipher = createDecipheriv("aes-256-gcm", hide, bytes.subarray(0, 12)).setAAD(Buffer.from(who)).setAuthTag(bytes.subarray(12, 28));
      const [id, ref] = JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]));
      return { id, ref };
    } catch { throw new Failure("gone"); }
  }
  /** Whether its person has answered a letter already: from here, with its day, or with another program, which marks it in the mailbox. */
  const markOf = (one, { at, message, from }) => createHmac("sha256", hide).update(JSON.stringify(["answered", one.address, at, message, from.address])).digest("hex");
  function answerTo(who, one, letter) {
    const sent = letter.message ? keep.answered(who, markOf(one, letter)) : null;
    // Null, of a letter in a list: its provider did not say enough to know.
    return sent ? { answered: sent.result === "accepted" ? "sent" : "maybe", answered_at: day(sent.at) } : { answered: letter.answered ? "outside" : letter.answered === null ? "unknown" : null, answered_at: null };
  }
  /** When a day began, so many days ago, in the time zone of the company, which the installer gives to this container. */
  const dayStarts = (ago) => { const at = new Date(now()); return new Date(at.getFullYear(), at.getMonth(), at.getDate() - ago).getTime(); };
  /** Who asks and what, from the portal and while the call goes on: neither the application nor the agent can say another thing. */
  async function live(pass, query = "") {
    const me = await portal("identity/v1/me" + query, { "X-Oiksys-Identity": pass.token });
    if (me?.user?.id !== pass.sub || me.user.member_type !== "team" || me.authorization_version !== pass.authorization_version || !UUID.test(me.agents_generation) || pass.exp * 1000 <= now()) no(403, "forbidden");
    return me;
  }
  /** Which mailboxes a person may read now: their own, and the shared ones that they were given. */
  function readable(id, generation) {
    const own = alive(id, generation);
    return [...own ? [own] : [], ...keep.shared(id).filter(({ given }) => given === generation)];
  }
  /** What an agent hears of whoever has no mailbox: that they had one that ended, or that they have never connected it. */
  const without = (id) => (keep.lost(id) ? "reconnect" : "not_connected");
  /** How the company is registered in a provider with a page of its own. The others have none. */
  const registrationOf = (provider, what) => { if (!provider.page) return undefined; const one = pages.registrationOf(provider, what); if (!one) throw new Failure("registration_expired"); return one; };
  /**
   * For a provider that gives another key each time that one is renewed. `work` gets the one that is kept then, one at a time for each connection, and `write`, that puts the new one on the disk before
   * anybody has what came with it: cut in the middle, there is always one that opens. `same`, whether the connection is still the one that it was.
   */
  const renewing = (one, same) => (work) => inTurn("key " + one.id, async () => {
    const lost = () => { throw new Failure("unreachable"); };
    if (!same()) lost();
    const kept = keep.keyOf(one);
    if (kept === null) throw new Failure("reconnect");
    const said = await work(kept, (key) => { if (!same()) lost(); keep.renewed(one, key); });
    if (!same()) lost();
    return said;
  });
  /** Opens a mailbox for `work`. What was read is given only if it is still connected in the same way at the end. */
  async function inside(one, time, signal, work) {
    const provider = open(one.provider);
    if (!provider || one.state !== "connected" || one.until <= now()) throw new Failure("reconnect");
    const key = keep.keyOf(one);
    if (key === null) throw new Failure("reconnect");
    const same = () => { const current = keep.connection(one.id); return open(one.provider) === provider && current?.state === "connected" && current.since === one.since && current.mailbox === one.mailbox; };
    try {
      const said = await provider.open({ account: one.address, key, time, signal, has: holds(key, keep.secrets(one)), may: same, renewing: renewing(one, same), registration: registrationOf(provider, "read") }, work);
      if (!same()) throw new Failure("reconnect");
      pages.heard(one, null);
      return said;
    } catch (error) {
      pages.heard(one, error.code, error.alone, error.asks);
      // One refusal and no more: insisting can lock the account of the person there.
      if (error.code === "reconnect" && same()) { keep.refused(one); keep.note(null, one.address, "refused"); }
      throw error instanceof Failure ? error : new Failure("unreachable");
    }
  }
  function charge(id) {
    const at = now(), recent = (spent.get(id) ?? []).filter((one) => at - one < MINUTE);
    for (const [one, times] of spent) if (at - times.at(-1) >= MINUTE) spent.delete(one);
    if (recent.length >= PER_MINUTE) throw new Failure("try_later");
    spent.set(id, [...recent, at]);
  }
  function once(pass) {
    for (const [one, until] of used) if (until <= now()) used.delete(one);
    if (!UUID.test(pass.jti) || used.has(pass.jti)) no(403, "forbidden");
    used.set(pass.jti, pass.exp * 1000);
  }
  /** One client's last letters in this person's own mailbox. A browser pass may be reused, an agent pass is for one live read only. */
  async function recent(req, closed) {
    const pass = passOf(req, application), id = pass.sub, began = performance.now(), agent = pass.canal === "agent";
    const client = /^\/recent\?client=(cl_[0-9a-hjkmnp-tv-z]{26})$/.exec(req.url)?.[1];
    if (["herramienta", "intento", "approval", "membership_check"].some(key => Object.hasOwn(pass, key))) no(403, "forbidden");
    if (agent) {
      if (pass.operation !== RECENT || !UUID.test(pass.connection_id) || req.url !== "/recent") no(403, "forbidden");
      once(pass);
    } else if (pass.canal !== undefined || pass.operation !== undefined || !client) no(403, "forbidden");
    const query = agent ? "" : "?client=" + client, me = await live(pass, query), target = me.clientes?.[0]?.id;
    if (!target || me.clientes.length !== 1 || !agent && target !== client || !Array.isArray(me.contacts)) no(403, "forbidden");
    const one = keep.own(id), empty = status => ({ client: target, status, letters: [] });
    if (!one) return empty(without(id));
    if (one.generation !== me.agents_generation) return empty("reconnect");
    if (!me.contacts.length) return empty("complete");
    let result;
    try {
      charge(id);
      const { letters, complete } = await roomOf(id, () => inside(one, Math.max(1, Math.round(wait.read - (performance.now() - began))), closed,
        ({ recent }) => recent({ contacts: me.contacts, since: dayStarts(WEEKS * 7 - 1), now: now() })));
      const provider = known.get(one.provider);
      result = { client: target, status: complete ? "complete" : "incomplete", letters: letters.map(({ open, ...row }) => {
        const href = open ?? provider.web;
        return { ...row, opens: href ? { href, exact: Boolean(open), program: provider.name } : null };
      }) };
    } catch (error) { result = empty(error instanceof Failure ? error.code : "unreachable"); }
    const after = await live(pass, query);
    if (after.agents_generation !== me.agents_generation || after.clientes?.[0]?.id !== target || JSON.stringify(after.contacts) !== JSON.stringify(me.contacts)) no(403, "forbidden");
    const still = keep.own(id);
    if (still?.id !== one.id || still.since !== one.since || still.generation !== one.generation) return empty("reconnect");
    return result;
  }
  async function letters(req, closed) {
    const pass = passOf(req, application), id = pass.sub, began = performance.now(), left = () => Math.max(1, Math.round(wait.read - (performance.now() - began)));
    if (pass.canal !== "agent" || pass.operation !== READS || !UUID.test(pass.connection_id) || !UUID.test(pass.jti) || pass.herramienta !== undefined || pass.intento !== undefined) no(403, "forbidden");
    // One pass reads once.
    once(pass);
    // With `who`, what somebody wrote, with its text. Without it, what came since a day, from anybody. With the two, what that one wrote since then.
    const me = await live(pass), { who, since } = me.input ?? {}, from = since === undefined ? null : typeof since === "string" && Object.hasOwn(SINCE, since) ? dayStarts(SINCE[since]) : no(403, "forbidden"), most = who === undefined ? LISTED : MOST;
    if (who === undefined ? from === null : typeof who !== "string" || !who.trim()) no(403, "forbidden");
    const boxes = readable(id, me.agents_generation);
    if (!boxes.length) return { status: without(id), letters: [] };
    try { charge(id); } catch ({ code }) { return { status: code, letters: [] }; }
    const said = await Promise.all(boxes.map((one) => roomOf(id, () => inside(one, left(), closed, async ({ search, read, list }) => {
      const given = (letter) => { const { message, ...rest } = letter; return { ...rest, ref: referenceOf(id, one, letter.ref), mailbox: one.address, ...answerTo(id, one, letter) }; };
      if (who === undefined) { const { letters: all, complete } = await list({ since: from, most }); return { found: all.map(given), whole: complete }; }
      const { refs, complete } = await search({ who, days: from === null ? DAYS : Math.ceil((now() - from) / 86400_000) + 1, most }), found = [];
      let whole = complete;
      for (const ref of refs) {
        // Somebody took it away meanwhile: it is no longer there to be read, and the rest is.
        const letter = await read(ref).catch((error) => { if (error.code !== "gone") throw error; whole = false; return null; });
        if (letter && (from === null || Date.parse(letter.at) >= from)) found.push(given(letter));
      }
      return { found, whole };
    })).catch((error) => ({ failure: error instanceof Failure ? error.code : "unreachable" }))));
    // Between the letters and whoever asked for them, everything is asked again.
    const after = await live(pass), still = new Set(readable(id, after.agents_generation).map((one) => one.id));
    const fine = said.filter(({ failure }, n) => !failure && still.has(boxes[n].id)), all = fine.flatMap(({ found }) => found).sort((a, b) => b.at.localeCompare(a.at));
    if (!fine.length) return { status: said.find(({ failure }) => failure)?.failure ?? "reconnect", letters: [] };
    return { status: fine.length === said.length && !keep.lost(id) && all.length <= most && fine.every(({ whole }) => whole) ? "complete" : "incomplete", letters: all.slice(0, most) };
  }

  // ---- What a person sends. Neither an address nor the contents of a letter are ever inputs of the agent.
  /** The connection to send from this mailbox, if it is good now. */
  function sendingFrom(who, one, generation) {
    const outgoing = keep.sending(who);
    return open(one.provider)?.send && outgoing?.mailbox === one.mailbox && outgoing.provider === one.provider && outgoing.generation === generation && shown(outgoing).state === "connected" ? outgoing : null;
  }
  /** A provider that writes the name of whoever sends by itself: nobody is told before their yes that it will be the one of here. The others say nothing. */
  const naming = ({ provider }) => (known.get(provider)?.names ? { own_name: true } : {});
  async function original(pass, generation, reference, closed, wrong = "cannot_reply") {
    const { id, ref } = refersTo(pass.sub, reference), one = alive(pass.sub, generation);
    if (!one && keep.lost(pass.sub)) throw new Failure("reconnect");
    if (!one || id !== one.id) no(404, "not_found");
    const letter = await room(() => inside(one, wait.read, closed, box => box.read(ref, true)));
    if (letter.secret || !letter.thread || !mailAddress(letter.from.address) || !mailAddress(one.address)
      || Date.parse(letter.at) < now() - DAYS * 86400_000) no(409, wrong);
    const { subject, sender_check: check, thread } = letter;
    const visible = { from: one.address, to: letter.from.address, subject: /^re:/i.test(subject) ? subject : "Re:" + (subject ? " " + subject : ""), check };
    // A stable identity for two different opaque references to the same letter. Message-ID alone is not unique.
    const stamp = createHmac("sha256", hide).update(JSON.stringify([id, ref, letter.at, thread, visible])).digest("hex");
    // IMAP INTERNALDATE, already bound by the stamp. Never trust a Date header or the agent's clock.
    return { one, thread, letter, preview: { ...visible, received_at: letter.at, ...answerTo(pass.sub, one, letter), ...naming(one), stamp, send: sendingFrom(pass.sub, one, generation)?.id ?? null } };
  }
  /** A letter that is not an answer. Its address comes from the portal, that has it in the card of a client, or from the letter that somebody wrote. */
  async function first(pass, generation, { to = null, ref = null }, closed) {
    let one, from = { name: null, check: null, received_at: null };
    if (ref !== null) {
      const { one: box, letter, preview } = await original(pass, generation, ref, closed, "cannot_write");
      [one, to, from] = [box, preview.to, { name: letter.from.name || null, check: preview.check, received_at: preview.received_at }];
    } else {
      one = alive(pass.sub, generation);
      if (!one) no(409, without(pass.sub));
      if (shown(one).state !== "connected") throw new Failure("reconnect");
      if (!mailAddress(to) || !mailAddress(one.address)) no(409, "cannot_write");
    }
    const visible = { from: one.address, to, ...from };
    return { one, preview: { ...visible, ...naming(one), stamp: createHmac("sha256", hide).update(JSON.stringify(["first", one.id, visible])).digest("hex"), send: sendingFrom(pass.sub, one, generation)?.id ?? null } };
  }
  /** What a provider asked before sending a letter, until its person answers it: once, and for that letter from that connection. It is not on the disk: after a restart it is over. */
  const questions = unanswered({ most: MANY, now });
  // Once an outside submission is possible, an interrupted request can only look up its receipt.
  function result(pass) {
    const status = keep.outcome(pass.approved_part, pass.sub);
    return { done: true, items: [status === "accepted" ? "done" : status ?? "none"], status };
  }
  async function submit(pass, me, closed) {
    const { approval, agents_generation: generation } = me, part = pass.approved_part;
    if (approval?.id !== pass.approval || approval.part !== part || approval.operation !== pass.operation || approval.client !== null
      || approval.seal?.length !== 1 || !providers.some(({ send }) => send)) no(403, "forbidden");
    const [seal] = approval.seal;
    if (!seal?.send || typeof seal.text !== "string" || !seal.text.trim() || seal.text.length > 2048) no(403, "forbidden");
    if (keep.outcome(part, pass.sub)) return result(pass);
    const answers = pass.operation === REPLY, subject = answers ? null : seal.subject;
    if (!answers && !line(subject)) no(403, "forbidden");
    // Re-read the original after the yes. Only the server determines where it goes: of a contact, the portal gives the address that was read, and only while it is still that.
    const { one, thread, letter, preview } = answers ? await original(pass, generation, seal.ref, closed) : await first(pass, generation, seal.ref ? { ref: seal.ref } : { to: seal.to }, closed);
    // The yes was given to what was read. If the letter has been answered since, that was not there. A draft from before this was said has no word of it.
    const unseen = now_ => answers && ["answered", "answered_at"].some(name => now_[name] !== (seal[name] ?? null));
    if (!preview.send || Object.keys(preview).some(name => !name.startsWith("answered") && preview[name] !== seal[name])) no(409, "changed");
    if (unseen(preview)) no(409, "answered");
    const provider = open(one.provider) ?? no(409, "changed");
    const same = () => {
      const current = keep.own(pass.sub), outgoing = keep.sending(pass.sub);
      if (current?.id !== one.id || current.generation !== generation || shown(current).state !== "connected"
        || outgoing?.id !== preview.send || outgoing.mailbox !== one.mailbox || outgoing.generation !== generation || shown(outgoing).state !== "connected") no(409, "changed");
      return outgoing;
    };
    const outgoing = same(), { answer = null } = seal, before = questions.get(part);
    questions.delete(part);
    if (answer && !(before?.id === answer.question && before.outgoing === outgoing.id && before.choices.some(({ id }) => id === answer.choice))) no(409, "question_over");
    // Neither the key to send nor the one to read: they are not the same one where the provider gives one for each thing.
    const key = keep.keyOf(outgoing), has = key && holds(key, [keep.keyOf(one), ...keep.secrets()].filter(Boolean)), messageId = "<" + part + "@" + one.address.split("@")[1] + ">";
    if (!key || has(seal.text) || subject && has(subject)) no(409, answers ? "cannot_reply" : "has_key");
    let claimed = false;
    /** Two different answers to one letter go one after the other: if the first one did not leave, the second one does not find it. */
    const sendInTurn = (work) => {
      const send = async () => {
        try {
          const said = await room(work);
          // It asks first: nothing has left.
          if (claimed && said?.question) keep.release(part);
          return said;
        } catch (error) {
          // The provider says that it did nothing: only it can take the receipt back, and only the one of this call. The same yes may be asked for twice.
          if (claimed && error.undone === true) keep.release(part);
          throw error;
        }
      };
      return answers ? inTurn("letter " + markOf(one, letter), send) : send();
    };
    try {
      const may = () => { try { return Boolean(same()); } catch { return false; } };
      const asked = await sendInTurn(() => provider.send({ account: one.address, signed: outgoing.signed, key, time: wait.read, signal: closed, may, renewing: renewing(outgoing, may), registration: registrationOf(provider, "send"), message: { from: preview.from, name: typeof approval.name === "string" ? approval.name : null, to: preview.to, subject: subject ?? preview.subject, thread, messageId, text: seal.text }, answer: answer && { again: before.again, choice: answer.choice },
        beforeData: async () => {
          const fresh = await live(pass);
          if (fresh.agents_generation !== generation || JSON.stringify(fresh.approval) !== JSON.stringify(approval) || closed.aborted) no(403, "forbidden");
          same();
          // From here to the receipt there is no wait: of two answers to the same letter, the second finds the first.
          if (answers && unseen(answerTo(pass.sub, one, letter))) no(409, "answered");
          if (!keep.claim(part, pass.sub, messageId, answers ? markOf(one, letter) : null)) no(409, "already_asked");
          claimed = true;
        } }));
      if (asked?.question) {
        // Its person reads it in Inicio, beside the letter.
        pages.heard(outgoing, null);
        const id = randomUUID(), { title, text, choices } = asked.question, read = legible(asked.question);
        // As in a letter: what opens something is not given to anybody.
        if (!read.choices.length || [title, text, ...choices.map(({ label }) => label)].some((one) => typeof one === "string" && has(one))) no(409, "unavailable");
        questions.set(part, { id, outgoing: outgoing.id, again: asked.again, choices: read.choices });
        return { done: false, items: ["none"], status: null, question: { id, from: provider.name, ...read } };
      }
      keep.accepted(part);
      if (answer) keep.lasts(one, before.choices.find(({ id }) => id === answer.choice));
      pages.heard(outgoing, null);
    } catch (error) {
      if (error.code === "registration_expired") pages.heard(outgoing, error.code, error.alone);
      // After the claim only the receipt can speak, even if nobody heard the final SMTP answer.
      if (keep.outcome(part, pass.sub)) return result(pass);
      if (error.code === "reconnect" && keep.sending(pass.sub)?.id === outgoing.id) keep.refused(outgoing);
      if (error instanceof Refused) throw error;
      // It was disconnected, or its provider taken off, while it waited: the key did not leave.
      if (!["reconnect", "address_refused", "denied"].includes(error.code)) same();
      no(409, ["reconnect", "address_refused", "denied"].includes(error.code) ? error.code : "unavailable");
    }
    return result(pass);
  }
  /** What an agent prepares and its person sends: the answer to a letter, or a new one. The operation is the one of the pass. */
  async function letter(req, closed) {
    const pass = passOf(req, application);
    if (![REPLY, WRITE].includes(pass.operation) || !UUID.test(pass.connection_id) || pass.herramienta !== undefined || pass.intento !== undefined) no(403, "forbidden");
    const approved = pass.canal === "approved" && UUID.test(pass.approval) && UUID.test(pass.approved_part);
    if (req.method === "GET" && approved) return result(pass);
    if (req.method !== "POST" || !approved && pass.canal !== "agent") no(403, "forbidden");
    once(pass);
    const me = await live(pass);
    try {
      if (approved) return await submit(pass, me, closed);
      charge(pass.sub);
      const { one, preview } = pass.operation === REPLY ? await original(pass, me.agents_generation, me.input?.ref, closed) : await first(pass, me.agents_generation, me.input ?? {}, closed);
      const after = await live(pass);
      if (alive(pass.sub, after.agents_generation)?.id !== one.id) no(404, "not_found");
      return preview;
    } catch (error) {
      if (!(error instanceof Failure)) throw error;
      if (error.code === "gone") no(404, "not_found");
      no(409, error.code);
    }
  }

  // ---- The page of the key

  async function bodyOf(req, most = 4096) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) { if ((size += chunk.length) > most) no(413, "too_large"); chunks.push(chunk); }
    try { const body = JSON.parse(Buffer.concat(chunks)); if (body && typeof body === "object" && !Array.isArray(body)) return body; } catch { /* the same as a body of another shape */ }
    return no(422, "invalid_request");
  }
  const day = (at) => (at ? new Date(at).toISOString() : null);
  // A year is long: whoever has less than a month is told.
  const shown = (one) => ({ address: one?.address ?? null, state: !one ? "not_connected" : one.state === "refused" || one.until <= now() || !open(one.provider) || keep.keyOf(one) === null ? "reconnect" : "connected", since: day(one?.since), until: day(one?.until) });
  /** Who else has the address of this person connected, `person` or `company`, when they have proved to the portal that it is theirs. Nobody else tells them. */
  function takenFrom(pass, email) {
    const box = email && keep.named(email), one = box && keep.connections().find(({ mailbox, does }) => mailbox === box.id && does === "read");
    return one && one.person !== pass.sub && !keep.readers(box.id).some(({ person: who }) => who === pass.sub) ? { address: box.address, by: one.shared ? "company" : "person" } : null;
  }
  /** The mailbox that they had, when it ended and why, if it was not them. */
  const lostBy = (one) => one && { address: one.address, at: day(one.at), why: one.why, provider: known.get(one.provider)?.name ?? null, offered: known.has(one.provider) && choosable(known.get(one.provider)) };
  /** The answers that they gave to its questions and that it keeps, for how many days and where they take them back. */
  const savedOf = (one) => { const { saved } = known.get(one.provider), all = saved ? keep.lasting(one, saved.days) : []; return all.length ? { saved: { ...saved, answers: all.map(({ label, at }) => ({ label, at: day(at) })) } } : {}; };
  /** What a person reads of a provider before they give it a key: its name, the servers where the key goes and who makes sure that it only reads. */
  const named = (one) => ({ id: one.id, name: one.name, servers: one.servers, limit: one.limit, stamp: stampOf(one), ...(one.page ? { page: true, ...(one.page.apart ? { apart: true } : {}) } : {}) });
  /** Whether it can be sent from there now. Where the company is registered once for each thing, only with the one to send. */
  const canSend = (provider) => Boolean(provider?.send) && (!provider.page?.apart || keep.registration(provider, "send") !== null);
  const about = (pass, { generation, sends, email }, administers, own = alive(pass.sub, generation)) => ({ schema_version: "oiksys.mail.v1", ...shown(own), suggested: email, program, steps, days: DAYS, administers, taken: takenFrom(pass, email), lost: lostBy(own ? null : keep.lost(pass.sub)),
    // The one of a connection is said also when it is not among the ones that can be chosen now.
    provider: own ? { id: own.provider, name: known.get(own.provider)?.name ?? null, ...(known.get(own.provider)?.page ? { page: true, ...(known.get(own.provider).page.apart ? { apart: true } : {}), asks: pages.asks(own), stopped: pages.stopped(own), ...savedOf(own) } : {}) } : null, providers: providers.filter(choosable).map(named),
    send: !(own ? canSend(open(own.provider)) : providers.some(({ send }) => send)) ? "unavailable" : !sends ? "not_allowed" : shown(keep.sending(pass.sub)).state,
    shared: keep.shared(pass.sub).filter(({ given }) => given === generation).map((one) => ({ address: one.address, state: shown(one).state })) });

  function addressOf(value) {
    const address = String(value ?? "").trim().toLowerCase();
    return EMAIL.test(address) && address.length <= 254 ? address : no(422, "invalid_address");
  }
  /**
   * The time that is left of what somebody has just asked for in the page: `left(most)`, for something outside, and after it the portal still has to be asked. `left.of(work)`, whether a key still works,
   * if it is known in that time. If not, it may: whoever is ending it goes on, and the line of it is taken away then.
   */
  function clock() {
    const began = performance.now(), rest = () => Math.max(1, Math.round(wait.whole - (performance.now() - began)));
    return Object.assign((most) => Math.max(1, Math.min(most, rest() - wait.portal)), { of: async (work) => {
      let timer;
      try { return await Promise.race([work, new Promise((go) => { timer = setTimeout(go, rest(), true); })]); } finally { clearTimeout(timer); }
    } });
  }
  const refusing = (by, address) => (status, code) => { keep.note(by, address, "refused_on_arrival", code); no(status, code); };
  /** Connects a mailbox to be read, with a key that has just arrived. `shared`: it is of the company, and not of whoever connects it. Gives `works`, whether the one before may still work there, which may have to be waited for. */
  async function connect({ body, by, shared, left }) {
    // The one that they chose by its name, and no other: without a choice nothing goes anywhere, not even with only one to choose. If its name or its servers
    // are not the ones that the page showed them, they have not read where their key would go.
    const provider = typeof body.provider === "string" && open(body.provider) || no(409, "choose_provider");
    if (body.stamp !== stampOf(provider)) no(409, "choose_provider");
    // One with a page of its own takes no key from here.
    if (provider.page) no(409, "choose_provider");
    const address = addressOf(body.address), key = typeof body.key === "string" ? provider.tidy(body.key.trim()) : "", refuse = refusing(by, address);
    if (!KEY.test(key)) no(422, "key_refused");
    return inTurn(address, async () => {
      let said;
      // Once, and with no other try: a wrong key insisted on can lock the mailbox.
      try { said = await room(() => provider.connect({ account: address, key, time: left(wait.connect), may: () => open(provider.id) === provider })); }
      catch ({ code }) { refuse(...(open(provider.id) !== provider ? [409, "choose_provider"] : code === "reconnect" ? [422, "key_refused"] : code === "not_allowed" ? [409, "not_allowed"] : [503, code === "try_later" ? "try_later" : "outside_unavailable"])); }
      if (said.account.toLowerCase() !== address) refuse(409, "another_account");
      return settle({ provider, address, key, by, shared });
    });
  }
  /** Keeps a key that opens this mailbox. `signed`, how the provider knows its account; `still`, looks at what else could have changed while it was outside. */
  async function settle({ provider, address, key, by, shared, signed = null, still = () => {} }) {
    const refuse = refusing(by, address);
    // It has taken a while outside: whoever left meanwhile is not connected.
    const { may, generation, email, administers } = await person(by);
    if (!may || shared && !administers) no(403, "forbidden");
    // From here to the end there is no wait: of two people with the same mailbox, one of them finds it taken, and nobody connects with what has just been taken off.
    if (open(provider.id) !== provider) refuse(409, "choose_provider");
    still(generation);
    const own = shared ? null : alive(by, generation), found = keep.named(address), account = { provider: provider.id, address, signed }, here = shared ? keep.connections().find((each) => each.mailbox === found?.id && each.shared) : own?.address === address ? own : null;
    // Another provider, or whoever knew the key, let somebody else in with the address of this person. They have proved to the portal that it is theirs, and their key opens it: it is theirs again.
    const theirs = !here && !shared && !found?.shared && address === email ? keep.connections().find((each) => each.mailbox === found?.id && each.does === "read") : null;
    if (theirs) end(theirs, "taken_back", by, account);
    else if (found && (Boolean(found.shared) !== shared || !shared && !here)) refuse(409, "account_taken");
    // The same address with another provider is another connection: nothing of the one before goes on in it.
    const one = here?.provider === provider.id ? here : null, before = here ?? own, old = before && before.state === "connected" ? keep.keyOf(before) : null;
    if (one && old === key) return { works: false };
    // Of what a provider gave with its page, the new one takes the place of the one before of that account, that nobody else has, also if its address is another now. The one of another account is ended there.
    const ends = Boolean(before && known.get(before.provider)?.page), left = old !== null && !(ends && isSame(before, account)) ? leave(before, "replaced") : null;
    if (before && !one) keep.remove(before);
    if (one) keep.replace(one, key, signed); else keep.connect({ address, provider: provider.id, shared, person: shared ? null : by, generation: shared ? null : generation, key, kind: provider.key, signed });
    keep.note(by, address, "connected", provider.id === OWN ? null : provider.id);
    return { works: left !== null && ends ? endThere(before, old, left) : left !== null };
  }
  const pages = ownPages({ keep, open, back: `${issuer}/${path}/_key/return`, wait, days: DAYS, room, inTurn, person, alive, stateOf: (one) => shown(one).state, addressOf, settle, end, no });
  /** The mailboxes of the company: whoever administers connects them and says who reads each one. */
  async function shared(req, by, left, [id, what, whom, ...rest]) {
    const connected = (box) => keep.connections().find((one) => one.mailbox === box.id);
    const list = () => ({ mailboxes: keep.mailboxes().map((box) => ({ id: box.id, ...shown(connected(box)), address: box.address, provider: connected(box)?.provider ?? null, ...(connected(box) && pages.asks(connected(box)) ? { asks: true } : {}), readers: keep.readers(box.id).map((one) => one.person) })),
      left: keep.left().map(({ n, person: whose, email, provider, reason, at }) => ({ id: n, user_id: whose, address: email, provider: known.get(provider)?.name ?? null, reason, at: day(at) })) });
    if (id === "left") {
      const one = whom === undefined && keep.left().find(({ n }) => String(n) === what) || no(404, "not_found");
      if (req.method !== "DELETE") no(405, "method_not_allowed");
      keep.settled(one.n);
      keep.note(by, one.email, "settled");
      return list();
    }
    if (id === undefined) {
      if (req.method === "GET") return list();
      if (req.method !== "PUT") no(405, "method_not_allowed");
      const { works } = await connect({ body: await bodyOf(req), by, shared: true, left }), still_works = await left.of(works);
      return { ...list(), still_works };
    }
    const box = keep.mailboxes().find((one) => one.id === id) ?? no(404, "not_found");
    if (what === undefined && req.method === "DELETE") {
      const { works } = await inTurn(box.address, async () => { const one = connected(box), works = one ? end(one, "cut", by) : false; keep.forget(id); return { works }; }), still_works = await left.of(works);
      return { ...list(), still_works };
    }
    // The question of a provider about this mailbox is for whoever signed in with it.
    if (what === "question" && whom === undefined) return pages.question(connected(box) ?? no(409, "not_connected"), await answered(req));
    if (what !== "readers" || !UUID.test(whom ?? "") || rest.length) no(404, "not_found");
    if (!["PUT", "DELETE"].includes(req.method)) no(405, "method_not_allowed");
    if (req.method === "PUT") {
      const { team, generation } = await person(whom);
      if (!team || !generation) no(404, "not_found");
      keep.allow(id, whom, generation);
    } else keep.forbid(id, whom);
    keep.note(by, box.address, req.method === "PUT" ? "reader" : "no_reader", whom);
    return list();
  }
  /** Which providers the people may choose. Whoever administers says it by their names. The servers come with the release, or whoever installed accepted them. */
  async function choice(req, method, by, [id, ...rest]) {
    const of = (one) => keep.connections().filter(({ provider, does }) => provider === one.id && does === "read");
    if (id !== undefined || method !== "GET") {
      const one = known.get(id);
      if (one?.page && rest.length === 1 && rest[0] === "registration") {
        if (method !== "PUT") no(405, "method_not_allowed");
        await pages.register(by, one, await bodyOf(req));
        return choice(req, "GET", by, []);
      }
      if (!one || rest.length) no(404, "not_found");
      if (!["PUT", "DELETE"].includes(method)) no(405, "method_not_allowed");
      const those = method === "DELETE" ? of(one) : [];
      keep.decide(one.id, method === "PUT", by);
      if (method === "DELETE") pages.off(one.id);
      keep.note(by, one.name, method === "PUT" ? "provider_on" : "provider_off");
      // From here on none of them opens. Their keys are deleted one by one, each one after what is being done with it.
      // Also if somebody turns it on again meanwhile: only what was connected after that stays.
      for (const { id: which, since, address } of those) await inTurn(address, async () => { const now_ = keep.connection(which); if (now_?.since === since) end(now_, "provider_off", by); });
    }
    return { providers: providers.map((one) => ({ ...named(one), allowed: keep.allowed(one), connected: of(one).length, ...(one.page ? { registration: pages.registered(one), wants: one.page.wants } : {}) })), return_address: pages.back };
  }
  /** What somebody answers to a question of a provider, or null when they only ask for it. */
  async function answered(req) {
    if (req.method === "GET") return null;
    if (req.method !== "PUT") no(405, "method_not_allowed");
    const { question, choice: chosen } = await bodyOf(req);
    return { question, choice: chosen };
  }
  // Check the existing key separately for submission. The person cannot supply an account, host or key here.
  async function sending(by, generation, method, left) {
    const own = alive(by, generation);
    if (!own) no(409, "not_connected");
    return inTurn(own.address, async () => {
      if (keep.own(by)?.id !== own.id) no(409, "not_connected");
      if (method === "DELETE") {
        keep.disable(by);
        keep.note(by, own.address, "sending_off");
        return;
      }
      if (method !== "PUT") no(405, "method_not_allowed");
      if (shown(own).state !== "connected" || !mailAddress(own.address)) no(409, "not_connected");
      const prior = keep.sending(by), { send } = open(own.provider) ?? no(409, "not_connected");
      if (!send) no(403, "forbidden");
      if (shown(prior).state === "connected") return;
      // What was allowed in the page of the provider is to read. To send, they say yes there again.
      if (known.get(own.provider).page) no(409, "choose_provider");
      const key = keep.keyOf(own), may = () => keep.own(by)?.id === own.id && shown(own).state === "connected";
      try { await room(() => send({ account: own.address, key, time: left(wait.connect), may })); }
      catch (error) { no(409, !may() ? "not_connected" : error.code === "reconnect" ? "send_refused" : "outside_unavailable"); }
      const current = await person(by);
      if (!current.may || !current.sends || current.generation !== generation || keep.own(by)?.id !== own.id || shown(own).state !== "connected") no(403, "forbidden");
      keep.disable(by);
      keep.enable(own, key);
      keep.note(by, own.address, "sending_on");
    });
  }
  async function keyPage(req, route) {
    const pass = passOf(req, "clave:" + application), by = pass.sub, api = `/api/${path}/_key/`, page = `/${path}/_key/`;
    if (["canal", "herramienta", "intento", "approval", "membership_check"].some((claim) => Object.hasOwn(pass, claim))) no(403, "forbidden");
    const left = clock();
    if (route.startsWith(page)) {
      // Whoever comes back from a provider finds the same page, that ends what it began.
      const name = route.slice(page.length), file = name === "open" ? null : files.get(name === "return" ? "" : name) ?? no(404, "not_found");
      if (!["GET", "HEAD"].includes(req.method)) no(405, "method_not_allowed");
      // Where this person reads their mail: the page of their provider if it is one of the release, and otherwise this one. Never an address that a letter or an agent wrote.
      if (name === "open") return { status: 302, type: "text/plain", body: "", headers: { location: known.get(keep.own(by)?.provider)?.web ?? page, "referrer-policy": "no-referrer" } };
      return { status: 200, type: file.type, body: file.body, headers: { "content-security-policy": CSP, "x-content-type-options": "nosniff" } };
    }
    // Each time, and not once for each pass: here everything changes something or shows it.
    const [me, who] = await Promise.all([portal("identity/v1/me", { "X-Oiksys-Identity": pass.token }), person(by)]);
    if (me?.user?.id !== by || me.user.member_type !== "team" || !who.may) no(403, "forbidden");
    const administers = me.capabilities?.manage_people === true, [what, ...rest] = route.slice(api.length).split("/");
    if (what === "connected" && !rest.length && req.method === "GET") {
      const own = keep.own(by);
      return json(200, { connected: Boolean(own && own.generation === who.generation && shown(own).state === "connected") });
    }
    if (what === "send" && !rest.length) {
      if (!who.sends) no(403, "forbidden");
      await sending(by, who.generation, req.method, left);
      return json(200, about(pass, who, administers));
    }
    if (what === "sign-in" && !rest.length) {
      // What comes back with somebody is as long as their provider wants.
      if (req.method === "POST") return json(200, pages.begin(by, who.generation, { administers, sends: who.sends }, await bodyOf(req)));
      if (req.method !== "PUT") no(405, "method_not_allowed");
      const { use, works } = await pages.finish(by, who.generation, { administers, sends: who.sends }, await bodyOf(req, 20_000), left), still_works = await left.of(works);
      return json(200, { ...about(pass, who, administers), use, still_works });
    }
    if (what === "question" && !rest.length) return json(200, await pages.question(alive(by, who.generation) ?? no(409, "not_connected"), await answered(req)));
    if (what === "me" && !rest.length) {
      let works;
      if (req.method === "PUT") ({ works } = await connect({ body: await bodyOf(req), by, shared: false, left }));
      else if (req.method === "DELETE") { const one = keep.own(by); ({ works } = one ? await inTurn(one.address, async () => { const now_ = keep.own(by); return { works: now_ ? end(now_, "disconnected", by) : false }; }) : { works: false }); }
      else if (req.method !== "GET") no(405, "method_not_allowed");
      works = await left.of(works);
      return json(200, { ...about(pass, who, administers), ...(works === undefined ? {} : { still_works: works }) });
    }
    if (!["shared", "providers"].includes(what)) no(404, "not_found");
    if (!administers) no(403, "forbidden");
    if (what === "providers") return json(200, await choice(req, req.method, by, rest));
    return json(200, await shared(req, by, left, rest));
  }
  /** For Inicio of whoever administers, on its page or through their agent: the registrations that end soon, or that are not taken any more. To the rest it says that there is nothing here. */
  async function home(req) {
    const pass = passOf(req, application), agent = pass.canal === "agent" && pass.operation === HOMES;
    if (["herramienta", "intento", "approval", "membership_check", ...agent ? [] : ["canal", "operation"]].some((claim) => Object.hasOwn(pass, claim))) no(403, "forbidden");
    // The pass of an agent reads once, and only while the portal is asking.
    if (agent) once(pass);
    const me = agent ? await live(pass) : await portal("identity/v1/me", { "X-Oiksys-Identity": pass.token }), administers = me?.user?.id === pass.sub && me.user.member_type === "team" && me.capabilities?.manage_people === true, registrations = administers ? pages.ending(providers) : [];
    return registrations.length ? { registrations } : no(404, "not_found");
  }
  const json = (status, body, headers = {}) => ({ status, type: "application/json", body: JSON.stringify(body), headers });

  async function answer(req, res) {
    const [route] = req.url.split("?"), closed = new AbortController();
    let out;
    res.on("close", () => closed.abort());
    try {
      if (route.startsWith(`/${path}/_key/`) || route.startsWith(`/api/${path}/_key/`)) {
        // Whoever has just disconnected a mailbox finds in Inicio that what was prepared from it is not there any more.
        try { out = await keyPage(req, route); } finally { if (!["GET", "HEAD"].includes(req.method) && keep.gone().length) await Promise.race([tell(), new Promise((done) => setTimeout(done, wait.portal).unref())]); }
      }
      else if (req.url === "/reply" && ["GET", "POST"].includes(req.method)) out = json(200, await letter(req, closed.signal));
      else if (req.url === "/letters" && req.method === "GET") out = json(200, await letters(req, closed.signal));
      else if (route === "/recent" && req.method === "GET") out = json(200, await recent(req, closed.signal));
      else if (req.url === "/home" && req.method === "GET") out = json(200, await home(req));
      // The installer looks for this answer after a change (oiksys.way-out.v1): nobody without a pass is let in.
      else { passOf(req, application); no(404, "not_found"); }
    } catch (error) {
      const { status, code, more } = error instanceof Refused ? error : { status: 503, code: "unavailable" };
      // The page of whoever took a while to open it asks for a new pass by itself.
      if (code === "expired" && ["GET", "HEAD"].includes(req.method) && route.startsWith(`/${path}/_key/`)) return res.writeHead(302, { location: req.url, "cache-control": "private, no-store" }).end();
      // What they brought from the page of a provider does not stay in the address of an answer that is not the page.
      if (["GET", "HEAD"].includes(req.method) && route === `/${path}/_key/return` && req.url !== route) return res.writeHead(302, { location: route, "cache-control": "private, no-store" }).end();
      out = json(status, { error: { code, ...more } });
    }
    res.writeHead(out.status, { "content-type": out.type, "cache-control": "private, no-store", ...out.headers }).end(req.method === "HEAD" ? undefined : out.body);
  }
  return Object.assign(answer, { round, refersTo });
}
