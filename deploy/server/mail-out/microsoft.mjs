// The mail of Microsoft 365 (docs/contracts/oiksys-mail-v1.md, «Microsoft»): a provider with a page of its own, as google.mjs. It reads and sends by Microsoft Graph, always as the person
// who signed in («delegated»): there is nothing here that opens the mailboxes of the whole company. The company is registered there twice, once to read and once to send, because
// each key of Microsoft is good for everything that its registration was allowed.
import { createHash } from "node:crypto";
import { Failure } from "./failure.mjs";
import { AHEAD, headed, isFrom, lineOf, readable, threadOf } from "./letter.mjs";
import { doorOf } from "./microsoft-door.mjs";
import { pageOf } from "./sign-in.mjs";
import { messageOf } from "./smtp.mjs";
import { preview, recentOf } from "./recent.mjs";

const DAY = 86400_000, HOUR = 3600_000, GRAPH = "https://graph.microsoft.com/";
/** Where it goes, from the pages of Microsoft, and nowhere else. Behind the first one goes which company it is. */
export const PLACES = { login: "https://login.microsoftonline.com", door: GRAPH + "v1.0" };
/** How many envelopes are looked at and how many come in each page, and how much of the text of each letter is read. */
const LOOK = { envelopes: 2000, page: 1000, bytes: 128 * 1024 };
/** An access is used again until this long before it ends, and never for more than an hour: Microsoft refuses a program that asks for one each time. */
const EARLY = 5 * 60_000;
/** A secret there lasts two years at most. */
const LONGEST = 2 * 366 * DAY + 2 * DAY;
const GUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * What Microsoft says with a number, when the name of the refusal is of many things (its page «Error codes»). It warns that they can change: one that is not here is its name.
 * A company that has not put a person in its list, or does not let them in from here, has not ended their key.
 */
const NUMBERS = Object.fromEntries(Object.entries({
  not_allowed: [50105, 53000, 53001, 53002, 53003, 53004, 65001], registration_expired: [90002, 700016, 7000112, 7000215, 7000222], try_later: [50196],
}).flatMap(([code, all]) => all.map((one) => [one, code])));
const NAMES = { interaction_required: "reconnect", consent_required: "not_allowed", invalid_resource: "registration_expired", temporarily_unavailable: "try_later" };
const known = (list, one) => (Object.hasOwn(list, String(one)) ? list[one] : null);
const why = ({ error, error_codes: numbers }) => (Array.isArray(numbers) ? numbers : []).map((one) => known(NUMBERS, one)).find(Boolean) ?? known(NAMES, error);

/** The mark that a letter was answered, which its program puts there: `PidTagLastVerbExecuted`, to its sender or to all. The page of Microsoft writes the first one in another way. */
const VERB = "Integer 0x1081", ANSWERED = new Set(["102", "103", "261"]);
const LISTED = "id,receivedDateTime,from", HEAD = "id,receivedDateTime,from,subject,internetMessageId,conversationId,parentFolderId", WHOLE = "id,receivedDateTime,from,subject,body,bodyPreview,hasAttachments,internetMessageId,conversationId,parentFolderId";
const query = (all) => "?" + Object.entries(all).map(([name, value]) => `$${name}=${encodeURIComponent(value)}`).join("&");
const listOf = (value) => (Array.isArray(value) ? value.filter((one) => one && typeof one === "object") : []);
const text = (value) => (typeof value === "string" ? value : "");
const senderOf = ({ from }) => ({ name: text(from?.emailAddress?.name), address: text(from?.emailAddress?.address) });
function atOf({ receivedDateTime }) {
  const at = Date.parse(receivedDateTime);
  if (!Number.isFinite(at)) throw new Failure("unreachable");
  return at;
}

/**
 * @param {{ id?: string, name?: string, sends: boolean, accepted?: boolean, places?: object, fetchImpl?: Function, now?: () => number, look?: object }} o
 *   `sends`, whether anything may be submitted; `places`, another Microsoft, for a rehearsal
 */
export function microsoft({ id = "microsoft", name = "Microsoft 365", sends, accepted = false, places = PLACES, fetchImpl, now = Date.now, look: sizes = {} }) {
  const { envelopes, page: most, bytes } = { ...LOOK, ...sizes }, call = doorOf({ address: places.door, fetchImpl }), held = new Map();
  const at = ({ tenant }) => { if (!GUID.test(tenant ?? "")) throw new Failure("registration_expired"); const base = `${places.login}/${tenant.toLowerCase()}/oauth2/v2.0/`; return { authorize: base + "authorize", token: base + "token" }; };
  const page = pageOf({ at, does: { read: GRAPH + "Mail.Read", send: GRAPH + "Mail.Send" }, basic: "openid profile email offline_access", client: GUID, why, fetchImpl, now,
    // It writes them whole or by their last word, and with any capitals.
    word: (scope) => scope.toLowerCase().replace(GRAPH, ""),
    // Only somebody of this company. Whoever administers it says which address each one has there: nobody else can write it.
    whose: ({ iss, tid, email }, { tenant }) => (text(tid).toLowerCase() === tenant.toLowerCase() && text(iss).toLowerCase() === `https://login.microsoftonline.com/${tenant.toLowerCase()}/v2.0` ? email : null),
    // Its `sub` is another one in each registration, and here there are two. This one is the same in both, and it only comes if `profile` is asked for.
    sameAs: ({ oid }) => oid,
    more: { response_mode: "query" }, apart: true, wants: ["tenant", "until"], written: (one) => ({ ...one, client: one.client.toLowerCase(), tenant: one.tenant.toLowerCase() }), wrongIn: ({ client, secret, tenant, until }, at) => (!GUID.test(tenant) ? "tenant" : !GUID.test(client) ? "client"
      // Beside each secret its page shows another identifier, that opens nothing: many copy that one.
      : GUID.test(secret) ? "secret" : !/^\d{4}-\d\d-\d\d$/.test(until) || !(Date.parse(until) > at && Date.parse(until) < at + LONGEST) ? "until" : null) });
  const until = (time, signal) => (signal ? AbortSignal.any([AbortSignal.timeout(time), signal]) : AbortSignal.timeout(time));

  const markOf = ({ tenant, client }, what, key) => createHash("sha256").update(JSON.stringify([tenant, client, what, key])).digest("base64url");
  /**
   * An access for now. Each renewal gives another key, that takes the place of the one before: `renewing` does it with the one that is kept, one at a time for each connection, and
   * its `write` puts the new one on the disk before it is known what it allows. Without it the key has just come, is not kept yet, and the new one is given back in `key`.
   * `fresh`, not the one of before.
   */
  const accessOf = ({ key, registration, what, signal, may, renewing = (work) => work(key) }, fresh = false) => renewing(async (current, write) => {
    for (const [mark, one] of held) if (one.until <= now()) held.delete(mark);
    const mark = markOf(registration, what, current), one = held.get(mark);
    if (one && !fresh) return { access: one.access, again: true };
    held.delete(mark);
    const { access, lasts, key: next } = await page.renew({ registration, key: current, what, signal, may, write });
    if (what === "read") held.set(markOf(registration, what, next ?? current), { access, until: now() + Math.min(lasts, HOUR) - EARLY });
    return { access, key: next };
  });
  /** Enters to read, and looks at the inbox: its mailbox opens, and this is its folder. */
  async function enter(o) {
    const asked = { ...o, what: "read" }, ways = { account: o.account, signal: o.signal, may: o.may };
    // Somebody of the company without a mailbox there.
    const look = (access) => call("/me/mailFolders/inbox" + query({ select: "id" }), { ...ways, access }).catch((error) => { throw error.code === "gone" ? new Failure("not_allowed") : error; });
    let got = await accessOf(asked), inbox;
    try { inbox = await look(got.access); } catch (error) {
      if (!error.refused || !got.again) throw error;
      // The access of before ended early: the company, or its person, may have changed something. With the key it is known what.
      got = await accessOf(asked, true);
      inbox = await look(got.access);
    }
    if (typeof inbox.id !== "string" || !inbox.id) throw new Failure("unreachable");
    /** It can also end half way: then another one is asked for, once, for all that is being asked at that moment. */
    let again = null;
    const use = (route) => call(route, { ...ways, access: got.access }).catch(async (error) => {
      if (!error.refused) throw error;
      again ??= accessOf(asked, true).then((next) => { got = next; });
      await again;
      return call(route, { ...ways, access: got.access });
    });
    return { key: got.key ?? null, inbox: inbox.id, use };
  }

  return {
    // `names`: it writes the name of who sends by itself, and nobody here knows which one.
    id, name, web: "https://outlook.office.com/", accepted, page, key: "replaced", limit: "provider", names: true, tie: [places.login, new URL(places.door).origin].join(" "), servers: [...new Set([places.login, places.door].map((one) => new URL(one).hostname))], tidy: (key) => key,
    /** Whether a key that has just come opens the mailbox, before it is kept. Whose it is was said by the page. `key`: the one to keep, that is already another. */
    async connect({ account, key, time, registration, may }) {
      const { key: next } = await enter({ account, key, registration, signal: until(time), may });
      return { account, key: next ?? key };
    },
    /** Gives `work` what can be done inside. `has`, what looks for the key in what comes from outside. */
    async open({ account, key, time, signal, has, registration, may, renewing }, work) {
      const { use, inbox } = await enter({ account, key, registration, signal: until(time, signal), may, renewing }), ahead = new Map();
      const routeOf = (message, more) => "/me/messages/" + encodeURIComponent(message) + more;
      /** One letter as Microsoft gives it. Longer than what is read of one: how it begins, that says that there is more. */
      const askFor = async (message, select) => {
        const said = await use(routeOf(message, query({ select, expand: `singleValueExtendedProperties($filter=id eq '${VERB}')` })));
        if (said.id !== message) throw new Failure("unreachable");
        if (said.parentFolderId !== inbox) throw new Failure("gone");
        return said;
      };
      async function contentOf(message, reply) {
        const ask = (select) => askFor(message, select + (reply ? ",internetMessageHeaders" : ""));
        const said = await ask(WHOLE).catch(async (error) => { if (!error.large) throw error; return { ...await ask(WHOLE.replace(",body,", ",")), cut: true }; });
        // Of what is attached, only how it is called is asked for.
        const files = said.hasAttachments === true ? listOf((await use(routeOf(message, "/attachments" + query({ select: "name,isInline" })))).value).filter(({ isInline }) => isInline !== true).map((one) => text(one.name)) : [];
        return { said, files };
      }
      /** The envelopes that came since that moment and are `wanted`, the newest first, until there are more than `most`. `whole`: there are no more. */
      async function came(since, most_, wanted, { folder = "inbox", select = LISTED, date = "receivedDateTime", pick = one => one.id } = {}) {
        const found = [];
        let next = "/me/mailFolders/" + folder + "/messages" + query({ select, filter: date + " ge " + new Date(since).toISOString().replace(/\.\d+Z$/, "Z"), orderby: date + " desc", top: String(Math.min(most, envelopes)) }), looked = 0;
        while (next && looked < envelopes && found.length <= most_) {
          const said = await use(next), some = listOf(said.value);
          // One page after another with nothing in them would never end.
          looked += Math.max(some.length, 50);
          found.push(...some.filter((one) => typeof one.id === "string" && wanted(one)).map((one) => ({ message: pick(one), at: Date.parse(one[date]) })));
          next = typeof said["@odata.nextLink"] === "string" ? said["@odata.nextLink"] : null;
        }
        return { found: found.sort((a, b) => b.at - a.at).slice(0, most_).map(({ message }) => message), whole: !next && found.length <= most_ };
      }
      const idOf = (said, message) => ({ ref: { message }, conversation: text(said.conversationId) || null, at: new Date(atOf(said)).toISOString() });
      // Microsoft writes what it checked without saying who wrote it, and then nobody can tell it from what a stranger wrote.
      const headOf = (said, from) => ({ from: { name: lineOf(from.name, 200), address: lineOf(from.address, 254) }, sender_check: "unknown", signed_by: null, subject: lineOf(said.subject, 300), message: text(said.internetMessageId) || null,
        answered: listOf(said.singleValueExtendedProperties).some((one) => text(one.id).toLowerCase() === VERB.toLowerCase() && ANSWERED.has(String(one.value))) });
      return work({
        async recent(options) {
          const sent = await use("/me/mailFolders/sentitems" + query({ select: "id" }));
          if (!sent.id || sent.id === inbox) throw new Failure("unreachable");
          const fields = LISTED + ",sentDateTime,parentFolderId,toRecipients,ccRecipients,bccRecipients,isDraft";
          const envelope = one => ({
            id: one.id, sent: one.parentFolderId === sent.id, from: senderOf(one).address,
            at: one.parentFolderId === sent.id ? Date.parse(one.sentDateTime) : atOf(one),
            to: ["toRecipients", "ccRecipients", "bccRecipients"].flatMap(key => listOf(one[key]).map(to => to.emailAddress?.address)),
          });
          const candidates = [];
          let complete = true;
          for (const folder of ["inbox", "sentitems"]) {
            const here = one => !one.isDraft && one.parentFolderId === (folder === "inbox" ? inbox : sent.id);
            const { found, whole } = await came(options.since, envelopes, here,
              { folder, select: fields, date: folder === "inbox" ? "receivedDateTime" : "sentDateTime", pick: envelope });
            candidates.push(...found);
            if (!whole) complete = false;
          }
          return recentOf({ ...options, account, has }, candidates, complete, async ({ id, sent: mine }) => {
            const get = extra => use(routeOf(id, query({ select: fields + ",subject,webLink," + extra })));
            const one = await get("body").catch(async error => { if (!error.large) throw error; return { ...await get("bodyPreview"), cut: true }; });
            if (one.id !== id || one.isDraft || one.parentFolderId !== (mine ? sent.id : inbox)) throw new Failure("gone");
            const html = !one.cut && text(one.body?.contentType).toLowerCase() === "html", content = text(one.cut ? one.bodyPreview : one.body?.content);
            const open = typeof one.webLink === "string" && one.webLink.length <= 2048 && /^https:\/\/outlook\.office(?:365)?\.com\/(?:owa|mail)\//.test(one.webLink) ? one.webLink : null;
            return { ...envelope(one), ...preview({ content, html, cut: one.cut, subject: one.subject, open }, bytes, has) };
          });
        },
        /** Which letters are from `who` in these days, the newest first. `complete`: there are no more. Nothing of who is asked for goes to Microsoft: it is compared here. */
        async search({ who, days, most: wanted }) {
          const { found, whole } = await came(now() - days * DAY, wanted, (one) => isFrom(who, senderOf(one)));
          // Everything has to fit in one question of an agent, so they are not asked for one after another.
          await Promise.all(found.map(async (message) => ahead.set(message, await contentOf(message).then((said) => ({ said }), (error) => ({ error })))));
          return { refs: found.map((message) => ({ message })), complete: whole };
        },
        /** The letters that came since that moment, from anybody, the newest first: who, the subject, when, and whether it was answered. Of the text, nothing is asked for. `complete`: there are no more. */
        async list({ since, most: wanted }) {
          const latest = now() + AHEAD;
          let later = false;
          const { found, whole } = await came(since, wanted, (one) => atOf(one) <= latest || !(later = true));
          // Its pages say how to ask for the mark of what was answered of one letter, and not of a list.
          const all = await Promise.all(found.map((message) => askFor(message, HEAD).catch((error) => { if (error.code !== "gone") throw error; return null; }))), here = all.filter(Boolean);
          const letters = here.map((said) => {
            const from = senderOf(said), letter = idOf(said, said.id);
            return has && headed(from, said.subject).some((one) => typeof one === "string" && has(one)) ? { ...letter, secret: true } : { ...letter, ...headOf(said, from), text: null, attachments: [] };
          });
          return { letters, complete: whole && !later && here.length === all.length };
        },
        /** One letter, whole but for what is attached. It is `gone` if it is not in the inbox any more. */
        async read(ref, reply = false) {
          const { said: whole, error } = !reply && ahead.get(ref.message) || { said: await contentOf(ref.message, reply) };
          if (error) throw error;
          const { said, files } = whole, from = senderOf(said), content = text(said.cut ? said.bodyPreview : said.body?.content), html = !said.cut && text(said.body?.contentType).toLowerCase() === "html", body = Buffer.from(content);
          const letter = idOf(said, ref.message);
          const words = body.length ? readable(body.subarray(0, bytes), { type: html ? "text/html" : "text/plain", charset: "utf-8", truncated: body.length > bytes || Boolean(said.cut), has }) : null;
          // As in any other mail: one with the key of this mailbox inside is not given to anybody.
          if (body.length && !words || has && [...headed(from, said.subject), ...files, content].some((one) => typeof one === "string" && has(one))) return { ...letter, secret: true };
          const thread = reply ? threadOf(from.address, listOf(said.internetMessageHeaders).map((one) => [text(one.name), text(one.value).replace(/\r?\n[ \t]+/g, " ")])) : null;
          return { ...letter, ...headOf(said, from), text: words, attachments: files.map((one) => lineOf(one, 120) ?? "sin nombre"), ...(thread ? { thread } : {}) };
        },
      });
    },
    /** Microsoft asks nothing between an agent and its person. */
    question: async () => null,
    /** Without a letter it only signs in, and gives the key to keep. */
    send: sends ? async ({ account, key, time, signal, registration, may, renewing, message, beforeData }) => {
      const stop = until(time, signal), { access, key: next } = await accessOf({ key, registration, what: "send", signal: stop, may, renewing }, true);
      if (!message) return { key: next ?? key };
      const mime = Buffer.from(messageOf({ ...message, name: null }));
      await call("/me/sendMail", { account, access, signal: stop, may, before: beforeData, mime });
    } : null,
  };
}
