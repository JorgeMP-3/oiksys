// The way out of the mail (docs/contracts/oiksys-mail-v1.md): the only program that signs in to the mailboxes of the company, each one in the provider that its
// person chose by its name, among the ones that whoever administers allows (providers.mjs). It keeps their keys and gives them to nobody. It is apart from the way out of the other programs (oiksys.way-out.v1), whose
// keys go in a header and whose routes have a project. Nothing of a letter, a key or an error of the outside goes to the output.
import { createCipheriv, createDecipheriv, createHmac, createPublicKey, hkdfSync, randomBytes, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { Failure } from "./failure.mjs";
import { holds } from "./letter.mjs";
import { OWN, stampOf } from "./providers.mjs";

class Refused extends Error { constructor(status, code) { super(code); Object.assign(this, { status, code }); } }
const no = (status, code) => { throw new Refused(status, code); };

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, EMAIL = /^[^\s@"<>(),:;\\]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/, KEY = /^[^\p{Cc}\p{Cf}]{1,255}$/u;
const mailAddress = value => typeof value === "string" && value.length <= 254 && !value.includes("..")
  && /^[a-z0-9_+-][a-z0-9._+-]{0,63}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(value);
/** One line for a header, that says something. The portal has looked at every character of it. */
const line = value => typeof value === "string" && value.trim() !== "" && value.length <= 200 && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value);
export const READS = "mail.written-by@1", REPLY = "mail.reply@1", WRITE = "mail.write@1";
/** How far back an agent reads, and how many letters each time. The person is told both. */
export const DAYS = 90, MOST = 10;
const TIMES = { portal: 3000, connect: 10_000, read: 9000 }, MINUTE = 60_000, PER_MINUTE = 20, AT_ONCE = 8, WAITING = 32;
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
  const room = gate(AT_ONCE, WAITING), used = new Map(), spent = new Map(), last = new Map(), hide = Buffer.from(hkdfSync("sha256", credential, Buffer.alloc(0), "oiksys.mail.v1 reference", 32));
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
  async function portal(route, headers) {
    const response = await fetch(base + route, { headers, signal: AbortSignal.timeout(wait.portal) }).catch(() => no(503, "unavailable"));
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
      email: said.member_type === "team" && typeof said.email === "string" ? said.email.toLowerCase() : null };
  }

  // ---- How a connection ends

  /** Takes a connection away. `works`: nobody has said that its key is of no use, and only its owner can change it there. */
  function end(one, reason, by = null) {
    const works = one.state === "connected" && one.does === "read";
    if (works) keep.leave(one, reason);
    keep.remove(one);
    keep.note(by, one.address, "disconnected", reason);
    return works;
  }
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
    return sent ? { answered: sent.result === "accepted" ? "sent" : "maybe", answered_at: day(sent.at) } : { answered: letter.answered ? "outside" : null, answered_at: null };
  }
  /** Who asks and what, from the portal and while the call goes on: neither the application nor the agent can say another thing. */
  async function live(pass) {
    const me = await portal("identity/v1/me", { "X-Oiksys-Identity": pass.token });
    if (me?.user?.id !== pass.sub || me.user.member_type !== "team" || me.authorization_version !== pass.authorization_version || !UUID.test(me.agents_generation) || pass.exp * 1000 <= now()) no(403, "forbidden");
    return me;
  }
  /** Which mailboxes a person may read now: their own, and the shared ones that they were given. */
  function readable(id, generation) {
    const own = alive(id, generation);
    return [...own ? [own] : [], ...keep.shared(id).filter(({ given }) => given === generation)];
  }
  /** Opens a mailbox for `work`. What was read is given only if it is still connected in the same way at the end. */
  async function inside(one, time, signal, work) {
    const provider = open(one.provider);
    if (!provider || one.state !== "connected" || one.until <= now()) throw new Failure("reconnect");
    const key = keep.keyOf(one);
    if (key === null) throw new Failure("reconnect");
    const same = () => { const current = keep.connection(one.id); return open(one.provider) === provider && current?.state === "connected" && current.since === one.since && current.mailbox === one.mailbox; };
    try {
      const said = await provider.open({ account: one.address, key, time, signal, has: holds(key), may: same }, work);
      if (!same()) throw new Failure("reconnect");
      return said;
    } catch (error) {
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
  async function letters(req, closed) {
    const pass = passOf(req, application), id = pass.sub, began = performance.now(), left = () => Math.max(1, Math.round(wait.read - (performance.now() - began)));
    if (pass.canal !== "agent" || pass.operation !== READS || !UUID.test(pass.connection_id) || !UUID.test(pass.jti) || pass.herramienta !== undefined || pass.intento !== undefined) no(403, "forbidden");
    // One pass reads once.
    once(pass);
    const me = await live(pass), who = me.input?.who;
    if (typeof who !== "string" || !who.trim()) no(403, "forbidden");
    const boxes = readable(id, me.agents_generation);
    if (!boxes.length) return { status: "not_connected", letters: [] };
    try { charge(id); } catch ({ code }) { return { status: code, letters: [] }; }
    const said = await Promise.all(boxes.map((one) => room(() => inside(one, left(), closed, async ({ search, read }) => {
      const { refs, complete } = await search({ who, days: DAYS, most: MOST }), found = [];
      let whole = complete;
      for (const ref of refs) {
        // Somebody took it away meanwhile: it is no longer there to be read, and the rest is.
        const letter = await read(ref).catch((error) => { if (error.code !== "gone") throw error; whole = false; return null; });
        if (letter) { const { message, ...given } = letter; found.push({ ...given, ref: referenceOf(id, one, letter.ref), mailbox: one.address, ...answerTo(id, one, letter) }); }
      }
      return { found, whole };
    })).catch((error) => ({ failure: error instanceof Failure ? error.code : "unreachable" }))));
    // Between the letters and whoever asked for them, everything is asked again.
    const after = await live(pass), still = new Set(readable(id, after.agents_generation).map((one) => one.id));
    const fine = said.filter(({ failure }, n) => !failure && still.has(boxes[n].id)), all = fine.flatMap(({ found }) => found).sort((a, b) => b.at.localeCompare(a.at));
    if (!fine.length) return { status: said.find(({ failure }) => failure)?.failure ?? "reconnect", letters: [] };
    return { status: fine.length === said.length && all.length <= MOST && fine.every(({ whole }) => whole) ? "complete" : "incomplete", letters: all.slice(0, MOST) };
  }

  // ---- What a person sends. Neither an address nor the contents of a letter are ever inputs of the agent.
  /** The connection to send from this mailbox, if it is good now. */
  function sendingFrom(who, one, generation) {
    const outgoing = keep.sending(who);
    return open(one.provider)?.send && outgoing?.mailbox === one.mailbox && outgoing.provider === one.provider && outgoing.generation === generation && shown(outgoing).state === "connected" ? outgoing : null;
  }
  async function original(pass, generation, reference, closed, wrong = "cannot_reply") {
    const { id, ref } = refersTo(pass.sub, reference), one = alive(pass.sub, generation);
    if (!one || id !== one.id) no(404, "not_found");
    const letter = await room(() => inside(one, wait.read, closed, box => box.read(ref, true)));
    if (letter.secret || !letter.thread || !mailAddress(letter.from.address) || !mailAddress(one.address)
      || Date.parse(letter.at) < now() - DAYS * 86400_000) no(409, wrong);
    const { subject, sender_check: check, thread } = letter;
    const visible = { from: one.address, to: letter.from.address, subject: /^re:/i.test(subject) ? subject : "Re:" + (subject ? " " + subject : ""), check };
    // A stable identity for two different opaque references to the same letter. Message-ID alone is not unique.
    const stamp = createHmac("sha256", hide).update(JSON.stringify([id, ref, letter.at, thread, visible])).digest("hex");
    // IMAP INTERNALDATE, already bound by the stamp. Never trust a Date header or the agent's clock.
    return { one, thread, letter, preview: { ...visible, received_at: letter.at, ...answerTo(pass.sub, one, letter), stamp, send: sendingFrom(pass.sub, one, generation)?.id ?? null } };
  }
  /** A letter that is not an answer. Its address comes from the portal, that has it in the card of a client, or from the letter that somebody wrote. */
  async function first(pass, generation, { to = null, ref = null }, closed) {
    let one, from = { name: null, check: null, received_at: null };
    if (ref !== null) {
      const { one: box, letter, preview } = await original(pass, generation, ref, closed, "cannot_write");
      [one, to, from] = [box, preview.to, { name: letter.from.name || null, check: preview.check, received_at: preview.received_at }];
    } else {
      one = alive(pass.sub, generation);
      if (!one) no(409, "not_connected");
      if (shown(one).state !== "connected") throw new Failure("reconnect");
      if (!mailAddress(to) || !mailAddress(one.address)) no(409, "cannot_write");
    }
    const visible = { from: one.address, to, ...from };
    return { one, preview: { ...visible, stamp: createHmac("sha256", hide).update(JSON.stringify(["first", one.id, visible])).digest("hex"), send: sendingFrom(pass.sub, one, generation)?.id ?? null } };
  }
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
    const { send } = open(one.provider) ?? no(409, "changed");
    const same = () => {
      const current = keep.own(pass.sub), outgoing = keep.sending(pass.sub);
      if (current?.id !== one.id || current.generation !== generation || shown(current).state !== "connected"
        || outgoing?.id !== preview.send || outgoing.mailbox !== one.mailbox || outgoing.generation !== generation || shown(outgoing).state !== "connected") no(409, "changed");
      return outgoing;
    };
    const outgoing = same(), key = keep.keyOf(outgoing), messageId = "<" + part + "@" + one.address.split("@")[1] + ">";
    if (!key || holds(key)(seal.text) || subject && holds(key)(subject)) no(409, answers ? "cannot_reply" : "has_key");
    try {
      const may = () => { try { return Boolean(same()); } catch { return false; } };
      await room(() => send({ account: one.address, key, time: wait.read, signal: closed, may, message: { from: preview.from, name: typeof approval.name === "string" ? approval.name : null, to: preview.to, subject: subject ?? preview.subject, thread, messageId, text: seal.text },
        beforeData: async () => {
          const fresh = await live(pass);
          if (fresh.agents_generation !== generation || JSON.stringify(fresh.approval) !== JSON.stringify(approval) || closed.aborted) no(403, "forbidden");
          same();
          // From here to the receipt there is no wait: of two answers to the same letter, the second finds the first.
          if (answers && unseen(answerTo(pass.sub, one, letter))) no(409, "answered");
          if (!keep.claim(part, pass.sub, messageId, answers ? markOf(one, letter) : null)) no(409, "already_asked");
        } }));
      keep.accepted(part);
    } catch (error) {
      // After the claim only the receipt can speak, even if nobody heard the final SMTP answer.
      if (keep.outcome(part, pass.sub)) return result(pass);
      if (error.code === "reconnect" && keep.sending(pass.sub)?.id === outgoing.id) keep.refused(outgoing);
      if (error instanceof Refused) throw error;
      // It was disconnected, or its provider taken off, while it waited: the key did not leave.
      if (!["reconnect", "address_refused"].includes(error.code)) same();
      no(409, ["reconnect", "address_refused"].includes(error.code) ? error.code : "unavailable");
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

  async function bodyOf(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) { if ((size += chunk.length) > 4096) no(413, "too_large"); chunks.push(chunk); }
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
  /** What a person reads of a provider before they give it a key: its name, the servers where the key goes and who makes sure that it only reads. */
  const named = (one) => ({ id: one.id, name: one.name, servers: one.servers, limit: one.limit, stamp: stampOf(one) });
  const about = (pass, { generation, sends, email }, administers, own = alive(pass.sub, generation)) => ({ schema_version: "oiksys.mail.v1", ...shown(own), suggested: email, program, steps, days: DAYS, administers, taken: takenFrom(pass, email),
    // The one of a connection is said also when it is not among the ones that can be chosen now.
    provider: own ? { id: own.provider, name: known.get(own.provider)?.name ?? null } : null, providers: providers.filter(({ id }) => open(id)).map(named),
    send: !(own ? open(own.provider)?.send : providers.some(({ send }) => send)) ? "unavailable" : !sends ? "not_allowed" : shown(keep.sending(pass.sub)).state,
    shared: keep.shared(pass.sub).filter(({ given }) => given === generation).map((one) => ({ address: one.address, state: shown(one).state })) });

  /** Connects a mailbox to be read, with a key that has just arrived. `whose` it is, or null when it is shared. Gives whether the one before may still work there. */
  async function connect({ body, by, whose, shared }) {
    // The one that they chose by its name, and no other: without a choice nothing goes anywhere, not even with only one to choose. If its name or its servers
    // are not the ones that the page showed them, they have not read where their key would go.
    const provider = typeof body.provider === "string" && open(body.provider) || no(409, "choose_provider");
    if (body.stamp !== stampOf(provider)) no(409, "choose_provider");
    const address = String(body.address ?? "").trim().toLowerCase(), key = typeof body.key === "string" ? provider.tidy(body.key.trim()) : "", refuse = (status, code) => { keep.note(by, address, "refused_on_arrival", code); no(status, code); };
    if (!EMAIL.test(address) || address.length > 254) no(422, "invalid_address");
    if (!KEY.test(key)) no(422, "key_refused");
    return inTurn(address, async () => {
      let said;
      // Once, and with no other try: a wrong key insisted on can lock the mailbox.
      try { said = await room(() => provider.connect({ account: address, key, time: wait.connect, may: () => open(provider.id) === provider })); }
      catch ({ code }) { refuse(...(open(provider.id) !== provider ? [409, "choose_provider"] : code === "reconnect" ? [422, "key_refused"] : code === "not_allowed" ? [409, "not_allowed"] : [503, code === "try_later" ? "try_later" : "outside_unavailable"])); }
      if (said.account.toLowerCase() !== address) refuse(409, "another_account");
      // It has taken a while outside: whoever left meanwhile is not connected.
      const { may, generation, email } = await person(by);
      if (!may) no(403, "forbidden");
      // From here to the end there is no wait: of two people with the same mailbox, one of them finds it taken, and nobody connects with what has just been taken off.
      if (open(provider.id) !== provider) refuse(409, "choose_provider");
      const found = keep.named(address), own = shared ? null : alive(whose, generation), here = shared ? keep.connections().find((each) => each.mailbox === found?.id && each.shared) : own?.address === address ? own : null;
      // Another provider, or whoever knew the key, let somebody else in with the address of this person. They have proved to the portal that it is theirs, and their key opens it: it is theirs again.
      const theirs = !here && !shared && !found?.shared && address === email ? keep.connections().find((each) => each.mailbox === found?.id && each.does === "read") : null;
      if (theirs) end(theirs, "taken_back", by);
      else if (found && (Boolean(found.shared) !== shared || !shared && !here)) refuse(409, "account_taken");
      // The same address with another provider is another connection: nothing of the one before goes on in it.
      const one = here?.provider === provider.id ? here : null, before = here ?? own, old = before && before.state === "connected" ? keep.keyOf(before) : null;
      if (one && old === key) return { works: false };
      if (before && old !== null) keep.leave(before, "replaced");
      if (before && !one) keep.remove(before);
      if (one) keep.replace(one, key); else keep.connect({ address, provider: provider.id, shared, person: whose, generation: shared ? null : generation, key, kind: provider.key });
      keep.note(by, address, "connected", provider.id === OWN ? null : provider.id);
      return { works: old !== null };
    });
  }
  /** The mailboxes of the company: whoever administers connects them and says who reads each one. */
  async function shared(req, by, [id, what, whom, ...rest]) {
    const connected = (box) => keep.connections().find((one) => one.mailbox === box.id);
    const list = () => ({ mailboxes: keep.mailboxes().map((box) => ({ id: box.id, ...shown(connected(box)), address: box.address, provider: connected(box)?.provider ?? null, readers: keep.readers(box.id).map((one) => one.person) })),
      left: keep.left().map(({ person: whose, email, reason, at }) => ({ user_id: whose, address: email, reason, at: day(at) })) });
    if (id === undefined) {
      if (req.method === "GET") return list();
      if (req.method !== "PUT") no(405, "method_not_allowed");
      const { works } = await connect({ body: await bodyOf(req), by, whose: null, shared: true });
      return { ...list(), still_works: works };
    }
    const box = keep.mailboxes().find((one) => one.id === id) ?? no(404, "not_found");
    if (what === undefined && req.method === "DELETE") return inTurn(box.address, async () => {
      const one = keep.connections().find((each) => each.mailbox === id), works = one ? end(one, "cut", by) : false;
      keep.forget(id);
      return { ...list(), still_works: works };
    });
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
  async function choice(method, by, [id, ...rest]) {
    const of = (one) => keep.connections().filter(({ provider, does }) => provider === one.id && does === "read");
    if (id !== undefined || method !== "GET") {
      const one = known.get(id);
      if (!one || rest.length) no(404, "not_found");
      if (!["PUT", "DELETE"].includes(method)) no(405, "method_not_allowed");
      const those = method === "DELETE" ? of(one) : [];
      keep.decide(one.id, method === "PUT", by);
      keep.note(by, one.name, method === "PUT" ? "provider_on" : "provider_off");
      // From here on none of them opens. Their keys are deleted one by one, each one after what is being done with it.
      // Also if somebody turns it on again meanwhile: only what was connected after that stays.
      for (const { id: which, since, address } of those) await inTurn(address, async () => { const now_ = keep.connection(which); if (now_?.since === since) end(now_, "provider_off", by); });
    }
    return { providers: providers.map((one) => ({ ...named(one), allowed: keep.allowed(one), connected: of(one).length })) };
  }
  // Check the existing key separately for submission. The person cannot supply an account, host or key here.
  async function sending(by, generation, method) {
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
      const key = keep.keyOf(own), may = () => keep.own(by)?.id === own.id && shown(own).state === "connected";
      try { await room(() => send({ account: own.address, key, time: wait.connect, may })); }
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
    if (route.startsWith(page)) {
      const file = files.get(route.slice(page.length)) ?? no(404, "not_found");
      if (!["GET", "HEAD"].includes(req.method)) no(405, "method_not_allowed");
      return { status: 200, type: file.type, body: file.body, headers: { "content-security-policy": CSP, "x-content-type-options": "nosniff" } };
    }
    // Each time, and not once for each pass: here everything changes something or shows it.
    const [me, who] = await Promise.all([portal("identity/v1/me", { "X-Oiksys-Identity": pass.token }), person(by)]);
    if (me?.user?.id !== by || me.user.member_type !== "team" || !who.may) no(403, "forbidden");
    const administers = me.capabilities?.manage_people === true, [what, ...rest] = route.slice(api.length).split("/");
    if (what === "send" && !rest.length) {
      if (!who.sends) no(403, "forbidden");
      await sending(by, who.generation, req.method);
      return json(200, about(pass, who, administers));
    }
    if (what === "me" && !rest.length) {
      let works;
      if (req.method === "PUT") ({ works } = await connect({ body: await bodyOf(req), by, whose: by, shared: false }));
      else if (req.method === "DELETE") { const one = keep.own(by); works = one ? await inTurn(one.address, async () => { const now_ = keep.own(by); return now_ ? end(now_, "disconnected", by) : false; }) : false; }
      else if (req.method !== "GET") no(405, "method_not_allowed");
      return json(200, { ...about(pass, who, administers), ...(works === undefined ? {} : { still_works: works }) });
    }
    if (!["shared", "providers"].includes(what)) no(404, "not_found");
    if (!administers) no(403, "forbidden");
    if (what === "providers") return json(200, await choice(req.method, by, rest));
    return json(200, await shared(req, by, rest));
  }
  const json = (status, body, headers = {}) => ({ status, type: "application/json", body: JSON.stringify(body), headers });

  async function answer(req, res) {
    const [route] = req.url.split("?"), closed = new AbortController();
    let out;
    res.on("close", () => closed.abort());
    try {
      if (route.startsWith(`/${path}/_key/`) || route.startsWith(`/api/${path}/_key/`)) out = await keyPage(req, route);
      else if (req.url === "/reply" && ["GET", "POST"].includes(req.method)) out = json(200, await letter(req, closed.signal));
      else if (req.url === "/letters" && req.method === "GET") out = json(200, await letters(req, closed.signal));
      // The installer looks for this answer after a change (oiksys.way-out.v1): nobody without a pass is let in.
      else { passOf(req, application); no(404, "not_found"); }
    } catch (error) {
      const { status, code } = error instanceof Refused ? error : { status: 503, code: "unavailable" };
      // The page of whoever took a while to open it asks for a new pass by itself.
      if (code === "expired" && ["GET", "HEAD"].includes(req.method) && route.startsWith(`/${path}/_key/`)) return res.writeHead(302, { location: req.url, "cache-control": "private, no-store" }).end();
      out = json(status, { error: { code } });
    }
    res.writeHead(out.status, { "content-type": out.type, "cache-control": "private, no-store", ...out.headers }).end(req.method === "HEAD" ? undefined : out.body);
  }
  return Object.assign(answer, { round, refersTo });
}
