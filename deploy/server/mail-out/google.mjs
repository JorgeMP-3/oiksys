// The mail of Google: a company with Workspace, or an account that only signs in with the page of Google (docs/contracts/oiksys-mail-v1.md, «Google»). It is a provider as the ones of
// a password (providers.mjs), with a page of its own. It reads and sends by the door that Google has made for agents, with four of its actions and no other.
import { Failure } from "./failure.mjs";
import { DENY, doorOf } from "./google-door.mjs";
import { AHEAD, askedOf, headed, isFrom, lineOf, readable } from "./letter.mjs";
import { pageOf } from "./sign-in.mjs";
import { preview, recentOf } from "./recent.mjs";

const DAY = 86400_000, SCOPE = "https://www.googleapis.com/auth/";
/** Where it goes, from the pages of Google, and nowhere else. The first one is only opened by the browser of the person. */
export const PLACES = { authorize: "https://accounts.google.com/o/oauth2/v2/auth", token: "https://oauth2.googleapis.com/token", revoke: "https://oauth2.googleapis.com/revoke", userinfo: "https://openidconnect.googleapis.com/v1/userinfo", door: "https://gmailmcp.googleapis.com/mcp/v1" };
/**
 * How many pages of conversations are looked at and how many come in each one, how many long conversations are asked for whole, for the letters of somebody and for the ones of these days (`every`), how many letters
 * are asked for at a time, and how much of the text of each one is read.
 */
const LOOK = { pages: 3, page: 50, whole: 10, every: 30, together: 5, bytes: 128 * 1024 };
/** What Google counts for each action, and how much of the day one mailbox may take. Google gives 5,000 a day to the whole company, so an agent that does not stop asking leaves the others without mail. */
const COSTS = { search_threads: 10 }, SHARE = 1500;
/** The three actions of an agent that reads, in the order in which they are tried so that Google asks what it wants to ask: each one can have its own question. */
const READS = ["search_threads", "get_thread", "get_message"];
/** How long Google keeps an answer that lasts, in days, and where its person takes it back before (its guide of confirmations, 31 December 2026). */
const SAVED = { days: 90, at: "https://studio.workspace.google.com/settings" };

/** What Google is asked for. It finds whole words, and nobody knows whether it minds the accents: it is asked with them and without. Which letters are of whom is decided here, with what comes. Null: nobody is called that. */
export function queryOf(who, days) {
  const asked = who.trim().toLowerCase(), since = `in:inbox newer_than:${days}d `;
  // Nothing of what is asked gets out of its quotes: there are only letters, numbers and what an address has.
  if (asked.includes("@")) return /^[a-z0-9._+-]+@[a-z0-9.-]+$/.test(asked) ? since + `from:"${asked}"` : null;
  const count = new Set(askedOf(who)), terms = asked.normalize("NFC").split(/[^\p{L}\p{M}\p{N}]+/u).flatMap((word) => {
    const ways = [...new Set([word, ...askedOf(word)])].filter(Boolean);
    return ways.some((way) => count.has(way)) ? [ways.length > 1 ? `{${ways.map((way) => `from:"${way}"`).join(" ")}}` : `from:"${ways[0]}"`] : [];
  });
  return terms.length ? since + [...new Set(terms)].join(" ") : null;
}

const listOf = (value) => (Array.isArray(value) ? value.filter((one) => one && typeof one === "object") : []), has = (one, label) => Array.isArray(one.labelIds) && one.labelIds.includes(label), same = (one, other) => String(one ?? "").toLowerCase() === String(other ?? "").toLowerCase();
/** Who sends it: the address, and the name that they gave themselves. */
const senderOf = ({ sender, addressDisplayNames }) => ({ address: String(sender ?? ""), name: String(listOf(addressDisplayNames).find(({ emailAddress }) => same(emailAddress, sender))?.displayName ?? "") });
/** When it came, by the clock of Google if it says it. */
function atOf({ internalDate, date }) {
  const at = /^\d{1,15}$/.test(String(internalDate ?? "")) ? Number(internalDate) : Date.parse(date);
  if (!Number.isFinite(at)) throw new Failure("unreachable");
  return at;
}

/**
 * @param {{ id?: string, name?: string, sends: boolean, accepted?: boolean, places?: object, fetchImpl?: Function, now?: () => number, look?: object }} o
 *   `sends`, whether anything may be submitted; `share`, how much of the day of the company one mailbox may take; `places`, another Google, for a rehearsal
 */
export function google({ id = "google", name = "Google", sends, accepted = false, places = PLACES, fetchImpl, now = Date.now, look = {}, share = SHARE }) {
  const { pages, page: most, whole: long, every, together, bytes } = { ...LOOK, ...look }, call = doorOf({ address: places.door, fetchImpl });
  const page = pageOf({ ...places, issuers: ["https://accounts.google.com", "accounts.google.com"], does: { read: SCOPE + "gmail.readonly", send: SCOPE + "gmail.send" }, client: /^[\w-]{1,200}\.apps\.googleusercontent\.com$/, tries: true, fetchImpl, now,
    // So that the key lasts, and it comes also the second time. What was allowed before is not added.
    more: { access_type: "offline", prompt: "consent", include_granted_scopes: "false" } });
  /** Everything has to fit in one question of an agent, so it is not asked for one after another. */
  const inGroups = async (all, work) => { for (let n = 0; n < all.length; n += together) await Promise.all(all.slice(n, n + together).map(work)); };
  const taken = new Map();
  /** Counts what is asked for a mailbox to be read, by the day. What its person sends is not counted. */
  function count(account, action) {
    const day = Math.floor(now() / DAY), one = taken.get(account), spent = (one?.day === day ? one.spent : 0) + (COSTS[action] ?? 1);
    if (spent > share) throw new Failure("try_later");
    taken.set(account, { day, spent });
  }
  const until = (time, signal) => (signal ? AbortSignal.any([AbortSignal.timeout(time), signal]) : AbortSignal.timeout(time));
  /** Enters to read. Google may want to ask its person first: an agent does not wait for that. If no answer to it lasts, asking them again and again would be of no use: it is their company that has to allow it (`asks`). */
  async function enter({ account, key, registration, signal, may }) {
    const { access } = await page.renew({ registration, key, what: "read", signal, may });
    return async (action, values) => { count(account, action); const { said, asks } = await call(action, values, { access, signal, may }); if (asks) throw asks.choices.some(({ lasts }) => lasts) ? new Failure("needs_confirmation") : new Failure("not_allowed", { asks: true }); return said; };
  }

  return {
    id, name, web: "https://mail.google.com/", accepted, page, saved: SAVED, key: "renewable", limit: "provider", names: true, tie: [...new Set([places.token, places.door].map((one) => new URL(one).origin))].join(" "),
    servers: [...new Set([places.authorize, places.token, places.userinfo, places.door].map((one) => new URL(one).hostname))], tidy: (key) => key,
    /** Whether a key that has just come opens the mailbox by the door, before it is kept. Whose it is was said by the page. */
    async connect({ account, key, time, registration, may }) {
      const use = await enter({ account, key, registration, signal: until(time), may });
      // If Google wants to ask something first, the key is good, and its person answers it afterwards (`question`).
      await use("search_threads", { query: "in:inbox", pageSize: 1, view: "THREAD_VIEW_IDS_ONLY" }).catch((error) => { if (error.code !== "needs_confirmation" && !error.asks) throw error; });
      return { account };
    },
    /** Gives `work` what can be done inside. `has`, what looks for the key in what comes from outside. */
    async open({ account, key, time, signal, has: found, registration, may }, work) {
      const use = await enter({ account, key, registration, signal: until(time, signal), may }), threads = new Map(), ahead = new Map(), parts = new Set();
      const whole = async (thread, messageFormat = "METADATA_ONLY") => { const { messages } = await use("get_thread", { threadId: thread, messageFormat }); threads.set(thread, listOf(messages)); parts.delete(thread); return threads.get(thread); };
      /** Brings the conversations of a question into `threads`, the long ones whole and `long` of them at most, and says whether there is nothing else. `parts`: of which ones something is missing. `format`: how much comes of each letter. */
      async function gather(query, long, format = "METADATA_ONLY") {
        const longer = [];
        let complete = true, next;
        for (let n = 0; n < pages && (n === 0 || next); n++) {
          const said = await use("search_threads", { query, pageSize: most, view: "THREAD_VIEW_" + format, ...(next ? { pageToken: next } : {}) });
          next = typeof said.nextPageToken === "string" ? said.nextPageToken : null;
          // Google keeps some to itself (what it takes for a fraud, or a rule of the company), and says how many at least.
          if (said.omittedContent) complete = false;
          for (const { id: thread, messages, messageCount } of listOf(said.threads)) {
            threads.set(thread, listOf(messages));
            // Of a long conversation only some come. Without the rest, one of theirs could be missing.
            if (messageCount > threads.get(thread).length) { longer.push(thread); parts.add(thread); }
          }
        }
        if (longer.length > long) complete = false;
        await inGroups(longer.slice(0, long), (thread) => whole(thread, format).catch((error) => { if (error.code !== "gone") throw error; threads.delete(thread); complete = false; }));
        return complete && !next;
      }
      /** Google does not mark what was answered. That its person wrote to them after it, in the same conversation, is the same. Null: something of that conversation is missing, and it could be that. */
      const answeredIn = (thread, around, at, address) => around.some((one) => has(one, "SENT") && atOf(one) > at && [...one.toRecipients ?? [], ...one.ccRecipients ?? []].some((to) => same(to, address))) || (parts.has(thread) ? null : false);
      // By this door the signature that Google checked comes only with some letters, and nobody has seen how Google calls itself there. So none is said to be checked.
      const sentBy = (from) => ({ from: { name: lineOf(from.name, 200), address: lineOf(from.address, 254) }, sender_check: "unknown", signed_by: null });
      /** Whether the key of this mailbox, or something else that opens, is in any of these texts. */
      const filled = (all) => Boolean(found) && all.some((one) => typeof one === "string" && found(one));
      async function contentOf(messageId) {
        try { return await use("get_message", { messageId, messageFormat: "FULL_CONTENT" }); } catch (error) {
          if (!error.large) throw error;
          // Longer than what is read of a letter: how it begins, that says that there is more.
          const { snippet, ...rest } = await use("get_message", { messageId, messageFormat: "MINIMAL" });
          return { ...rest, plaintextBody: snippet, cut: true };
        }
      }
      return work({
        /** Search by folder and day only. A matching thread may also contain mail of other people or other folders. */
        async recent(options) {
          const complete = await gather(`{in:inbox in:sent} newer_than:${Math.ceil((now() - options.since) / DAY) + 1}d`, every);
          const envelope = one => ({
            id: one.id, at: atOf(one), sent: has(one, "SENT"), from: one.sender,
            to: ["toRecipients", "ccRecipients", "bccRecipients"].flatMap(key => one[key] ?? []),
          });
          const included = one => (has(one, "INBOX") || has(one, "SENT")) && !["DRAFT", "SPAM", "TRASH"].some(label => has(one, label));
          const candidates = [...threads.values()].flatMap(messages => messages.filter(included).map(envelope));
          return recentOf({ ...options, account, has: found }, candidates, complete, async ({ id }) => {
            const one = await contentOf(id);
            if (one.id !== id || !included(one)) throw new Failure("gone");
            const html = Boolean(!one.plaintextBody?.trim() && one.htmlBody);
            const open = typeof one.viewUrl === "string" && one.viewUrl.length <= 2048 && /^https:\/\/mail\.google\.com\/mail\//.test(one.viewUrl) ? one.viewUrl : null;
            return { ...envelope(one), ...preview({ content: String((html ? one.htmlBody : one.plaintextBody) ?? ""), html, cut: one.cut, subject: one.subject, open }, bytes, found) };
          });
        },
        /** Which letters are from `who` in these days, the newest first. `complete`: there are no more. */
        async search({ who, days, most: wanted }) {
          const query = queryOf(who, days), since = now() - days * DAY, letters = [];
          if (!query) return { refs: [], complete: true };
          const complete = await gather(query, long);
          for (const [thread, messages] of threads) for (const one of messages) if (has(one, "INBOX") && isFrom(who, senderOf(one)) && atOf(one) >= since) letters.push({ ref: { thread, message: String(one.id) }, at: atOf(one) });
          const refs = letters.sort((a, b) => b.at - a.at).slice(0, wanted).map(({ ref }) => ref);
          await inGroups(refs, async ({ message }) => ahead.set(message, await contentOf(message).then((said) => ({ said }), (error) => ({ error }))));
          return { refs, complete: complete && letters.length <= wanted };
        },
        /** The letters that came since that moment, from anybody, the newest first: who, the subject, when, and whether it was answered. Of the text, nothing is asked for. `complete`: there are no more. */
        async list({ since, most: wanted }) {
          // Its pages do not say where one of its days begins: it is asked for one more, and the hour is looked at here.
          const complete = await gather(`in:inbox newer_than:${Math.ceil((now() - since) / DAY) + 1}d`, every, "MINIMAL");
          const all = [...threads].flatMap(([thread, messages]) => messages.filter((one) => has(one, "INBOX")).map((one) => ({ one, thread, at: atOf(one) }))), latest = now() + AHEAD;
          const found = all.filter(({ at }) => at >= since && at <= latest).sort((a, b) => b.at - a.at);
          const letters = found.slice(0, wanted).map(({ one, thread, at }) => {
            const from = senderOf(one), letter = { ref: { thread, message: String(one.id) }, conversation: thread, at: new Date(at).toISOString() };
            if (filled(headed(from, one.subject))) return { ...letter, secret: true };
            return { ...letter, ...sentBy(from), subject: lineOf(one.subject, 300), text: null, attachments: [], message: String(one.id), answered: answeredIn(thread, threads.get(thread), at, from.address) };
          });
          return { letters, complete: complete && found.length <= wanted && all.every(({ at }) => at <= latest) };
        },
        /** One letter, whole but for what is attached. It is `gone` if it is not in the inbox any more. */
        async read(ref, reply = false) {
          const around = threads.get(ref.thread) ?? await whole(ref.thread), known = around.find((one) => one.id === ref.message);
          if (!known || !has(known, "INBOX")) throw new Failure("gone");
          const { said, error } = ahead.get(ref.message) ?? { said: await contentOf(ref.message) };
          if (error) throw error;
          if (said.id !== ref.message) throw new Failure("unreachable");
          const from = senderOf(said), at = atOf({ internalDate: said.internalDate ?? known.internalDate, date: said.date ?? known.date }), letter = { ref, conversation: ref.thread, at: new Date(at).toISOString() };
          const files = listOf(said.attachments).map(({ filename }) => filename), html = !said.plaintextBody?.trim() && said.htmlBody, body = Buffer.from(String((html ? said.htmlBody : said.plaintextBody) ?? ""));
          const text = body.length ? readable(body.subarray(0, bytes), { type: html ? "text/html" : "text/plain", charset: "utf-8", truncated: body.length > bytes || Boolean(said.cut), has: found }) : null;
          // As in any other mail: one with the key of this mailbox inside is not given to anybody.
          if (body.length && !text || filled([...headed(from, said.subject), ...files, said.plaintextBody, said.htmlBody])) return { ...letter, secret: true };
          return { ...letter, ...sentBy(from), subject: lineOf(said.subject, 300), text, attachments: files.map((one) => lineOf(one, 120) ?? "sin nombre"), message: ref.message, answered: answeredIn(ref.thread, around, at, from.address),
            ...(reply ? { thread: { conversation: ref.thread } } : {}) };
        },
      });
    },
    /**
     * What Google wants to ask its person before an agent can read, or null: it tries the same three things as an agent, in Spanish. `answer`, `{ again, choice }`, what they chose of the question before.
     * Only the answers that last are of use here, because an agent asks again. Without any, the company wants one for each letter. `more`, how many questions there can still be after this one.
     */
    async question({ account, key, time, days, registration, may, answer = null }) {
      const signal = until(time), { access } = await page.renew({ registration, key, what: "read", signal, may }), say = (action, values, more = null) => { count(account, action); return call(action, values, { access, signal, may, language: "es", answer: more }); };
      const shown = ({ text, title, choices, state }, action, values) => ({ text, title, choices: choices.filter(({ lasts }) => lasts), more: READS.length - 1 - READS.indexOf(action), again: { action, values, state } });
      if (answer) {
        const { action, values, state } = answer.again, { asks } = await say(action, values, { state, choice: answer.choice });
        if (asks) return shown(asks, action, values);
      }
      const values = { query: `in:inbox newer_than:${days}d`, pageSize: 20, view: "THREAD_VIEW_METADATA_ONLY" }, { said, asks } = await say(READS[0], values);
      if (asks) return shown(asks, READS[0], values);
      const letters = listOf(said.threads).flatMap(({ id: thread, messages }) => listOf(messages).map((one) => ({ ...one, thread }))).filter((one) => has(one, "INBOX")), own = "@" + account.split("@")[1];
      // The ones that come from another company are the ones that Google asks about.
      const one = letters.find(({ sender }) => !String(sender).toLowerCase().endsWith(own)) ?? letters[0];
      // The whole conversation is for a long one, and to prepare a reply.
      for (const [action, read] of one ? [[READS[1], { threadId: one.thread, messageFormat: "METADATA_ONLY" }], [READS[2], { messageId: one.id, messageFormat: "FULL_CONTENT" }]] : []) {
        const opened = await say(action, read);
        if (opened.asks) return shown(opened.asks, action, read);
      }
      return null;
    },
    /**
     * Without a letter it only signs in. Google writes who sends it and its identifier: it takes neither from us.
     * If Google wants to ask its person first, nothing has left, and it gives what it asks: `{ question, again }`. `answer`, `{ again, choice }`, what they chose of the question before, for the same letter.
     */
    send: sends ? async ({ account, signed = null, key, time, signal, registration, may, message, beforeData, answer = null }) => {
      const stop = until(time, signal), { access } = await page.renew({ registration, key, what: "send", signal: stop, may });
      if (!message) return;
      // Google sends from the mailbox of the account, whatever its address is now. Its person said yes to one address.
      const theirs = await page.who({ access, signal: stop, may });
      if (theirs?.address !== account || signed && theirs.id !== signed) throw new Failure("reconnect");
      const values = { to: [message.to], subject: message.subject, body: message.text, ...(message.thread ? { replyThreadId: message.thread.conversation } : {}) };
      // This call may send it already: whether Google asks is of the company, and is not known before. After a no it ends without sending, however Google says it and in whatever language.
      await beforeData();
      const { said, asks } = await call("send_message", values, { access, signal: stop, may, language: "es", answer: answer && { state: answer.again, choice: answer.choice } })
        .catch((error) => { throw answer?.choice === DENY && (error.undone || error.refused) ? Object.assign(Error("denied"), { code: "denied", undone: true }) : error; });
      // Only its person answers Google, and with any of the choices that it gives.
      if (asks) return { question: { title: asks.title, text: asks.text, choices: asks.choices.map((one) => (one.id === DENY ? { ...one, denies: true } : one)) }, again: asks.state };
      if (typeof said.id !== "string" || !said.id) throw new Failure("unreachable");
    } : null,
  };
}
