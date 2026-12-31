// The way out with the providers that have a page of their own (docs/contracts/oiksys-mail-v1.md, «With the page of the provider»): who leaves for it and for what, what is looked at when they
// come back, how the company is registered there, and what the provider wants to ask its person before an agent reads. It is the same for any of them: what each one does is in its file (google.mjs).
import { randomUUID } from "node:crypto";
import { lineOf } from "./letter.mjs";
import { stampOf } from "./providers.mjs";
import { signIns } from "./sign-in.mjs";

const PRINTED = /^[\x21-\x7e]{1,512}$/, LINES = 12;
/** What a provider wrote, to be read by its person: lines of text and nothing else. */
export const wordsOf = (text) => String(text).split(/\r?\n/).map((one) => lineOf(one, 300)).filter(Boolean).slice(0, LINES).join("\n");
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
  const begun = signIns({ now: keep.now }), asked = new Map(), asking = new Set(), stopped = new Set(), offs = new Map(), arriving = new Set();
  const pageOf = (id) => { const one = open(id); return one?.page ? one : null; };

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
      if (!theirs.length && !comes(account)) await provider.page.end({ key, signal: AbortSignal.timeout(wait.connect) }); else if (!address) keep.leave({ person: who, address: asks }, "not_kept");
    });
  }

  return {
    back, comes,
    /** The address that they open. `use`: `me`, their mailbox; `send`, sending from it; `shared`, one of the company. What was begun is kept here, and nothing of it goes and comes with them. */
    begin(who, generation, { administers, sends }, { use, provider: id, stamp, address: asks, mark }) {
      if (use === "send" ? !sends : use === "shared" ? !administers : use !== "me") no(403, "forbidden");
      const own = use === "send" ? alive(who, generation) : null;
      if (use === "send" && (!own || stateOf(own) !== "connected")) no(409, "not_connected");
      const provider = pageOf(own ? own.provider : id) ?? no(409, "choose_provider"), address = own ? own.address : addressOf(asks);
      // As with a password: they go only to the one that they read.
      if (own ? !provider.send : stamp !== stampOf(provider)) own ? no(403, "forbidden") : no(409, "choose_provider");
      const registration = keep.registration(provider) ?? no(409, "registration_expired");
      const left = begun.begin(who, mark, { use, provider: provider.id, address, generation, client: registration.client, connection: own?.id ?? null, offs: offs.get(provider.id) }) ?? no(422, "invalid_request");
      return { go: provider.page.go({ registration, back, ...left, account: address, what: use === "send" ? "send" : "read" }) };
    },
    /** Ends what they began, once, with what they came back with. Nothing is kept before knowing whose mailbox it is and that they gave what was asked for, no less and no more. */
    async finish(who, generation, { administers, sends }, { code, state, secret }) {
      const left = begun.end(who, { state, secret }), { use, address, client, connection } = left?.what ?? {}, provider = left && pageOf(left.what.provider), what = use === "send" ? "send" : "read";
      // What was half way when somebody took the provider off is over, also if it is on again.
      const still = () => { const one = pageOf(left.what.provider) === provider && offs.get(provider.id) === left.what.offs && keep.registration(provider); return one?.client === client ? one : null; }, now = () => still() ?? no(409, "sign_in_over"), may = () => still() !== null;
      if (!provider || left.what.generation !== generation) no(409, "sign_in_over");
      if (use === "send" ? !sends : use === "shared" && !administers) no(403, "forbidden");
      const registration = now(), refuse = (status, why, more) => { keep.note(who, address, "refused_on_arrival", why); no(status, why, more); }, outside = async (work) => { try { return await room(work); } catch (error) { return refuse(...may() ? WHY[error.code] ?? [503, "outside_unavailable"] : [409, "sign_in_over"]); } };
      const came = await outside(() => provider.page.arrive({ registration, back, code, verifier: left.verifier, nonce: left.nonce, what, may, signal: AbortSignal.timeout(wait.connect) })), mine = { provider: provider.id, address: came.account, signed: came.id };
      arriving.add(mine);
      try {
        return await inTurn(address, () => inTurn(turnOf({ provider: provider.id, address: came.account ?? address, signed: came.id }), async () => {
          if (came.account && came.account !== address) refuse(409, "another_account", { account: came.account });
          if (came.missing.length) refuse(409, "less_given", { missing: came.missing });
          if (came.extra) refuse(409, "more_given");
          // It would read one mailbox and send from another.
          if (use === "send" && keep.own(who)?.signed && keep.own(who).signed !== came.id) refuse(409, "another_account", { account: came.account });
          if (use !== "send") {
            await outside(() => provider.connect({ account: address, key: came.key, time: wait.connect, registration, may }));
            return { use, ...await settle({ provider, address, key: came.key, by: who, shared: use === "shared", signed: came.id, still: (current) => { if (current !== generation) no(403, "forbidden"); now(); } }) };
          }
          await outside(() => provider.send({ account: address, key: came.key, time: wait.connect, registration, may }));
          const current = await person(who), own = keep.own(who);
          if (!current.may || !current.sends || current.generation !== generation) no(403, "forbidden");
          now();
          if (own?.id !== connection || stateOf(own) !== "connected") no(409, "not_connected");
          keep.disable(who);
          keep.enable(own, came.key, came.id);
          keep.note(who, address, "sending_on");
          return { use, works: false };
        }));
      } catch (error) { arriving.delete(mine); await giveBack(provider, came, who, address).catch(() => {}); throw error; } finally { arriving.delete(mine); }
    },

    /** How the company is registered in a provider: with this, OikSys says who it is there. The secret goes in and does not come out. */
    registered(provider) { const one = provider.page && keep.registration(provider); return one ? { client: one.client, since: new Date(one.since).toISOString(), stopped: stopped.has(provider.id) } : null; },
    async register(by, provider, { client, secret }) {
      if (![client, secret].every((one) => typeof one === "string" && PRINTED.test(one.trim())) || !provider.page.registers(client.trim())) no(422, "invalid_registration");
      const next = { client: client.trim(), secret: secret.trim() }, before = keep.registration(provider);
      // What people allowed was to the registration of before. They end first: cut here, the one of before is still the one that there is.
      if (before && before.client !== next.client) for (let all; (all = keep.connections().filter((one) => one.provider === provider.id)).length;) for (const { id, address } of all) await inTurn(address, async () => { const one = keep.connection(id); if (one) end(one, "registration", by); });
      keep.register(provider, next);
      stopped.delete(provider.id);
      keep.note(by, provider.name, "registered");
    },

    /** What a read said of its provider, for whoever opens the page later. */
    heard(one, code) {
      if (code === "registration_expired") stopped.add(one.provider); else if (code === null) stopped.delete(one.provider);
      if (code === "needs_confirmation") asking.add(one.id); else if (code === null) asking.delete(one.id);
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
      if (answer && (!before || answer.question !== before.id || !before.choices.includes(answer.choice))) no(409, "question_over");
      const registration = keep.registration(provider) ?? no(409, "registration_expired");
      const may = () => { const current = keep.connection(one.id); return pageOf(one.provider) === provider && current?.since === one.since && stateOf(current) === "connected"; };
      let said;
      try { said = await room(() => provider.question({ account: one.address, key, time: wait.read, days, registration, may, answer: answer && { again: before.again, choice: answer.choice } })); }
      catch ({ code }) {
        if (!may()) no(409, "not_connected");
        this.heard(one, code);
        if (code === "reconnect" && keep.connection(one.id)?.since === one.since) { keep.refused(one); keep.note(null, one.address, "refused"); no(409, "not_connected"); }
        no(...WHY[code] ?? [503, "outside_unavailable"]);
      }
      if (!said) { asking.delete(one.id); return { question: null }; }
      const id = randomUUID();
      asking.add(one.id);
      asked.set(one.id, { id, again: said.again, choices: said.choices.map((each) => each.id) });
      return { question: { id, title: wordsOf(said.title), text: wordsOf(said.text), choices: said.choices.map((each) => ({ id: each.id, label: wordsOf(each.label) })) } };
    },
  };
}
