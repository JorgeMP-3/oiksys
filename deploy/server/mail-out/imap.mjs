// What is read of a mailbox by IMAP, and how (docs/contracts/oiksys-mail-v1.md, section 4). The mailbox is opened to be looked at (EXAMINE) and
// each part is asked for without marking it (BODY.PEEK), so what was not read is still not read.
// Based on `correo/` of the previous OikSys, of the same owner. How one signs in is in imap-session.mjs.
import { Failure } from "./failure.mjs";
import { serverOf, session } from "./imap-session.mjs";
import { recentOf } from "./recent.mjs";
import { AHEAD, headed, isFrom, lineOf, readable, senderCheck, threadOf, unpacked } from "./letter.mjs";

const DAY = 86400_000, FOLDER = "INBOX";
/** How many envelopes are looked at, how many at a time, and how much of the text of each letter comes. */
const LOOK = { envelopes: 2000, batch: 250, bytes: 128 * 1024 };

/** The part of a letter with its text, and the names of what is attached, which is never asked for. `names`, as they came. */
export function partsOf(structure) {
  const attachments = [], names = [], texts = [], left = [structure];
  while (left.length) {
    const node = left.shift(), name = node.dispositionParameters?.filename ?? node.parameters?.name;
    if (node.childNodes?.length && node.type !== "message/rfc822") left.unshift(...node.childNodes);
    else if (node.disposition === "attachment" || name || !["text/plain", "text/html"].includes(node.type)) { attachments.push(lineOf(name, 120) ?? "sin nombre"); names.push(name); }
    else texts.push({ part: node.part ?? "1", type: node.type, charset: node.parameters?.charset, encoding: (node.encoding ?? "").toLowerCase() });
  }
  return { text: texts.find(({ type }) => type === "text/plain") ?? texts[0] ?? null, attachments, names };
}

/**
 * A provider: what OikSys asks of any mail, whoever keeps it (section 4).
 * `key`, how its key lives; `limit`, who makes sure that it only reads: here the key opens everything, and the limit is of OikSys.
 * `receiver`, the name with which its server says what it checked of who sends, or null if nobody has seen it.
 * @param {{ address: string, receiver?: string | null, tls?: object, now?: () => number, look?: object }} o
 */
export function imap({ address, receiver = serverOf(address).host, tls, now = Date.now, look = {} }) {
  const { envelopes, batch, bytes } = { ...LOOK, ...look };
  /** Who a letter says that sends it, and what its server checked of that. With more than one author nobody is checked. */
  const sentBy = (from, more, headers) => ({ from: { name: lineOf(from.name, 200), address: lineOf(from.address, 254) }, ...senderCheck(more.length ? null : from.address, headers, receiver) });
  return {
    key: "fixed", limit: "oiksys",
    /** Whether a key opens a mailbox, and which one. By IMAP it is the one that was asked for: nothing says another. */
    connect: ({ account, key, time, may }) => session({ address, tls, account, key, time, may }, () => ({ account })),
    /** Gives `work` what can be done inside. `has`, what looks for the key in what comes from outside. */
    open: ({ account, key, time, signal, has, may }, work) => session({ address, tls, account, key, time, signal, may }, async (client) => {
      const box = await client.mailboxOpen(FOLDER, { readOnly: true }), validity = String(box.uidValidity);
      if (!box.readOnly) throw new Failure("unreachable");
      /** The letters that came since the day of a moment, the last ones to enter first, and no more than are looked at. */
      async function came(since, current = box) {
        // A mailbox with nothing does not take a search in every server.
        const all = current.exists ? await client.search({ since: new Date(since) }, { uid: true }) : [];
        if (!Array.isArray(all)) throw new Failure("unreachable");
        return { all, uids: [...all].sort((a, b) => b - a).slice(0, envelopes) };
      }
      async function contentOf({ uid, bodyStructure }, original = false) {
        const { text, attachments, names } = partsOf(bodyStructure ?? { type: "text/plain" });
        const got = text && (await client.fetchOne(String(uid), { bodyParts: [{ key: text.part, start: 0, maxLength: bytes }] }, { uid: true }))?.bodyParts?.get(text.part);
        if (original && text && !got) throw new Failure("gone");
        const body = got && unpacked(got, text.encoding), words = body ? readable(body, { ...text, truncated: got.length >= bytes, has, original }) : null;
        return { body, words, attachments, names };
      }
      return work({
        /** The server flag is authoritative. ImapFlow's specialUse can also be a guess from a folder name. */
        async recent(options) {
          const marked = (await client.list()).filter(({ flags, path }) => path.toUpperCase() !== FOLDER && [...flags].some(flag => flag.toLowerCase() === "\\sent"));
          const sent = marked.length === 1 ? marked[0].path : null, candidates = [];
          let complete = Boolean(sent);
          async function select(folder) {
            const opened = client.mailbox?.path === folder ? client.mailbox : await client.mailboxOpen(folder, { readOnly: true });
            if (!opened.readOnly || opened.path !== folder) throw new Failure("unreachable");
            return opened;
          }
          const envelopeOf = ({ envelope, uid, internalDate }, folder) => ({
            uid, folder, sent: folder !== FOLDER, at: new Date(internalDate).getTime(),
            from: envelope?.from?.length === 1 ? envelope.from[0].address : null,
            to: ["to", "cc", "bcc"].flatMap(key => (envelope?.[key] ?? []).map(one => one.address)),
          });
          const fields = { uid: true, internalDate: true, envelope: true };
          for (const folder of [FOLDER, sent].filter(Boolean)) {
            const current = await select(folder), { uids, all } = await came(options.since - DAY, current);
            if (uids.length !== all.length) complete = false;
            for (let at = 0; at < uids.length; at += batch) {
              const ids = uids.slice(at, at + batch), some = await client.fetchAll(ids.join(","), fields, { uid: true });
              if (ids.length !== some.length) complete = false;
              for (const one of some) candidates.push({ ...envelopeOf(one, folder), validity: current.uidValidity });
            }
          }
          return recentOf({ ...options, account, has }, candidates, complete, async ({ uid, folder, validity }) => {
            if ((await select(folder)).uidValidity !== validity) throw new Failure("gone");
            const one = await client.fetchOne(String(uid), { ...fields, bodyStructure: true, ...(folder === FOLDER && { headers: ["authentication-results"] }) }, { uid: true });
            if (one?.uid !== uid) throw new Failure("gone");
            const envelope = envelopeOf(one, folder), { body, words } = await contentOf(one, true), subject = one.envelope?.subject;
            const secret = Boolean(body && !words || has && (has(JSON.stringify(one.envelope)) || body && has(body) || subject && has(subject)));
            return { ...envelope, ...senderCheck(envelope.from, one.headers, receiver), subject, text: words, secret };
          });
        },
        /** Which letters are from `who` in these days, the newest first. `complete`: there are no more. */
        async search({ who, days, most }) {
          const { all, uids } = await came(now() - days * DAY), found = [];
          for (let at = 0; at < uids.length && found.length <= most; at += batch) {
            const some = await client.fetchAll(uids.slice(at, at + batch).join(","), { uid: true, envelope: true }, { uid: true });
            found.push(...some.filter(({ envelope }) => envelope?.from?.some((one) => isFrom(who, one))).map(({ uid }) => uid).sort((a, b) => b - a));
          }
          return { refs: found.slice(0, most).map((uid) => ({ folder: FOLDER, validity, uid })), complete: found.length <= most && all.length === uids.length };
        },
        /** The letters that came since that moment, from anybody, the newest first: who, the subject, when, and whether it was answered. Of the text, nothing is asked for. `complete`: there are no more. */
        async list({ since, most }) {
          // The server counts by days, and by the ones of its own place: it is asked for one more, and the hour is looked at here.
          const { all, uids } = await came(since - DAY), when = new Map(), latest = now() + AHEAD;
          let later = false;
          for (let at = 0; at < uids.length; at += batch) {
            for (const { uid, internalDate } of await client.fetchAll(uids.slice(at, at + batch).join(","), { uid: true, internalDate: true }, { uid: true })) {
              const at = new Date(internalDate).getTime();
              if (at > latest) later = true; else if (at >= since) when.set(uid, at);
            }
          }
          // One that was put back in the inbox enters last, and came when it came.
          const found = [...when].sort(([a, at], [b, then]) => then - at || b - a), chosen = found.slice(0, most).map(([uid]) => uid);
          const some = chosen.length ? await client.fetchAll(chosen.join(","), { uid: true, envelope: true, internalDate: true, flags: true, headers: ["authentication-results"] }, { uid: true }) : [], byUid = new Map(some.map((one) => [one.uid, one]));
          const letters = chosen.filter((uid) => byUid.has(uid)).map((uid) => {
            const { envelope, internalDate, headers, flags } = byUid.get(uid), [from = {}, ...more] = envelope?.from ?? [], letter = { ref: { folder: FOLDER, validity, uid }, conversation: null, at: new Date(internalDate).toISOString() };
            if (has && (has(JSON.stringify(envelope ?? {})) || headed(from, envelope?.subject).some((one) => typeof one === "string" && has(one)))) return { ...letter, secret: true };
            return { ...letter, ...sentBy(from, more, headers), subject: lineOf(envelope?.subject, 300), text: null, attachments: [], message: envelope?.messageId ?? null, answered: flags?.has("\\Answered") === true };
          });
          return { letters, complete: !later && found.length <= most && letters.length === chosen.length && all.length === uids.length };
        },
        /** One letter, whole but for what is attached. It is `gone` if somebody moved or deleted it, or if the server counts again. */
        async read({ folder, validity: then, uid }, reply = false) {
          const one = folder === FOLDER && then === validity && box.exists
            && await client.fetchOne(String(uid), { uid: true, envelope: true, internalDate: true, flags: true, bodyStructure: true, headers: ["authentication-results", ...reply ? ["from", "message-id", "references"] : []] }, { uid: true });
          if (!one) throw new Failure("gone");
          const { envelope, internalDate } = one, { body, words, attachments, names } = await contentOf(one), [from = {}, ...more] = envelope?.from ?? [];
          const letter = { ref: { folder, validity, uid }, conversation: null, at: new Date(internalDate).toISOString() };
          // A letter with the key of this mailbox inside, such as the one that welcomes its owner, is not given to anybody. It is looked for in what came
          // and in each thing that is given, before it is cut: a page writes a key in many ways, and only its text says what is read.
          if (body && !words || has && (has(JSON.stringify([envelope, attachments])) || body && has(body) || [...headed(from, envelope?.subject), ...names].some((one) => typeof one === "string" && has(one)))) return { ...letter, secret: true };
          if (reply && !more.length) {
            // An envelope may have been shortened or repaired.
            const thread = threadOf(from.address, one.headers.toString().replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/).map((line) => [line.slice(0, line.indexOf(":")), line.slice(line.indexOf(":") + 1)]));
            if (thread) letter.thread = thread;
          }
          return { ...letter, ...sentBy(from, more, one.headers), subject: lineOf(envelope?.subject, 300), text: words, attachments, message: envelope?.messageId ?? null, answered: one.flags?.has("\\Answered") === true };
        },
      });
    }),
  };
}
