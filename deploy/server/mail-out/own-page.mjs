// The way out with the providers that have a page of their own (docs/contracts/oiksys-mail-v1.md, «With the page of the provider»): who leaves for it and for what, what is looked at when they
// come back, how the company is registered there, and what the provider wants to ask its person before an agent reads. It is the same for any of them: what each one does is in its file (google.mjs).
import { randomUUID } from "node:crypto";
import { holds, lineOf, start } from "./letter.mjs";
import { stampOf } from "./providers.mjs";
import { signIns } from "./sign-in.mjs";

const PRINTED = /^[\x21-\x7e]{1,512}$/, MONTH = 30 * 86400_000, SECRET_LEAST = 16;
/** What was asked before sending and nobody has answered yet, `most` at a time in the whole company. The ones of a day ago go first: their letter has expired, and they take the place of none that can still be answered. */
export function unanswered({ most, now, day = 86400_000 }) {
  const all = new Map();
  return { get: (letter) => all.get(letter), delete: (letter) => all.delete(letter), set(letter, one) {
    for (const [old, { at }] of all) if (now() - at >= day) all.delete(old);
    if (all.size >= most) all.delete(all.keys().next().value);
    all.set(letter, { ...one, at: now() });
  } };
}
/**
 * What a provider asks, as its person reads it: its words, in lines of text and nothing else. They read all of it. If something does not fit, or its words or the name of a choice did not come, `cut` says so,
 * and the answers that last (`lasts`) are not there: nobody says yes for ever to what they have not read whole. The most of each part is what the portal takes (`questionOf`, src/mail-reply.mjs).
 */
export function legible({ title, text, choices }) {
  let cut = false;
  const whole = (value, most, between) => {
    const all = String(value ?? "").split(/\r?\n/).map((one) => lineOf(one, Infinity)).filter(Boolean).join(between);
    if (all.length <= most) return all;
    cut = true;
    return start(all, most - 1) + "…";
  };
  const said = { title: whole(title, 300, " "), text: whole(text, 6000, "\n") }, answers = choices.map(({ id, label, denies = false, lasts = false }) => ({ id, label: whole(label, 200, " "), denies, lasts }));
  if (!said.text || choices.some(({ unnamed }) => unnamed)) cut = true;
  return { ...said, choices: answers.filter(({ lasts }) => !cut || !lasts).map(({ lasts, ...one }) => ({ ...one, ...(lasts ? { lasts } : {}) })), ...(cut ? { cut } : {}) };
}
/** Whether a connection is of this account, `{ provider, address, signed }`. A provider knows an account by something that stays (`signed`), and its address can change. Without it, it is known by the address. */
export const isSame = (one, { provider, address, signed }) => one.provider === provider && (one.signed && signed ? one.signed === signed : one.address === address);
/** What is done with an account there goes one after another: nobody ends what somebody is keeping at that moment. Whoever has this turn does not wait for the one of a mailbox. */
export const turnOf = ({ provider, address, signed }) => JSON.stringify([provider, signed ?? address]);
const WHY = { reconnect: [409, "sign_in_over"], registration_expired: [409, "registration_expired"], not_allowed: [409, "not_allowed"], try_later: [503, "try_later"] };

/**
 * @param {{ keep: object, open: Function, back: string, wait: { connect: number, read: number }, days: number, room: Function, inTurn: Function, person: Function, alive: Function, stateOf: Function, addressOf: Function, settle: Function, end: Function, no: Function }} o
 *   what the way out already does (mail-out.mjs): `open`, a provider that can be used now; `back`, the address of this page where they come back; `settle`, keeps a key that was looked at, and says whether the one before may still work (`works`); `end`, takes a connection away; `no`, refuses
 */
export function ownPages({ keep, open, back, wait, days, room, inTurn, person, alive, stateOf, addressOf, settle, end, no }) {
  /** The registration with which one thing is done: the same one for all, unless the provider has one for each. */
  const registrationOf = (provider, what) => keep.registration(provider, provider.page.apart ? what : "read");
  const begun = signIns({ now: keep.now }), asked = new Map(), asking = new Set(), stopped = new Set(), doubts = new Map(), offs = new Map(), arriving = new Set();
  const pageOf = (id) => { const one = open(id); return one?.page ? one : null; };
  /** Of what a registration that is not good stops everybody: of the whole provider or, if it has one for each thing, of what is done with that one. */
  const stops = ({ provider, does }) => (does === "send" && open(provider)?.page?.apart ? provider + " send" : provider);
  /** How the company is registered to do one thing, without the secret. */
  const shownOf = (provider, what) => { const one = keep.registration(provider, what); return one && { client: one.client, ...Object.fromEntries(provider.page.wants.map((name) => [name, one[name]])), since: new Date(one.since).toISOString(), stopped: stopped.has(stops({ provider: provider.id, does: what })) }; };

  /** Whether somebody has just come back with a key of this account, that is not kept yet. */
  const comes = (account) => [...arriving].some((one) => isSame(one, account));
  /**
   * The key of somebody who gave it for nothing is ended there, unless the same account is connected here: the provider would end that one too.
   * If the provider did not say whose it is, it can be of any that is connected with it: then it is only told, to whoever administers.
   */
  async function giveBack(provider, { key, account: address, id: signed }, who, asks) {
    if (!key) return;
    const account = { provider: provider.id, address, signed };
    await inTurn(turnOf(account), async () => {
      const theirs = keep.connections().filter((one) => (address ? isSame(one, account) : one.provider === provider.id));
      if (!theirs.length && !comes(account)) await provider.page.end({ key, signal: AbortSignal.timeout(wait.connect) }); else if (!address) keep.leave({ person: who, address: asks, provider: provider.id }, "not_kept");
    });
  }

  return {
    back, comes, registrationOf,
    /** The address that they open. `use`: `me`, their mailbox; `send`, sending from it; `shared`, one of the company. What was begun is kept here, and nothing of it goes and comes with them. */
    begin(who, generation, { administers, sends }, { use, provider: id, stamp, address: asks, mark }) {
      if (use === "send" ? !sends : use === "shared" ? !administers : use !== "me") no(403, "forbidden");
      const own = use === "send" ? alive(who, generation) : null;
      if (use === "send" && (!own || stateOf(own) !== "connected")) no(409, "not_connected");
      const provider = pageOf(own ? own.provider : id) ?? no(409, "choose_provider"), address = own ? own.address : addressOf(asks);
      // As with a password: they go only to the one that they read.
      if (own ? !provider.send : stamp !== stampOf(provider)) own ? no(403, "forbidden") : no(409, "choose_provider");
      const what = use === "send" ? "send" : "read", registration = registrationOf(provider, what) ?? no(409, "registration_expired");
      const left = begun.begin(who, mark, { use, provider: provider.id, address, generation, client: registration.client, connection: own?.id ?? null, offs: offs.get(provider.id) }) ?? no(422, "invalid_request");
      return { go: provider.page.go({ registration, back, ...left, account: address, what }) };
    },
    /**
     * Ends what they began, once, with what they came back with. Nothing is kept before knowing whose mailbox it is and that they gave what was asked for, no less and no more.
     * `within`, the time that there is for all of it (mail-out.mjs, `clock`).
     */
    async finish(who, generation, { administers, sends }, { code, state, secret }, within) {
      const left = begun.end(who, { state, secret }), { use, address, client, connection } = left?.what ?? {}, provider = left && pageOf(left.what.provider), what = use === "send" ? "send" : "read";
      // What was half way when somebody took the provider off is over, also if it is on again.
      const still = () => { const one = pageOf(left.what.provider) === provider && offs.get(provider.id) === left.what.offs && registrationOf(provider, what); return one?.client === client ? one : null; }, now = () => still() ?? no(409, "sign_in_over"), may = () => still() !== null;
      if (!provider || left.what.generation !== generation) no(409, "sign_in_over");
      if (use === "send" ? !sends : use === "shared" && !administers) no(403, "forbidden");
      const registration = now(), refuse = (status, why, more) => { keep.note(who, address, "refused_on_arrival", why); no(status, why, more); }, outside = async (work) => { try { return await room(work); } catch (error) {
        // Whoever administers has to know it, and not only who was coming in.
        if (may() && error.code === "registration_expired") this.heard({ provider: provider.id, does: what }, error.code, error.alone);
        return refuse(...may() ? WHY[error.code] ?? [503, "outside_unavailable"] : [409, "sign_in_over"]);
      } };
      const came = await outside(() => provider.page.arrive({ registration, back, code, verifier: left.verifier, nonce: left.nonce, what, may, signal: AbortSignal.timeout(within(wait.connect)) })), mine = { provider: provider.id, address: came.account, signed: came.id };
      arriving.add(mine);
      try {
        return await inTurn(address, () => inTurn(turnOf({ provider: provider.id, address: came.account ?? address, signed: came.id }), async () => {
          if (came.account && came.account !== address) refuse(409, "another_account", { account: came.account });
          if (came.missing.length) refuse(409, "less_given", { missing: came.missing, ...(provider.page.apart ? { company: true } : {}) });
          if (came.extra) refuse(409, "more_given");
          // It would read one mailbox and send from another.
          if (use === "send" && keep.own(who)?.signed && keep.own(who).signed !== came.id) refuse(409, "another_account", { account: came.account });
          if (use !== "send") {
            // Where each key is good until the next one, the one to keep is already another.
            const { key = came.key } = await outside(() => provider.connect({ account: address, key: came.key, time: within(wait.connect), registration, may }));
            return { use, ...await settle({ provider, address, key, by: who, shared: use === "shared", signed: came.id, still: (current) => { if (current !== generation) no(403, "forbidden"); now(); } }) };
          }
          const { key = came.key } = await outside(() => provider.send({ account: address, key: came.key, time: within(wait.connect), registration, may })) ?? {};
          const current = await person(who), own = keep.own(who);
          if (!current.may || !current.sends || current.generation !== generation) no(403, "forbidden");
          now();
          if (own?.id !== connection || stateOf(own) !== "connected") no(409, "not_connected");
          keep.disable(who);
          keep.enable(own, key, came.id);
          keep.note(who, address, "sending_on");
          return { use, works: false };
        }));
      } catch (error) { arriving.delete(mine); await within.of(giveBack(provider, came, who, address).catch(() => {})); throw error; } finally { arriving.delete(mine); }
    },

    /** How the company is registered in a provider: with this, OikSys says who it is there. The secret goes in and does not come out. */
    registered(provider) { const one = shownOf(provider, "read"); return one && provider.page.apart ? { ...one, send: shownOf(provider, "send") } : one; },
    /** `what`: which one this is, if the provider has one for each thing. The one to send is of the same company as the one to read. */
    async register(by, provider, { what = "read", ...given }) {
      const { page } = provider, sends = what === "send", wrong = (part) => no(422, "invalid_registration", { part, provider: provider.id }), next = {};
      if (what !== "read" && !(sends && page.apart)) no(422, "invalid_registration");
      const before = keep.registration(provider, what), other = page.apart ? keep.registration(provider, sends ? "read" : "send") : null;
      if (sends) given.tenant = (other ?? no(409, "registration_expired")).tenant;
      for (const name of ["client", "secret", ...page.wants]) { const one = typeof given[name] === "string" ? given[name].trim() : ""; if (!PRINTED.test(one)) wrong(name); next[name] = one; }
      // The secret is looked for in every letter that comes (`secrets`): a word in its place would hide the letters of everybody that have it.
      if (next.secret.length < SECRET_LEAST) wrong("secret");
      Object.assign(next, page.written(next));
      const part = page.wrongIn(next, keep.now()) ?? (other && other.client === next.client ? "same" : null);
      if (part) wrong(part);
      // One that the provider refuses is not kept, and the one of before goes on.
      if (page.tries && await page.refuses({ registration: next, back, signal: AbortSignal.timeout(wait.connect) })) no(409, "registration_refused");
      // What people allowed was to the registration of before. They end first: cut here, the one of before is still the one that there is.
      // If the one of before does not open, nobody knows of which one they are.
      if (!before || before.client !== next.client || before.tenant !== next.tenant) {
        for (let all; (all = keep.connections().filter((one) => one.provider === provider.id && (!sends || one.does === "send"))).length;) for (const { id, address } of all) await inTurn(address, async () => { const one = keep.connection(id); if (one) end(one, "registration", by); });
        // Of another company, the one to send is of nobody.
        if (other && !sends && other.tenant !== next.tenant) keep.unregister(provider, "send");
      }
      keep.register(provider, next, what);
      const which = stops({ provider: provider.id, does: what });
      stopped.delete(which);
      doubts.delete(which);
      keep.note(by, provider.name, "registered", sends ? what : null);
    },
    /** The registrations that whoever administers has to look at before everybody is left without mail: the ones that end in less than a month, and the ones that are not taken any more. */
    ending: (providers) => providers.filter((one) => pageOf(one.id)).flatMap((one) => (one.page.apart ? ["read", "send"] : ["read"]).map((what) => ({ provider: one.id, name: one.name, what, ...shownOf(one, what) })))
      .filter(({ client, until, stopped: over }) => client && (over || until && Date.parse(until) - keep.now() < MONTH)).map(({ provider, name, what, until = null, stopped: over }) => ({ provider, name, what, until, stopped: over })),

    /** What a read said of its provider, for whoever opens the page later. `alone`: it is said of one key, and it is not known to be of the registration until the one of somebody else says it too, or there is nobody else. */
    heard(one, code, alone = false, asks = code === "needs_confirmation") {
      const which = stops(one);
      if (code === "registration_expired") {
        const others = keep.connections().some((each) => each.provider === one.provider && each.mailbox !== one.mailbox && stops(each) === which && stateOf(each) === "connected");
        if (alone && others && (doubts.get(which) ?? one.mailbox) === one.mailbox) doubts.set(which, one.mailbox); else stopped.add(which);
      } else if (code === null) { stopped.delete(which); doubts.delete(which); }
      if (asks) asking.add(one.id); else if (code === null) asking.delete(one.id);
    },
    /** Somebody has just taken this provider off: nobody ends a sign-in that began before. */
    off(id) { offs.set(id, randomUUID()); },
    asks: (one) => asking.has(one.id),
    stopped: (one) => stopped.has(one.provider),
    /** What the provider wants to ask its person before an agent reads, or null. An answer is for the question that they read, `{ question, choice }`, and is good once. */
    async question(one, answer = null) {
      const provider = pageOf(one.provider), key = provider && stateOf(one) === "connected" ? keep.keyOf(one) : null, before = asked.get(one.id);
      if (!key) no(409, "not_connected");
      asked.delete(one.id);
      const chosen = before?.choices.find(({ id }) => id === answer?.choice);
      if (answer && (answer.question !== before?.id || !chosen)) no(409, "question_over");
      const registration = keep.registration(provider) ?? no(409, "registration_expired");
      const may = () => { const current = keep.connection(one.id); return pageOf(one.provider) === provider && current?.since === one.since && stateOf(current) === "connected"; };
      const has = holds(key, keep.secrets(one));
      let said;
      try { said = await room(() => provider.question({ account: one.address, key, time: wait.read, days, registration, may, answer: answer && { again: before.again, choice: answer.choice } })); }
      catch ({ code, alone }) {
        if (!may()) no(409, "not_connected");
        this.heard(one, code, alone);
        if (code === "reconnect" && keep.connection(one.id)?.since === one.since) { keep.refused(one); keep.note(null, one.address, "refused"); no(409, "not_connected"); }
        no(...WHY[code] ?? [503, "outside_unavailable"]);
      }
      if (chosen) keep.lasts(one, chosen);
      if (!said) { asking.delete(one.id); return { question: null }; }
      // As in a letter: what opens something is not given to anybody.
      if ([said.title, said.text, ...said.choices.map(({ label }) => label)].some((text) => typeof text === "string" && has(text))) no(503, "outside_unavailable");
      const id = randomUUID(), { choices, ...read } = legible(said);
      asking.add(one.id);
      asked.set(one.id, { id, again: said.again, choices });
      return { question: { id, ...read, ...(Number.isInteger(said.more) ? { more: said.more } : {}), choices: choices.map(({ id: which, label }) => ({ id: which, label })) } };
    },
  };
}
