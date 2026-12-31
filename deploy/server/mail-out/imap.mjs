// What is read of a mailbox by IMAP, and how (docs/contracts/oiksys-mail-v1.md, section 4). The mailbox is opened to be looked at (EXAMINE) and
// each part is asked for without marking it (BODY.PEEK), so what was not read is still not read.
// Based on `correo/` of the previous OikSys, of the same owner. How one signs in is in imap-session.mjs.
import { Failure } from "./failure.mjs";
import { serverOf, session } from "./imap-session.mjs";
import { isFrom, lineOf, readable, senderCheck, unpacked } from "./letter.mjs";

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
  return {
    key: "fixed", limit: "oiksys",
    /** Whether a key opens a mailbox, and which one. By IMAP it is the one that was asked for: nothing says another. */
    connect: ({ account, key, time, may }) => session({ address, tls, account, key, time, may }, () => ({ account })),
    /** Gives `work` what can be done inside. `has`, what looks for the key in what comes from outside. */
    open: ({ account, key, time, signal, has, may }, work) => session({ address, tls, account, key, time, signal, may }, async (client) => {
      const box = await client.mailboxOpen(FOLDER, { readOnly: true }), validity = String(box.uidValidity);
      if (!box.readOnly) throw new Failure("unreachable");
      return work({
        /** Which letters are from `who` in these days, the newest first. `complete`: there are no more. */
        async search({ who, days, most }) {
          // A mailbox with nothing does not take a search in every server.
          const all = box.exists ? await client.search({ since: new Date(now() - days * DAY) }, { uid: true }) : [], found = [];
          if (!Array.isArray(all)) throw new Failure("unreachable");
          const uids = [...all].sort((a, b) => b - a).slice(0, envelopes);
          for (let at = 0; at < uids.length && found.length <= most; at += batch) {
            const some = await client.fetchAll(uids.slice(at, at + batch).join(","), { uid: true, envelope: true }, { uid: true });
            found.push(...some.filter(({ envelope }) => envelope?.from?.some((one) => isFrom(who, one))).map(({ uid }) => uid).sort((a, b) => b - a));
          }
          return { refs: found.slice(0, most).map((uid) => ({ folder: FOLDER, validity, uid })), complete: found.length <= most && all.length === uids.length };
        },
        /** One letter, whole but for what is attached. It is `gone` if somebody moved or deleted it, or if the server counts again. */
        async read({ folder, validity: then, uid }, reply = false) {
          const one = folder === FOLDER && then === validity && box.exists
            && await client.fetchOne(String(uid), { uid: true, envelope: true, internalDate: true, flags: true, bodyStructure: true, headers: ["authentication-results", ...reply ? ["from", "message-id", "references"] : []] }, { uid: true });
          if (!one) throw new Failure("gone");
          const { envelope, internalDate } = one, { text, attachments, names } = partsOf(one.bodyStructure ?? { type: "text/plain" }), [from = {}, ...more] = envelope?.from ?? [];
          const got = text && (await client.fetchOne(String(uid), { bodyParts: [{ key: text.part, start: 0, maxLength: bytes }] }, { uid: true }))?.bodyParts?.get(text.part);
          const body = got && unpacked(got, text.encoding), letter = { ref: { folder, validity, uid }, conversation: null, at: new Date(internalDate).toISOString() };
          const words = body ? readable(body, { ...text, truncated: got.length >= bytes, has }) : null;
          // A letter with the key of this mailbox inside, such as the one that welcomes its owner, is not given to anybody. It is looked for in what came
          // and in each thing that is given, before it is cut: a page writes a key in many ways, and only its text says what is read.
          if (body && !words || has && (has(JSON.stringify([envelope, attachments])) || body && has(body) || [envelope?.subject, from.name, from.address, ...names].some((one) => typeof one === "string" && has(one)))) return { ...letter, secret: true };
          if (reply && !more.length && from.address === lineOf(from.address, 254)) {
            // An envelope may have been shortened or repaired. Only accept one unambiguous original From.
            const headers = one.headers.toString().replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/);
            const values = name => headers.filter(line => line.toLowerCase().startsWith(name + ":")).map(line => line.slice(name.length + 1).trim());
            const [author, ...others] = values("from"), [id, ...ids] = values("message-id");
            if (author && !others.length && (author === from.address || /^[^<>@,]*<[^<>]+>$/.test(author) && author.endsWith("<" + from.address + ">"))
              && !ids.length && id && id.length <= 254 && /^<[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+>$/.test(id)) {
              letter.thread = { id, references: values("references").join(" ").split(/\s+/).filter(value => /^<[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+>$/.test(value) && value.length <= 254).slice(-20) };
            }
          }
          return { ...letter, from: { name: lineOf(from.name, 200), address: lineOf(from.address, 254) }, ...senderCheck(more.length ? null : from.address, one.headers, receiver),
            subject: lineOf(envelope?.subject, 300), text: words, attachments, message: envelope?.messageId ?? null, answered: one.flags?.has("\\Answered") === true };
        },
      });
    }),
  };
}
