// Which providers of mail there are, and what each one is (docs/contracts/oiksys-mail-v1.md, section 3). **Where a key may go is decided here:**
// by the list that comes with the release and by what whoever installed accepted. Nothing that a person, a letter or an agent writes is an address here.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { google } from "./google.mjs";
import { imap } from "./imap.mjs";
import { microsoft } from "./microsoft.mjs";
import { smtp } from "./smtp.mjs";

/** The ones of the release where each person signs in with the page of the provider. The installer reads who they are in pages.json. */
const PAGES = [google, microsoft];
/** The one of `--outside`. What was connected before there were several is of it, and says nothing of any provider. */
export const OWN = "own";
/**
 * The ones that come with the release, from the pages of each provider. `signs`, the name with which its server writes what it checked of the sender
 * (`Authentication-Results`): null while nobody has seen it in a letter of there, and then the sender is said to be unchecked.
 * `spaces: false`, its keys have none, and its own page shows them in groups. `web`, where a person reads that mail in a browser, as the provider says it.
 */
export const LIST = JSON.parse(readFileSync(new URL("providers.json", import.meta.url), "utf8"));

/** What a person reads of a provider and where its keys go, ports included, in one word. The page gives back the one that it showed: with another name or another server it is another. */
export const stampOf = ({ name, tie }) => createHash("sha256").update(JSON.stringify([name, tie])).digest("hex").slice(0, 32);

// No name of a server has «_», so two addresses never give the same id. Until 6d4c1899 it was a hyphen, that they can have (`was`, keep.mjs).
const nameOf = (address) => new URL(address).hostname, placeOf = (address, sign = "_") => "at-" + new URL(address).host.replace(":", sign);
/**
 * One that is reached by IMAP and SMTP. Another way of signing in, with its own page and its own keys, is another function that gives the same (google.mjs).
 * `tie`: what its keys are tied to (keep.mjs), so that one does not open for any other server.
 */
function byPassword({ id, was = null, name, read, send, signs, spaces = true, accepted = false }, { tie = `${read} ${send}`, sends, tls }) {
  const { hostname: host, port } = new URL(send);
  const web = { "imap.ionos.es": "https://mail.ionos.es/", "imap.gmail.com": "https://mail.google.com/mail/" }[nameOf(read)];
  return { id, was, name, accepted, tie, web, servers: [...new Set([nameOf(read), host])], tidy: (key) => (spaces ? key : key.replace(/\s+/gu, "")),
    ...imap({ address: read, receiver: signs, tls }), send: sends ? smtp({ host, port: Number(port) || 465, tls }) : null };
}
/**
 * @param {{ outside?: string | null, more?: { name: string, read: string, send?: string }[], list?: object[], pages?: Function[], sends: boolean, tls?: object }} o
 *   `outside`, the server accepted with `--outside`; `more`, the ones accepted with `--mail`; `sends`, whether anything may be submitted; `tls`, how the accepted ones are checked. The ones of the list, always with the authorities that everybody trusts. `pages`, the ones with a page of their own
 */
export function providersOf({ outside = null, more = [], list = LIST, pages = PAGES, sends, tls }) {
  // It submits with the name that it reads from, and its keys are tied as they were when it was the only one.
  const alone = (read) => "smtps://" + nameOf(read);
  const all = [...outside ? [byPassword({ id: OWN, name: nameOf(outside), read: outside, send: alone(outside), signs: nameOf(outside), accepted: true }, { tie: outside, sends, tls })] : [],
    ...more.map(({ name, read, send }) => byPassword({ id: placeOf(read), was: placeOf(read, "-"), name, read, send: send ?? alone(read), signs: null }, { sends, tls })),
    ...list.map((one) => byPassword(one, { sends })), ...pages.map((one) => one({ sends }))];
  // Each one is asked for by its id, and a key would go to the last of two. It does not start, before it asks anybody for one.
  if (new Set(all.map(({ id }) => id)).size !== all.length) throw Error("two providers of mail with one id");
  return all;
}
