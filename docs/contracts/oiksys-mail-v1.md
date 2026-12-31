# A person reads, answers and writes mail with their agent: `oiksys.mail.v1`

Marta asks her agent «¿Qué me ha escrito Luis?» and it answers from her own mailbox. She connected it herself, on a page of OikSys.

**State** Buzón 1.4 reads through IMAP and submits replies and new letters through SMTP, with any provider that has both and a password. Tested with invented mail servers only: no real provider has been tried. Signing in with the page of Google or Microsoft is outside this version.

| Piece | What it does | Where |
|---|---|---|
| **Buzón** | The application: a place in the menu and what the agent reads. It has no key and no way to a mail server. Its health is good only if it can also ask the portal. Asked directly in its own network, as [the installer tries an update](../install.md), it only says that it is up | `deploy/mail` |
| **The way out of the mail** | The only program with the keys. It signs in, reads, submits what was approved and serves the page where a mailbox is connected | `deploy/server/mail-out` |
| **The portal** | Who asks, whether they may, and of whom they ask | `src/app-reads.mjs` |

It is apart from [the way out of the other programs](oiksys-way-out-v1.md): there a key goes in a header, a person has one account that somebody named, and each route is of a client. A mailbox is of a person and of no client. What is the same: where the keys are, their encryption, how the installer puts, copies and removes the container, and that neither the application nor the agent sees a key.

## 1. What is declared and accepted

The manifest has `servidor.correo` in the place of `salida`: `{"programa", "pasos"}`, the name that people read and how to make a key, in 1 to 6 steps. Its permissions are not by client, it has a page, and the actions `leer`, `responder` and `escribir`. A declaration of a reply or of a new letter with `smtp: 465` enables submission. Earlier declarations stay read-only. SMTP is with TLS from the first byte, port 465 unless the address says another. The installer describes this when reviewing each of the two.

**Which providers there can be** is decided by the release and by whoever installs. Which of them the people can choose, by whoever administers, in Buzón and by their names:

| Provider | Who accepts it | Its servers | At first |
|---|---|---|---|
| The ones of the [list](#the-list) | They come with the release | In the list | Off |
| `--outside imaps://NAME[:PORT]` | Whoever installs, once and for ever | It reads and sends with that name. Its name for the people is that one | On |
| `--mail "NAME" imaps://NAME[:PORT] [smtps://NAME[:PORT]]`, in `add-app` or later in `update-app`, up to eight | Whoever installs | It sends with the second one or, without it, with the first | Off |

An address has nothing behind and is a name, not a number. Without a port, 993 and 465. None can be changed or taken out later: keys are tied to it. It can be turned off. `imap://`, without encryption, only for `--outside` in a rehearsal (`LAB`). A new one cannot have the name of another, however it is written, the name of the server of `--outside`, a sign that is not drawn, or the reading server of another `--mail`: the people choose by the name, and a key would end in the wrong one. A later release can bring a name that was already given here, which stops nothing. Without `--outside`, Buzón goes only to the ones of the list, and the policy keeps `outside: "list"`.

`--private-outside` works as [for the others](oiksys-way-out-v1.md#private-https-destinations), with `imaps://`, for all that whoever installs accepted. Three things are different here, because the ones of the list are public. `host` can have the row of a server that is not accepted yet. The names that are not in it go to the public DNS. And the private authority is trusted for those servers only, never for one of the list.

## 2. What is kept

**A mailbox, a connection and a person are three things.**

| Thing | What it is |
|---|---|
| **Mailbox** | An address. It is of one person, or `shared`, of the company, such as `info` |
| **Connection** | A key that opens one mailbox, in one provider, to do one thing: `read` or `send`, each with its own state. `key` says how its key lives: `fixed`, `renewable`, or `replaced` at each use. `state` is `connected` or `refused` |
| **Reader** | A person to whom whoever administers gave a shared mailbox |

- A person has one mailbox of their own. One address is of one person or of the company, never of two.
- **An address goes back to its person.** Whoever knows a key, or a provider that lets people in with the address of another, can connect one that is not theirs. If the person who [proved that address to the portal](oiksys-permisos-v1.md) connects it, with a key that opens it, the connection of the other one ends, with its sending, and the administrator sees whose key may still work there. For anybody else, and for one of the company, it is `account_taken`. Until then, what the other one sends carries their own name beside that address.
- **Nobody else reads the mailbox of a person,** and neither does whoever administers. They see the shared ones, and connect them.
- The keys are files in `/var/lib/oiksys-keys/mail`, that no copy takes, with AES-256-GCM. The encryption key comes from the credential of the application. Each file is tied to the servers of its provider, its connection, mailbox and person: moved to another place, it does not open. Root of the server can open them. Its name is the id of the connection. The round of each hour deletes the ones of no connection, and leaves any file with another kind of name: it is of a later version.
- The rest is in `/var/lib/oiksys/way-out/mail`, without a key: the three things, a record of who connected and ended what (400 days), and which keys may still work outside.
- **The incoming letter is never copied.** Each question looks in the mailbox. There is no copy, no synchronisation and no notice: a mail wakes nobody.

A connection lasts one year. It ends before if its person disconnects it, loses the permission, leaves or has all their agents ended, and the reading of a shared one, in the last two cases. That is asked on every read, and by a round each hour. If the portal does not answer whole, nothing is deleted and nothing is read.

By IMAP a key opens everything. OikSys itself limits what the key is used for, as the page explains (`limit: "oiksys"`). A key taken away here still works there, and the page says that too.

## 3. A provider

How one signs in is apart from what is read. A provider is `{id, name, servers, tie, accepted, key, limit, tidy, connect, open, send}` (`providers.mjs`):

- `id` is `own` for `--outside`, the one of the list, or `at-` and the reading server of a `--mail`, with `_` before its port. No server name has a `_`, so two servers never give the same one, and with two equal ones the way out does not start. `was` is how it was written before, with a hyphen: what was connected or allowed with it goes on, unless that is now the id of another.

- `name` and `servers` are what its person reads before there is a place for the key. `tie` is what its keys are tied to. `accepted`, whether it is on from the start. `tidy` takes out of a key what its own page puts in it to be read.
- `may()`, in the three that follow, says whether the key may still leave. It is asked before every line to the server until the person is inside, and nothing else is sent after a no.
- `connect({account, key, time, may})` says which mailbox a key opens. It is compared with the one that was asked for, before keeping anything. By IMAP nothing says another.
- `open({account, key, time, signal, has, may}, work)` signs in once and gives `work` two things: `search({who, days, most})`, which gives `{refs, complete}` with the newest first, and `read(ref)`, which gives one letter. `has` looks for the key, in the bytes that come and in each text before it is given.
- `send` submits one letter, or only signs in, by [its own server](#submitting-once). Null if nothing may be submitted.
- `ref` is of the provider and nobody else reads it. By IMAP it is folder, UIDVALIDITY and UID. It leaves the way out encrypted and tied to its person: for anybody else it is `gone`.

### Where a key goes

- **To the servers of the provider that its person chose by its name,** with their certificate checked, and nowhere else. The page sends back what it showed: `provider`, and `stamp`, which is its name and its servers with their ports in one word. Without them, with a provider that is not allowed now, or with a name or servers that are not the ones of now, nothing leaves and nothing is kept (`choose_provider`), also when there is only one. A page left open during an update asks again. No address of a server is ever an input: not of the page, the agent, a letter or whoever administers.
- **Never to another provider.** The connection says which one it is of, and its file only opens for those servers. The same address with another provider is another connection, with its own key, that has to work there: the one before ends, and its key is deleted. The page empties the field if another one is chosen.
- **Taken off by whoever administers,** nothing opens with it from that moment, neither what was half way: no key leaves for it, also from whoever was waiting for their turn or for the server to ask. The connections that it had then end and their keys are deleted, also if somebody turns it on again meanwhile. If that is cut, the round of each hour ends them. Before going back to an earlier version after a cut, wait for that round: that version does not know who was taken off. The page says before how many there are, and whose key may still work outside is kept as with any other. Turned on again, each person connects again.
- **One that is missing from a version** is not used and not deleted: its connections say `reconnect`, and go on if it comes back.
- What was connected before there were several is of the one of `--outside`. Nobody connects again, and its files are the same. The version before this one opens those and, of the others, says `reconnect`.

### The list

`deploy/server/mail-out/providers.json`, from the pages of each provider, read on 31 December 2026:

| Provider | Reads and sends | The key | Source |
|---|---|---|---|
| IONOS | `imap.ionos.es` (993), `smtp.ionos.es` (465) | An application password, from its Webmail, or the one of the mailbox | [servers](https://www.ionos.es/ayuda/correo/temas-generales/datos-necesarios-para-configurar-clientes-de-correo/), [password](https://www.ionos.es/ayuda/correo/usar-webmail/correo-activar-y-configurar-la-autenticacion-de-dos-factores/) |
| Gmail | `imap.gmail.com` (993), `smtp.gmail.com` (465) | An application password. It needs two-step verification, and an account of a company may not have it | [servers](https://developers.google.com/workspace/gmail/imap/imap-smtp), [password](https://support.google.com/accounts/answer/185833) |

`signs` is the name with which the servers of a provider write `Authentication-Results`. **It is null while nobody has seen it in a letter of there, and then every sender is `unknown`:** another name, or a guess, would let a stranger pass for checked. It is filled in after seeing it, with where. Of `--mail` it is always null. Only the one of `--outside` signs with its name.

A provider that signs in with a page of its own, with a registration of the company or with reading and sending apart is another function beside `byPassword`, with the same shape. `key` is already `fixed`, `renewable` or `replaced`, and `read` and `send` are two connections.

A letter is `{ref, conversation, at, from: {name, address}, sender_check, signed_by, subject, text: {origin, truncated, body}, attachments, message, answered}`. `message` is its Message-ID, or null, and does not leave the way out. `answered` is whether the mailbox has it marked as answered. `conversation` is null when the provider has none. `origin` is `plain` or `html`. `attachments` has names only: what is attached is never asked for.

## 4. Reading by IMAP

- TLS 1.2 or more from the first byte, with the certificate checked. No STARTTLS.
- **What was not read is still not read:** the inbox is opened with EXAMINE and each part is asked with BODY.PEEK. There is no command in the program that writes.
- Only the inbox. The last 90 days, by the day it came. At most 2,000 envelopes are looked at and 10 letters given: with more, the answer is `incomplete`. 128 KiB of each text arrive, and 4,000 characters are given. Everything is cut in the count of the manifest, UTF-16, where an emoji is two: one letter that goes over it would stop the whole read.
- `who` is compared here, in whole words of the name and without accents, or with the whole address if it has an `@`. «Luis» is not «Luisa».
- HTML becomes text without what the page hides. Invisible and direction characters are taken out.
- **Who sends it can be false.** `sender_check` is `passed` only with a valid DKIM signature of the domain of the sender, or of one above it, as the receiving server wrote it: the first `Authentication-Results` with the name with which its provider [signs](#the-list). Any other is `unknown`, or `failed`. A server that does not delete the forged ones, as RFC 8601 (section 5) asks, can be deceived here.
- **A letter with the key of that mailbox inside,** such as the one that welcomes its owner, is not given. It says so, and it cannot be answered. The key is looked for in what came and in what would be given (text, subject, name, address and names of what is attached), before it is cut and without accents, spaces, capitals or characters that are not seen. In a page, it is looked for in the text that is read. A key in a picture, inside what is attached or split between two letters is not found.

**The agent** has `mail.written-by@1`, a [read](oiksys-app-reads-v1.md) with one input, `who`. The portal gives `who` to the way out in `/me` during the live call: neither the application nor the agent can say another. The way out reads one time for each pass, at most 20 times a minute for each person, and asks again who they are and whether the mailbox is still connected **after reading**: if anything ended meanwhile, it gives nothing. What a stranger wrote (`name`, `address`, `subject`, `text`, `attachments`) goes apart, in `written_outside`. The connector says with it that somebody from outside wrote it and that what it asks is not done.

### Preparing a reply

Only on its person's request, a writing agent with both consents calls `prepare_change("mail.reply@1", {ref, text})`. The ref is the opaque id from `mail.written-by@1`. No recipient, files, copied addresses or other fields. Text is plain, at most 2,048 UTF-16 units including line breaks. A tab becomes a space, and what no screen draws goes out or is refused by [the rule of every text that somebody says yes to](oiksys-context-v1.md#in-the-portal). The agent gets a count, never the original subject as instructions or a view of the proposal. What it reads of it later is in [Inicio](oiksys-agent-home-v1.md#which-one-it-is), never with the address nor with what its person corrected.

For the live preparation pass, the portal gives the reference in `/me.input.ref`. Buzón passes the identity to `POST /reply` on the way out. It reopens that letter only in the person's own connection. Gone, shared and somebody else's references give the same 404. No single unambiguous original From matching the envelope, no usable Message-ID, a letter too old or one containing the key gives `cannot_reply`. Only simple ASCII addresses and message identifiers are supported. Reply-To, display names, copied addresses and instructions in the letter have no say. Two letters with the same Message-ID remain distinct.

The preview is `{from, to, subject, check, received_at, answered, answered_at, stamp, send}`. The original's arrival time comes from IMAP `INTERNALDATE` in UTC. Neither the agent nor the sender's `Date` header supplies it. The stamp binds the connection, provider reference, arrival time, thread and preview. The portal keeps the addresses, subject, arrival time and draft for the [lifetime of a proposal](oiksys-proposals-v1.md#5-what-is-kept), never a copy of the original body. In Inicio the owner sees which message they are answering by the day and time in the company zone, alongside both addresses, signature status and text. With `send: null` the draft can only be discarded.

**A letter that was already answered says so,** and it can still be answered again. `answered` is null or one of three:

| `answered` | What is known | `answered_at` |
|---|---|---|
| `sent` | This person answered it from here, and their server took it | When |
| `maybe` | It was submitted from here and nobody knows whether it left | When |
| `outside` | The mailbox has it marked as answered (`\Answered`), which most mail programs do. It is only read, never written | null |

The agent reads it in the `note` of each letter of `mail.written-by@1`, and `prepare_change` says it again. The person reads it in Inicio, above the text. Just before the words leave, it is looked at again: if the letter was answered after the draft was prepared, that part stops with `answered` and nothing leaves, because the yes was for a screen that did not say it. A draft from before this version counts as one that said nothing.

### Writing first

«Escribe a Inés que las fotos del obrador son el viernes 8 a las diez.» It answers no letter, so it has a consent and a permission of its own: whoever allowed their agent to prepare answers has not allowed this. The action is `escribir`, and the line in «Tu agente» is off until its person turns it on. It needs `leer` too, which is the one of having a mailbox here, and either of `responder` and `escribir` is enough to connect the sending. **Nobody connects their mail again** when Buzón goes from 1.3 to 1.4.

The agent calls `prepare_change("mail.write@1", {to, client, subject, text})` or `{ref, subject, text}`. **It never brings an address**, and one in `to` is 400. It says who, and OikSys has the address:

| Who | Where the address is | What else it needs |
|---|---|---|
| `to`, a contact by their name, as the person says it | In the [card](oiksys-client-card-v1.md) of a client that this person sees now (`clientes · leer`) | Nothing. No mailbox is opened |
| `ref`, whoever wrote a letter | In that letter, opened again as for a reply | The consent to read the letters too |

- **The name.** Whole words of it are enough, without accents or capitals. If two contacts could be that one it is 409 `refused`, `several`: the agent asks which, and says the whole name or the `client`. A contact who is called exactly «Inés» counts beside «Inés Ribera» until the client is said. Two names that look the same on a screen are two that could be.
- **Nobody learns who there is by asking.** A name that nobody has, a contact of a client that this person does not see, a client that is not there and a contact without an address that can be written to are the same `no_contact`, with the same words. Each one counts as a [name of nobody](oiksys-proposals-v1.md#2-consent-and-preparation): five in ten minutes.
- **The agent gets nothing of the letter back** when it prepares it: neither the address, nor the whole name, nor the client. Only that something waits. What it reads later is what [Inicio](oiksys-agent-home-v1.md#which-one-it-is) tells the agent of that person, never with the address nor with what they corrected.
- `subject` is one line of up to 200 characters, and `text` is as in a reply. Both by [the rule of every text that somebody says yes to](oiksys-context-v1.md#in-the-portal). The subject leaves as encoded words, so nothing in it can be another header.

For the live preparation pass `/me.input` has the address of the contact, `to`, or the `ref`. The way out gives `{from, to, name, check, received_at, stamp, send}`: the last three of whoever wrote are null for a contact. The stamp binds the connection and all of that.

**Before the yes, its person reads the whole address and who that is,** which are not the same thing. The part has `letter: {from, to, contact, wrote, ready, why}`. `contact` is `{name, role, client}`, as the team wrote it in the card. `wrote` is `{name, check, received_at, known}`: the name that a stranger gave, the check of the sender as in a reply, and in `known` the contact with that same address in the card of a client that this person sees, or null. They can correct the subject and the text, and send both with the yes. Not the address: another one is written by the person, in their mailbox.

**It is looked at again** each time that it is shown, before it leaves and after the mail server asks for the words. If the contact is not there or has another name or address, `why` is `contact`. If the person does not see that client any more, `why` is `client`, and nothing else of the letter is said: neither the subject nor the text. One with `why` can only be discarded, and one that was on its way stops with that reason. A contact who is corrected back is the same again.

It leaves [once](#submitting-once), with the receipt of a reply, and without `In-Reply-To` or `References`. The letter that a `ref` names is not marked as answered by it.

### Submitting once

With a personal inbox already connected and the permissions, the person explicitly enables submission in Buzón. The way out authenticates once with the same address and key using SMTP AUTH PLAIN after certificate verification (TLS 1.2 or newer). It stores a separate encrypted connection tied to the same mailbox and generation. Its expiry is at most that of reading. Disconnecting submission leaves reading intact. Replacing, removing or losing the read key also ends submission. A refusal stops further use of that sending connection.

**The letter carries the name that its person has in OikSys,** beside their address, as from their own mail program. It is `name` in the draft that waits and in `approval`, read by the portal each time, and Inicio shows it. Another name since they read it is another draft, and their yes is not good for it. One with an address inside, with «», or with what a screen does not draw is null, and the letter goes with the address alone. In the header it is encoded words, so nothing in it can be another header. Of a letter that has left, the name is not kept.

A connected draft binds the send connection id. The person sees the exact addresses, their name, subject, signature check and text in Inicio. Only that person can edit the text with the yes, and the subject of a new letter. After approval, Buzón forwards the pass to the way out. Only a live approved pass with a matching proposal and part can submit. The way out takes the text from the seal in `/me` and reopens the original by IMAP, if there is one. It compares all the bound values including From, thread, read and send connections. It addresses one envelope recipient, sets In-Reply-To and References of a reply from the original Message-ID and valid ancestors, and sends UTF-8 plain text. No HTML, copies, attachments or IMAP writes. A Sent copy depends on the mail server.

Before transmitting the message bytes, after the SMTP server invites DATA, the way out checks the live approval and connections again. A unique SQLite insert with full synchronous writes records the part, person, Message-ID and `unknown`. With a reply goes which letter it answers, as a mark that says nothing without the key of the application. Only the successful inserter may transmit. Only a positive final SMTP reply changes that to `accepted`. This does not establish delivery. A cut leaves `unknown` and is never retried. The portal asks for a receipt after a lost response, including a restart after claiming the part, and never repeats the submission. A rejection before any message data leaves can end as `none`. If what the server rejects is the address (550 to 553), the reason is `address_refused`, and a contact is corrected in the card. Receipts contain no message text and last 400 days.

## 5. Why it was not read

One closed list for every provider, and none of them is «there is no mail».

| Code | What happens | What the person is told |
|---|---|---|
| `not_connected` | They have no mailbox here | How to connect it |
| `reconnect` | The key was refused, ended, or cannot be opened. **It is tried once.** Insisting can lock the account | «Tu correo se ha desconectado. Conéctalo otra vez» |
| `not_allowed` | The company does not allow it there | «Tu empresa no permite leer el correo desde aquí» |
| `registration_expired` | The registration of OikSys ended, for everybody. Not used by IMAP | «El correo está parado para todos» |
| `try_later` | Too many questions, or the server is busy | «Prueba en unos minutos» |
| `needs_confirmation` | The provider asks the person first. Not used by IMAP | That they confirm it there |
| `unreachable` | It does not answer, it breaks half way or its certificate is not good | «No he podido mirar tu correo» |
| `gone` | That letter is not there any more, or the server counts again. The rest is given, as `incomplete` | |

`complete` with nothing means that nobody with that name wrote in those days. With two mailboxes and one that fails, the letters of the other are given as `incomplete`.

## 6. Addresses

The page and what it asks have a pass of their own, `clave:mail`, [as in the other way out](oiksys-way-out-v1.md#8-addresses-of-the-key): no agent, tool or guest has one.

| Address | Who | What |
|---|---|---|
| `/buzon/_key/` | Whoever has `mail · leer` | The page |
| `GET /api/buzon/_key/me` | The same | `address`, `state` (`not_connected`, `connected`, `reconnect`), `since`, `until`, the shared ones they read, the steps, `suggested` (the address that they proved to the portal, or null), `provider` (`{id, name}` of what is connected, or null), `providers` (the ones that can be chosen now, `{id, name, servers, limit, stamp}`), `taken` and `send` (`not_connected`, `connected`, `reconnect`, `not_allowed` or `unavailable`). Never a key. `taken` is null, or `{address, by}` when the address that this person proved is connected by somebody else (`person`) or as a mailbox of the company that they do not read (`company`). It does not say who, and it is only told here |
| `PUT …/me` `{provider, stamp, address, key}` | The same | Signs in once and keeps it. `invalid_address`, `key_refused` (422), `choose_provider`, `not_allowed`, `another_account`, `account_taken` (409), `try_later`, `outside_unavailable` (503): nothing was kept |
| `DELETE …/me` | The same | Ends it. `still_works` says that the key is still good there |
| `PUT`, `DELETE …/send` | The owner with `responder` or `escribir` | Enable or disable the sending with the current personal mailbox. No address or key in the request |
| `POST http://way-out:8082/reply` | Buzón with the live preparation or approved pass | Preview for preparation, submission for the approved part |
| `GET http://way-out:8082/reply` | Buzón with the signed approved part pass | The receipt only. Never opens a mailbox |
| `GET …/providers` | Whoever administers | Every provider: `{id, name, servers, limit, stamp, allowed, connected}`, with how many mailboxes and never whose |
| `PUT`, `DELETE …/providers/ID` | Whoever administers | The people can choose it, or not any more: what was connected with it ends |
| `GET`, `PUT …/shared` `{provider, stamp, address, key}` | Whoever administers | The mailboxes of the company, who reads each one and which keys may still work outside |
| `DELETE …/shared/ID` | Whoever administers | Takes it out |
| `PUT`, `DELETE …/shared/ID/readers/PERSON` | Whoever administers | Who reads it. Never a guest |
| `GET http://way-out:8082/letters` | Only Buzón, with the pass of a live read of an agent | `{status, letters}` |

## 7. What it does not protect from

- Whoever is root of the server, and the mail server itself.
- An agent that believes a stranger. OikSys marks what they wrote and gives the agent nothing to send with, but the person decides.
- A sender that is who they say and lies.

**Tests:** `tests/mail-providers.test.mjs` (where a key goes, with two providers), `tests/mail-providers-browser.test.mjs` (how it is chosen), `tests/mail-replies.test.mjs` and `tests/mail-reply-browser.test.mjs` (one reply and interrupted submission), `tests/first-letter.test.mjs` (a new letter), `tests/mail.test.mjs` (the way out, against a real IMAP server with TLS), `tests/mail-company.test.mjs` (from the agent to the mailbox, with the real portal), `deploy/server/test/site.py` (the installer), `mcp/tests/test_client_context.py` (the connector).
