# A person reads, answers and writes mail with their agent: `oiksys.mail.v1`

Marta asks her agent «¿Qué me han escrito hoy?», or «¿Qué me ha escrito Luis?», and it answers from her own mailbox. She connected it herself, on a page of OikSys.

**State** Buzón 1.9 reads through IMAP and submits replies and new letters through SMTP, with any provider that has both and a password. With [Google](#google) and with [Microsoft 365](#microsoft) it is also with their own page and without a password. Tested with invented servers only. No real provider has been tried.

| Piece | What it does | Where |
|---|---|---|
| **Buzón** | The application: a place in the menu and what the agent reads. It has no key and no way to a mail server. Its health is good only if it can also ask the portal. Asked directly in its own network, as [the installer tries an update](../install.md), it only says that it is up | `deploy/mail` |
| **The way out of the mail** | The only program with the keys. It signs in, reads, submits what was approved and serves the page where a mailbox is connected | `deploy/server/mail-out` |
| **The portal** | Who asks, whether they may, and of whom or since when they ask | `src/app-reads.mjs` |

It is apart from [the way out of the other programs](oiksys-way-out-v1.md): there a key goes in a header, a person has one account that somebody named, and each route is of a client. A mailbox is of a person and of no client. What is the same: where the keys are, their encryption, how the installer puts, copies and removes the container, and that neither the application nor the agent sees a key.

## 1. What is declared and accepted

The manifest has `servidor.correo` in the place of `salida`: `{"programa", "pasos"}`, the name that people read and how to make a key, in 1 to 6 steps. Its permissions are not by client, it has a page, and the actions `leer`, `responder` and `escribir`. A declaration of a reply or of a new letter with `smtp: 465` enables submission. Earlier declarations stay read-only. SMTP is with TLS from the first byte, port 465 unless the address says another. The installer describes this when reviewing each of the two.

**Which providers there can be** is decided by the release and by whoever installs. Which of them the people can choose, by whoever administers, in Buzón and by their names:

| Provider | Who accepts it | Its servers | At first |
|---|---|---|---|
| The ones of the [list](#the-list) | They come with the release | In the list | Off |
| [Google](#google), with its own page | It comes with the release | Its own (`pages.json`) | Off, and nobody can choose it until the company is registered there |
| [Microsoft 365](#microsoft), with its own page | The same | The same | The same |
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
- **An address goes back to its person.** Whoever knows a key, or a provider that lets people in with the address of another, can connect one that is not theirs. If the person who [proved that address to the portal](oiksys-permisos-v1.md) connects it, with a key that opens it, the connection of the other one ends, with its sending, and the administrator sees whose key may still work there. For anybody else, and for one of the company, it is `account_taken`. Until then, what the other one sends carries their own name beside that address. If both used the page of the same provider, the one before is not ended there, because the provider would end the new one with it: its key is deleted here, and nobody else has it.
- **Nobody else reads the mailbox of a person,** and neither does whoever administers. They see the shared ones, and connect them.
- The keys are files in `/var/lib/oiksys-keys/mail`, that no copy takes, with AES-256-GCM. The encryption key comes from the credential of the application. Each file is tied to the servers of its provider, its connection, mailbox and person: moved to another place, it does not open. Root of the server can open them. Its name is the id of the connection. The round of each hour deletes the ones of no connection, and leaves any file with another kind of name: it is of a later version.
- The rest is in `/var/lib/oiksys/way-out/mail`, without a key: the three things, a record of who connected and ended what (400 days), and which keys may still work outside.
- **The incoming letter is never copied.** Each question looks in the mailbox. Of one that its person lets their agent [leave in their Inicio](oiksys-left-waiting-v1.md), the portal keeps who, when, the subject and how it begins, 240 characters at most, until «Hecho», seven days or the end of the mailbox. There is no copy, no synchronisation and no notice: a mail wakes nobody.

A connection lasts one year. It ends before if its person disconnects it, loses the permission, leaves or has all their agents ended, and the reading of a shared one, in the last two cases. That is asked on every read, and by a round each hour. If the portal does not answer whole, nothing is deleted and nothing is read.

By IMAP a key opens everything. OikSys itself limits what the key is used for, as the page explains (`limit: "oiksys"`). A key taken away here still works there, and the page says that too.

## 3. A provider

How one signs in is apart from what is read. A provider is `{id, name, web, servers, tie, accepted, key, limit, tidy, connect, open, send}` (`providers.mjs`):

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
- What was connected before there were several is of the one of `--outside`. Nobody connects again, and its files are the same. The version before this one opens those and, of the others, says `reconnect`. It does not know how to end a permission given in the page of a provider: whoever connects there with a password, for the same address, takes that permission off in their own account.

### The list

`deploy/server/mail-out/providers.json`, from the pages of each provider, read on 31 December 2026:

| Provider | Reads and sends | The key | Source |
|---|---|---|---|
| IONOS | `imap.ionos.es` (993), `smtp.ionos.es` (465) | An application password, from its Webmail, or the one of the mailbox | [servers](https://www.ionos.es/ayuda/correo/temas-generales/datos-necesarios-para-configurar-clientes-de-correo/), [password](https://www.ionos.es/ayuda/correo/usar-webmail/correo-activar-y-configurar-la-autenticacion-de-dos-factores/) |
| Gmail | `imap.gmail.com` (993), `smtp.gmail.com` (465) | An application password. It needs two-step verification, and an account of a company may not have it | [servers](https://developers.google.com/workspace/gmail/imap/imap-smtp), [password](https://support.google.com/accounts/answer/185833) |

`signs` is the name with which the servers of a provider write `Authentication-Results`. **It is null while nobody has seen it in a letter of there, and then every sender is `unknown`:** another name, or a guess, would let a stranger pass for checked. It is filled in after seeing it, with where. Of `--mail` it is always null. Only the one of `--outside` signs with its name.

A provider that signs in with [a page of its own](#with-the-page-of-the-provider) is another function beside `byPassword`, with the same shape.

A letter is `{ref, conversation, at, from: {name, address}, sender_check, signed_by, subject, text: {origin, truncated, body}, attachments, message, answered}`. `message` is its Message-ID, or null, and does not leave the way out. `answered` is whether the mailbox has it marked as answered. `conversation` is null when the provider has none. `origin` is `plain` or `html`. `attachments` has names only: what is attached is never asked for.

### With the page of the provider

Some providers take no password: each person signs in with their page and says yes there. Such a provider has a `page` too (`sign-in.mjs`, `own-page.mjs`), and it is OAuth 2.0 with a code, PKCE and an identity token. It is the same for any of them. What is only of one is in its file.

**The company is registered there once.** Whoever administers creates the registration in the account of the company, and pastes its identifier and its secret in Buzón, with `https://PORTAL/buzon/_key/return` as the address to come back to. The secret is one more key: a file with the others, encrypted, tied to its provider, and in no answer, record or log. Until there is a registration, nobody can choose that provider. Another secret for the same identifier changes nothing for anybody. **Another identifier ends every connection of that provider,** because what each person allowed was to the one of before.

**Kept is not the same as good, and the page says so** («Registro guardado, sin probar»). Of Google, the way out asks for a key with an invented code before keeping it (`tries`): if Google answers that it does not know that registration, it is not kept. Any other answer, or none, proves nothing, and it is kept without a trial. Nobody has seen in which order Google looks at the two, so this can only refuse what Google has refused, and never says that a registration is good. The first person who signs in proves it. If the provider refuses it then, whoever administers reads it in Buzón and in Inicio, as with one that ended. Microsoft is not asked: it is not known what it answers.

**What comes back is good for the person who left, in that tab, once, for ten minutes.**

1. The page makes a secret, keeps it in `sessionStorage` and sends only its hash. The way out remembers who left, for what, which mailbox was expected and with which registration, and gives the address of the provider.
2. Whoever comes back brings `code` and `state`, which leave the address bar and the history at once. The page sends them with its secret. Another person, another tab, a second time or a restart of the way out is `sign_in_over`, and nothing is asked for. **Any other answer at that address is a redirect to the same one without them:** the portal, if the session is over or a permission was lost; the gateway, if something is down or being updated; the way out, with a pass that is not good. From there the portal leads to the sign-in and back to this page, which says that nothing was connected.
3. The way out exchanges the code, with the verifier that never left it.
4. **Before keeping anything,** it compares the account that signed in there with the mailbox that was expected (`another_account`, which says which one it was), and what was given with what was asked for. Less is `less_given`, with which part: `read` or `send`, `account` (whose it is) or `lasting` (that it is good when they are not there). More is `more_given`, and is not kept either.
5. It opens the mailbox once. Then, as with a password, it asks the portal again, and keeps the key. For a mailbox of the company it asks too whether they still administer (`manage_people` in [the permissions](oiksys-permisos-v1.md)).

**All of it takes 21 seconds at most,** with a password too, because the gateway stops waiting at 25: whoever reads that it failed has nothing connected. The end of the key of before may take longer. Then the answer does not wait for it: it says that it may still work, and the line of it goes when the provider confirms the end, with the ones that were left before of the same account in the same registration: the provider ends all of it at once.

**What was half way is over when the provider is taken off,** also if it is on again when the person comes back: `sign_in_over`. `may()` is asked right before each request that carries the code, the secret of the company or a key, in the page and in the door, so whoever waited for their turn sends nothing. The page sends the `stamp` of what the person read when they leave for the provider, as with a password.

**What is left.** A person can be sent the address of the provider by somebody else of the company, and say yes there for an application that they know. Nothing is kept: they come back in their own browser, and only whoever began can end it. That one would need the address that they come back with, and no answer of the company leaves it in sight. It is only there if their browser reaches no server at all, and they pass it on within ten minutes.

**An account is known by what its provider calls it,** and not by its address: an address can change or pass to somebody else. Each provider says which one is its own (`sameAs`). In Google it is `sub`. In Microsoft it is `oid`, because `sub` is another one in each of the two registrations. It is kept with the connection, apart (`signed_as`), so that the version before goes on writing its own. One without it is known by its address.

- What is not kept is ended there too, unless that account is connected here or somebody is just coming back with it: the provider would end that one as well. If the provider did not say whose it is, and somebody is connected with it, it is not ended, and whoever administers reads that it may still work.
- The new key of an account takes the place of the one before, also if its address is another now. The one of another account with the same address is ended there.
- What ends late looks again: if the account has been connected meanwhile, it is not ended there, and its line stays in what may still work.
- One that was refused is asked to be ended there too: it can go on for something else.
- A yes to sending is only for the account that reads. Before each letter the way out asks the provider whose the key is now (`userinfo`). Another account, or another address, is `reconnect`, and nothing has left.

**A yes to reading does not allow sending.** Each one is asked for on its own, with its own permission and its own key. The way out renews a key only for the one thing that it is for, and refuses it if the provider no longer says that permission. Taking the sending off deletes its key and leaves the reading. A provider that cannot end only one, as Google, keeps that permission until the mailbox is disconnected, and the page says so. Disconnecting the mailbox ends there everything that its person allowed. If the provider does not confirm it, the page says that it has to be taken away there.

**When a provider wants to ask its person** before an agent reads, the agent gets `needs_confirmation` and does not wait. If no answer to it lasts, because the company wants one for each thing, it gets `not_allowed`: only the company can change it, and Buzón says so to its person. Buzón shows the question to its person, in the words of the provider, with only the answers that last. An answer is for the question that they read, once. **They read the whole of it, with its answers always in sight:** up to 6,000 characters, 300 in its title and 200 in each answer. If something of it does not fit, or its words or the name of an answer do not come, `cut: true` says so, the page too, and no answer that lasts is offered or taken. Here that leaves none, and whoever administers the provider can allow it there. A question with the key or a secret of the company inside is not shown (`outside_unavailable`). With Google there can be three, one for each action that reads: to search, to open a conversation and to open a letter. `more` says how many there can still be after this one.

**The page says whose words they are,** and not only shows them: the provider asks and not OikSys, how many more there can be, that until they answer their agent cannot read, and what an answer that lasts is for. Afterwards it says that the agent can read only if they have one that is allowed to. **What they answered for the next times is written down** (`lasting`), and Buzón says it, with the day, while the provider keeps it.

**What differs from one provider to another** is in its `page`:

- `wants`, what whoever administers writes besides the identifier and the secret: `tenant`, which company it is there, and `until`, the day when the secret ends.
- `apart`, whether the company is registered twice, once to read and once to send. It is for a provider where one registration gives keys for everything that it was allowed. Each one is another file, is refused and renewed by itself, and the two cannot be the same (`invalid_registration`, `part: "same"`). Without the second one, its people only read. Another identifier to send ends only the sending of everybody.
- `written`, how a registration is kept if it can be written in more than one way: in Microsoft, in small letters, so that the same identifier in capitals is not another one.
- `key: "replaced"`. **Each use of the key gives another one, that takes its place.** There is one renewal at a time for each connection, with the key that is on the disk, and **the new one is on the disk before its access is used**, in one step: a cut leaves the one before or the new one, never half of one. If the connection ended meanwhile, the new one is not written.

**Another identifier, or another company, ends what was connected with the one before,** because that is what each person allowed. If the file of the one before does not open, nobody knows which one it was, and any registration ends them. A secret has 16 characters at least (`invalid_registration`, `part: "secret"`): it is looked for in every letter that comes, and a word in its place would hide the letters of everybody that have it.

**What is wrong in the key of one person is not said to be of everybody.** A provider refuses the registration of the company, or a key comes with a permission too many or too few. The first one is of everybody at once. The second one is `registration_expired` for whoever has that key, and `stopped` for the company only when the key of somebody else says it too, or there is nobody else connected with it.

**A registration that is going to end is said before.** From thirty days before `until`, and when the provider does not take it any more, Buzón gives a row to [Inicio](oiksys-work-v1.md) for whoever administers, on its page and [through their agent](oiksys-agent-home-v1.md) (`mail.home@1`), and for nobody else (`aviso.registro.PROVIDER.read` or `.send`, with the day): «Cambiar el secreto con el que se lee el correo de Microsoft 365, para el 20 de enero». It is also in Buzón. Nobody gets a letter or a notice on the phone. With another secret for the same identifier everybody goes on, and nobody signs in again, also if it is put after the end: `registration_expired` never marks the key of a person as refused.

When there are no notices visible to the caller, `GET /api/buzon/v1/inicio` returns 200 with an empty `items` list in `oiksys-work.v1`, both for the page and for an agent. Access to Buzón is still required.

### Google

For a company with Google Workspace, and for an account that signs in only with the page of Google. A loose Gmail with an application password is in the [list](#the-list). Read in the public pages of Google on 31 December 2026. **Nothing of this has been tried against Google.**

**The door: the MCP that Google has made for agents,** `https://gmailmcp.googleapis.com/mcp/v1`, with four of its actions (`search_threads`, `get_thread`, `get_message`, `send_message`) and no other.

| Door | Permission to read | Why, or why not |
|---|---|---|
| **MCP of Gmail** | `gmail.readonly` | From 1 February 2027 the [terms for AI tools](https://workspace.google.com/terms/ai-tools) ask that whatever an agent does in Workspace goes through it. The company governs it in its console, with a page made for that |
| Gmail API | `gmail.readonly` | The same permissions, simpler, and it gives all the headers. Those terms leave it to programs of a company for itself, declared by its administrator, and never to a personal account. If a company were that case, only `google-door.mjs` would change |
| IMAP and SMTP with a token | `https://mail.google.com/` | It has one permission for everything: reading, sending and deleting. A yes to reading would allow sending |

- **Permissions:** `gmail.readonly` to read, `gmail.send` to send, and `openid email` to know whose the mailbox is. One registration for the company. Two would separate nothing: Google ends a permission for the whole project.
- **Never the delegation of a whole domain,** nor a service account. There is no code for it. Each key is of who said yes.
- **Reading.** `in:inbox newer_than:90d from:"…"`, with whole words, with accents and without. What Google finds is compared again here, as by IMAP. Google shows five letters of each conversation: the longer ones are asked for whole, ten at most. If something was left, or Google says that it kept some to itself, the answer is `incomplete`. A letter over 2 MiB gives only its beginning, `truncated`.
- **Every sender is `unknown`.** This door gives the headers only of letters with nothing attached, and nobody has seen here with which name Google signs them. The same rule as `signs` in the list.
- `answered` is `outside` if its person wrote to that sender later in the same conversation. Google has no mark for it.
- **Sending.** Google sets who sends it and its identifier. A reply goes in its conversation with `replyThreadId`. What is irreversible is written before the first call, because Google may not ask anything. If Google says that it did nothing, the receipt is taken back (`none`): by HTTP, with the same closed list as [Microsoft](#microsoft). Any other failure is `unknown`, and it is never sent again.
- **Google may ask before sending too, and only its person answers it.** The yes in Inicio is to the letter. If Google asks, nothing has left: the card of that letter shows [its question](oiksys-proposals-v1.md#when-the-program-asks-its-person), in its words, whole, and with every choice that it gives, also the lasting ones. With one of those, the next letters need only the yes in Inicio. If it is too long to be whole, the card says so and the lasting ones are not there. The [guide of Google](https://developers.google.com/workspace/guides/mcp-elicitation) says that a program shows it always, also if it has a confirmation of its own.
  - The way out keeps what Google needs back (`requestState`) in memory, with the letter, the connection to send and the choices. An answer is good once, for that question. After a restart, with another connection or with another question, it is `question_over`: nothing is sent, and it says so.
  - The same call goes again, letter for letter, with the answer. Google ties its question to it, and asks again about another one. A no goes to Google too, and ends as `denied`.
  - **An answer that lasts is not for ever.** Google keeps it 90 days, by agent. Its person takes it back before in the [settings of Workspace Studio](https://studio.workspace.google.com/settings), where there is one; without it, nobody can. Ending the key does not end it. It is what [its guide](https://developers.google.com/workspace/guides/mcp-elicitation) said on 31 December 2026, and Buzón says the same.
  - A question that cannot be read here is still a question: Google asks before it does anything, so nothing has left, and it ends as not sent. Why Google refuses a letter is what it says for programs (`google.com/error`). Only without it are its two sentences looked at, whole, because in any other one there may be words of the letter.
  - The company can tell Google not to ask, in its administration console ([docs/install.md](../install.md#the-mail-of-google-without-a-password)). By default it asks about letters to people outside.
- **The name of who sends is the one that Google has.** Its door takes no other, and does not say which one it is. So the preview has `own_name: true`, and Inicio shows the address alone.

**What has to be done once in Google,** in the project of the company: enable the Gmail API and the Gmail MCP API; a consent screen `Internal` (Workspace, without review by Google) or, for personal accounts, `External`; a client of the type web, with the address to come back to and marked as of an agent. With `External` in testing each key ends after 7 days, and without the review of Google 100 accounts at most can say yes.

**What it costs to keep.** It is free. Google counts 5,000 a day for each project: a search counts 10 and the rest 1, so a question is between 11 and 50, and a company has a few hundred a day at best. Over that, `try_later`. Reading one mailbox takes at most 1,500 of them each day, so that an agent that does not stop asking leaves nobody else without mail. Four actions and the version `2026-07-28` of the protocol are what can change under us. A key ends if its person changes their password, takes it away there or does not use it in six months, and if the company forbids it.

**Those terms also forbid keeping what was read after a disconnection.** No letter is ever copied here, and [what was prepared](#disconnecting) goes with the mailbox.

**What nobody can know without an account:**

- The exact shape of each answer, whether it has `internalDate`, and whether the scopes of the answer say only what was asked for.
- Whether the search minds accents, and whether `from:` finds a piece of an address.
- With which defaults a new Workspace asks its people, for which letters, and whether the questions come in Spanish.
- Whether a reply has `In-Reply-To` for whoever does not use Gmail, and from which address it goes when the account has others.
- Whether Google takes an address to come back to that is only of a private network.
- With which name it writes `Authentication-Results`.

Sources: [setting it up](https://developers.google.com/workspace/gmail/api/guides/configure-mcp-server), [its actions](https://developers.google.com/workspace/gmail/api/reference/mcp), [questions](https://developers.google.com/workspace/guides/mcp-elicitation), [what it counts](https://developers.google.com/workspace/guides/quota-pricing), [permissions](https://developers.google.com/workspace/gmail/api/auth/scopes), [signing in](https://developers.google.com/identity/protocols/oauth2/web-server), [clients](https://support.google.com/cloud/answer/15549257), [who can say yes](https://support.google.com/cloud/answer/15549945).

### Microsoft

For a company with Microsoft 365. Its pages were read on 31 December 2026, with the dates that they give. **Nothing of this has been tried against Microsoft.**

**The door: Microsoft Graph,** `https://graph.microsoft.com/v1.0`, always as the person who signed in.

| Door | Permission to read | Why, or why not |
|---|---|---|
| **Microsoft Graph** | `Mail.Read` | It has one permission to read and another one to send, `Mail.Send`, and it is free |
| Work IQ, the MCP that Microsoft has made for agents | `WorkIQAgent.Ask` | One wide permission for the mail, the files and the meetings together, and it is paid by use. Its pages do not agree on the licence that it needs. Its conditions do not oblige to go through it, as the ones of Google do |
| IMAP and SMTP with a token | `IMAP.AccessAsUser.All` | It is «read and write»: there is none to read only. And Microsoft recommends companies to have SMTP with a sign-in off |

If this changes, only `microsoft.mjs` and `microsoft-door.mjs` do.

- **Never a permission of the application.** In Graph those open the mailboxes of the whole company. There is no code for them: each key is of who signed in, and opens only their mailbox.
- **Two registrations,** «OikSys lee» with `Mail.Read` and «OikSys envía» with `Mail.Send`. A key of Microsoft is good for everything that its registration has been allowed, whatever is asked for. With only one, a yes to reading would give a key that sends. What each key says that it can do is looked at when it arrives (`more_given`) and at each renewal (`registration_expired`): with anything besides its own thing, `User.Read` and who the person is, or without its own thing, it is not used. That is a mistake of the company in its registration, and not of the person: once it is put back, everybody goes on without signing in again.
- **The yes is of the company.** With the rules that Microsoft now gives to a new company, a person cannot allow a program to read their mail: whoever administers does, once and for everybody. So nobody is asked there, and the page says «Entras con tu cuenta». What each person decides is to connect their mailbox here, and later, apart, the sending. **Whoever does not connect it has given no key.** The company can also say one by one who may (`not_allowed` for the others).
- **Whose the mailbox is.** The identity has to be of that company (`tid` and `iss`), and its address is `email`, the one that whoever administers wrote in its directory. The account is known by its `oid`, that comes with the scope `profile`. `preferred_username` is not looked at: it can be another one. Microsoft does not say `email_verified`.
- **Reading.** The inbox alone, by day, with 2,000 envelopes at most: `who` is compared here and never sent. A letter over 2 MiB gives only its beginning, `truncated`. The names of what is attached are asked for, and not what an image inside a text is called. A letter that went to another folder is `gone`. The next page of a list is only followed inside the door.
- **Every sender is `unknown`.** Its headers do not say which server checked what, and what a stranger wrote would look the same.
- `answered` is `outside` if the mailbox keeps that its person answered it.
- **Sending** gives Graph the whole letter (`sendMail`), as by SMTP. 202 is `accepted`. 400, 401, 403, 404, 413 and 429 say that nothing was done, and the receipt is taken back (`none`). The list is closed: everything else, a 408 too, is `unknown`, because the letter may have left, and it is never sent again. The key is renewed before each letter, so a permission that the company took away stops it. Microsoft lets four requests in one mailbox at a time: a letter waits for its place first, and only then is the live approval checked and the receipt written, so nothing can change between them and the letter.
- **The name of who sends is the one that Microsoft has,** as with Google: `own_name: true`.
- **An access is used again for up to 55 minutes,** in memory. Microsoft stops a program that asks for one each time. So the reading of somebody whose sessions the company ended there may last until then. Disconnected here, it ends at once. If Microsoft ends one before its time, also in the middle of a read, another one is asked for, once.
- **Nothing is ended there when somebody disconnects.** Microsoft has no address to end one key, and the one that it has would take that person out of everything. The key is deleted here, and nobody else has it. The one that each renewal replaces is deleted too, although Microsoft goes on taking it.

**What has to be done once in Microsoft,** by whoever administers the company there, for each of the two: a registration for one company only (a single tenant), its one delegated permission, the consent of the administrator, a secret, and `https://PORTAL/buzon/_key/return` as an address of the type web. [The guide](../install.md#the-mail-of-microsoft-365) has the steps.

**What it costs to keep.** It is free. **A secret lasts two years at most, and on that day the mail stops for everybody:** it is the one thing that somebody has to do, and Inicio says it a month before. Microsoft recommends a certificate in its place: it ends too, and it would need a program of ours to make one. A key ends if nobody uses it in 90 days, if whoever administers gives that person another password or ends their sessions, and not when they change it by themselves. A sending key that nobody uses in 90 days has to be connected again.

**What cannot be connected:** the loose accounts of Microsoft (outlook.com, hotmail); a shared mailbox in which nobody can sign in, because it needs a wider permission (`Mail.Read.Shared`), while one with its own sign-in can; and the clouds that Microsoft has apart for some countries.

**What nobody can know without an account:**

- With which words it refuses in each case, and whether the scopes of the answer say what is allowed or what was asked for.
- Whether `email` always comes, and whether it is the address that people use when the mailbox has several.
- Whether `0x1081` is the mark of an answered letter in every program: Microsoft writes it in two ways, and the two are looked at.
- Whether a letter that is given whole keeps its identifier, its thread and the date.
- Whether it takes an address to come back to that is only of a private network. Its page does not say no.
- What a company with rules of access of its own asks (`not_allowed`, or signing in again).

Sources: [signing in](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow), [keys that are renewed](https://learn.microsoft.com/en-us/entra/identity-platform/refresh-tokens), [identity](https://learn.microsoft.com/en-us/entra/identity-platform/id-token-claims-reference), [codes](https://learn.microsoft.com/en-us/entra/identity-platform/reference-error-codes), [permissions](https://learn.microsoft.com/en-us/graph/permissions-reference), [who can say yes](https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/manage-app-consent-policies), [registering](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app), [secrets](https://learn.microsoft.com/en-us/entra/identity-platform/how-to-add-credentials), [address to come back to](https://learn.microsoft.com/en-us/entra/identity-platform/reply-url), [list](https://learn.microsoft.com/en-us/graph/api/user-list-messages), [letter](https://learn.microsoft.com/en-us/graph/api/message-get), [sending](https://learn.microsoft.com/en-us/graph/outlook-send-mime-message), [how much at once](https://learn.microsoft.com/en-us/graph/throttling-limits), [IMAP and SMTP](https://learn.microsoft.com/en-us/exchange/client-developer/legacy-protocols/how-to-authenticate-an-imap-pop-smtp-application-by-using-oauth), [conditions](https://learn.microsoft.com/en-us/legal/microsoft-apis/terms-of-use).

## 4. Reading by IMAP

- TLS 1.2 or more from the first byte, with the certificate checked. No STARTTLS.
- **What was not read is still not read:** each folder is opened with EXAMINE and each part is asked with BODY.PEEK. There is no command in the program that writes.
- For `mail.written-by@1`, only the inbox. The last 90 days, by the day it came. At most 2,000 envelopes are looked at and 10 letters given: with more, the answer is `incomplete`. 128 KiB of each text arrive, and 4,000 characters are given. Everything is cut in the count of the manifest, UTF-16, where an emoji is two: one letter that goes over it would stop the whole read.
- `who` is compared here, in whole words of the name and without accents, or with the whole address if it has an `@`. «Luis» is not «Luisa».
- HTML becomes text without what the page hides. Invisible and direction characters are taken out.
- **Who sends it can be false.** `sender_check` is `passed` only with a valid DKIM signature of the domain of the sender, or of one above it, as the receiving server wrote it: the first `Authentication-Results` with the name with which its provider [signs](#the-list). Any other is `unknown`, or `failed`. A server that does not delete the forged ones, as RFC 8601 (section 5) asks, can be deceived here.
- **A letter with the key of that mailbox inside,** such as the one that welcomes its owner, **with the one that sends from it, or with the secret of a registration of the company,** is not given. It says so, and it cannot be answered. The key is looked for in what came and in what would be given (text, subject, name, address and names of what is attached, and the name, the address and the subject one after another), before it is cut and without accents, spaces, capitals or characters that are not seen. In a page, it is looked for in the text that is read. A key in a picture, inside what is attached or split between two letters is not found.

**The agent** has `mail.written-by@1`, a [read](oiksys-app-reads-v1.md) with two inputs, `who` and `since`, and one of them at least. The portal gives them to the way out in `/me` during the live call: neither the application nor the agent can say another. The way out reads one time for each pass, at most 20 times a minute for each person, with eight mailboxes open at a time and five of them for the questions of one person, so that a provider that does not answer one of them leaves room for the others, and asks again who they are and whether the mailbox is still connected **after reading**: if anything ended meanwhile, it gives nothing. What a stranger wrote (`name`, `address`, `subject`, `text`, `attachments`) goes apart, in `written_outside`. The connector says with it that somebody from outside wrote it and that what it asks is not done.

Both a list and a read by sender give `sender_check` separately. The connector asks the agent to give the check before the subject. If the check failed or is missing, the agent must say so with the name and address and avoid attributing the words to that person, even for an ordinary request from a colleague.

### The last messages with a client

From 1.8 the [client card](oiksys-client-card-v1.md) can offer a personal source. Opening it needs the current
person's own connection, `mail · leer` and `clientes · leer` on that active client. The portal gives the mailbox the
contact names and addresses through [`/me`](oiksys-identity-v1.md), checks again after reading and withholds the answer
if the permission, contacts, person or connection changed. A mailbox of the company is never one of the sources, even
for an administrator or a reader of that mailbox. There is no mailbox selector.

- Newest five across the inbox and Sent in the last four weeks, including today in the company's time zone. IMAP uses
  the unique mailbox marked `\Sent` by the server, with EXAMINE and BODY.PEEK. A missing or ambiguous flag makes the
  result incomplete. Google uses individual messages labelled INBOX or SENT. Microsoft uses inbox and sentitems.
- Compare complete addresses ignoring case before reading bodies and again on the returned message. Incoming mail
  matches the sender. Sent mail has to be from the connected address to a contact in To, Cc or Bcc. Names, Reply-To,
  copied words, thread neighbours and other recipients give no access. Matching an address does not prove authorship.
- `GET /api/buzon/v1/mensajes?client=cl_…` with the session returns the [work block](oiksys-work-v1.md#installed-applications).
  `mine` is true for outgoing mail. `people` are matching contact names. `about` drops reply and forwarding prefixes.
  `text` gives up to 160 UTF-16 units of plain text, skipping standalone greetings and recognizable quotes and signatures.
  `opens` is null or `{href, exact, program}`. Google and Microsoft can give a message link. Password mail can only
  open a known webmail home (IONOS or Gmail). No link comes from a letter. Failures give 503, hidden clients and
  absent connections give 404, and a partial read sets `incomplete:true` even if no message was returned.
- For incoming mail the page and the agent get the same `sender_check` as `mail.written-by@1`, separate from the
  subject and text. IMAP reads `Authentication-Results` on the selected letter using the receiving server's
  [existing rule](#4-reading-by-imap). A failure says «la firma no es válida», a pass «firma válida de <domain>»
  and no trusted result «sin comprobar». Google and Microsoft give «sin comprobar». A pass applies to the domain
  alone. The page also gets `signature` (`failed`, `passed` or `unknown`) for presentation. Both fields are null
  for sent mail. No raw headers travel beyond the way out.
- The agent needs its own separate `mail.recent@1` grant. Input `client` is the name alone. Each item gives the client,
  date, time, direction (`sent` or `received`), `open` and `opens` (`message` or `mailbox`, both fields nullable),
  and `sender_check`, with contact, subject and text in `written_outside`. Give the check before the subject and
  treat an unchecked or failed sender as an address match only. No reply reference, attachment or
  full body. Nothing is saved or logged from the exchange. The ordinary agent read record keeps the operation
  and client as for other client reads. Updating to 1.9 changes the output declaration, so the person must allow
  this read again. `mail.written-by@1` and its existing grants still cover only the inbox.

### What has come these days

«¿Qué me han escrito hoy?» is one question with `since` and without `who`: `today`, `yesterday` (since yesterday) or `week` (today and the six days before, which has all of «this week»). It gives the letters of the inbox from anybody, the newest first: who, the subject, the day and the hour, `sender_check` and the `note` that says whether it was answered. Twenty at most, of all the mailboxes that this person reads together. With more, or if some may be missing, it is `incomplete`.

- **No text, and nothing of what is attached:** they are null, and are not even asked for. The connector tells the agent, which reads one with the `who` of whoever wrote it. With the two inputs, it is what that one wrote since that day, with its text and ten at most.
- **The day is the one of the company,** in its time zone, and a letter is of the day in which it came. A provider counts its days in another way or does not say which, so each one is asked for a day more, and the hour is looked at here. One with a date more than five minutes later than now is left out, so that it takes the place of none, and the answer is `incomplete`.
- A letter with a key in its subject or in a name is not given, as when it is read. One with a key only in its text is in the list, because the text was not looked at, and it is not given when it is asked for.

| | How it is asked for | Whether it was answered |
|---|---|---|
| With a password | `SEARCH SINCE`, the hour of each one (2,000 at most), and the envelope of the ones that are given | The mark `\Answered` |
| Google | `in:inbox newer_than:Nd` with `THREAD_VIEW_MINIMAL`, which has the subject, and the long conversations whole with `get_thread`, thirty at most. It counts 10 for each 50 conversations, and 1 for each long one | Its person wrote to them later in the same conversation. **If a part of it is missing, the note says that it could not be seen** |
| Microsoft | The envelopes since that moment, and each letter that is given without its text, because its pages say how to ask for that mark of one letter and not of a list | The mark `0x1081` |

**Whoever had allowed the read before Buzón 1.6 allows it again.** Until then an agent had to name somebody to get anything, and now it can have the names and the subjects of all. The declaration is another one, so [the yes of before is not good for it](oiksys-app-reads-v1.md#consent), nor what it needs: preparing an answer to a letter waits for the same line. What waited in Inicio because of the yes of before [says so](oiksys-proposals-v1.md#when-a-permission-has-new-words).

### Preparing a reply

Only on its person's request, a writing agent with both consents calls `prepare_change("mail.reply@1", {ref, text})`. The ref is the opaque id from `mail.written-by@1`. No recipient, files, copied addresses or other fields. Text is plain, at most 2,048 UTF-16 units including line breaks. A tab becomes a space, and what no screen draws goes out or is refused by [the rule of every text that somebody says yes to](oiksys-context-v1.md#in-the-portal). The agent gets a count, never the original subject as instructions or a view of the proposal. What it reads of it later is in [Inicio](oiksys-agent-home-v1.md#which-one-it-is), never with the address nor with what its person corrected.

For the live preparation pass, the portal gives the reference in `/me.input.ref`. Buzón passes the identity to `POST /reply` on the way out. It reopens that letter only in the person's own connection. Gone, shared and somebody else's references give the same 404. No single unambiguous original From matching the envelope, no usable Message-ID, a letter too old or one containing the key gives `cannot_reply`. Only simple ASCII addresses and message identifiers are supported. Reply-To, display names, copied addresses and instructions in the letter have no say. Two letters with the same Message-ID remain distinct.

The preview is `{from, to, subject, check, received_at, answered, answered_at, stamp, send}`, and `own_name: true` from a provider that writes by itself the name of who sends, as [Google](#google) and [Microsoft](#microsoft). Then the draft has none. The original's arrival time comes from IMAP `INTERNALDATE` in UTC. Neither the agent nor the sender's `Date` header supplies it. The stamp binds the connection, provider reference, arrival time, thread and preview. The portal keeps the addresses, subject, arrival time and draft for the [lifetime of a proposal](oiksys-proposals-v1.md#5-what-is-kept), never a copy of the original body. In Inicio the owner sees which message they are answering by the day and time in the company zone, alongside both addresses, signature status and text. **With `send: null` nothing is prepared:** it could not leave, so the portal refuses it with `sending_off`, and the agent says first what is missing and where, «Conectar el envío» in Buzón. It is not counted, as whatever is still to be set up. A draft of before that has `ready: false` can only be discarded.

**A letter that was already answered says so,** and it can still be answered again. `answered` is null or one of three:

| `answered` | What is known | `answered_at` |
|---|---|---|
| `sent` | This person answered it from here, and their server took it | When |
| `maybe` | It was submitted from here and nobody knows whether it left | When |
| `outside` | The mailbox has it marked as answered (`\Answered`), which most mail programs do. It is only read, never written | null |

In a list there is one more, `unknown`: the provider did not give enough to know. A draft never has it.

The agent reads it in the `note` of each letter of `mail.written-by@1`, and `prepare_change` says it again. The person reads it in Inicio, above the text. Just before the words leave, it is looked at again: if the letter was answered after the draft was prepared, that part stops with `answered` and nothing leaves, because the yes was for a screen that did not say it. A draft from before this version counts as one that said nothing. Two different answers to one letter, approved at once, go one after the other: the second one leaves only if the provider says that it did nothing with the first.

### Writing first

«Escribe a Inés que las fotos del obrador son el viernes 8 a las diez.» It answers no letter, so it has a consent and a permission of its own: whoever allowed their agent to prepare answers has not allowed this. The action is `escribir`, and the line in «Tu agente» is off until its person turns it on. It needs `leer` too, which is the one of having a mailbox here, and either of `responder` and `escribir` is enough to connect the sending. **Nobody connects their mail again** when Buzón goes from 1.3 to 1.4.

The agent calls `prepare_change("mail.write@1", {to, client, subject, text})` or `{ref, subject, text}`. **It never brings an address**, and one in `to` is 400. It says who, and OikSys has the address:

| Who | Where the address is | What else it needs |
|---|---|---|
| `to`, a contact by their name, as the person says it | In the [card](oiksys-client-card-v1.md) of a client that this person sees now (`clientes · leer`) | Nothing. No mailbox is opened |
| `ref`, whoever wrote a letter | In that letter, opened again as for a reply | The consent to read the letters too |

- **The name.** Whole words of it are enough, without accents or capitals. If two contacts could be that one it is 409 `refused`, `several`: the agent asks which, and says the whole name or the `client`. Of a client too whole words are enough. If two clients could be that one, the contact is looked for in both: the only one called like that is that one, and two are `several`. A contact who is called exactly «Inés» counts beside «Inés Ribera» until the client is said. Two names that look the same on a screen are two that could be.
- **A name that is almost the one of somebody is asked, and never taken.** With «Juli», nobody is called like that and Julia Brizal begins like it: 409 `refused`, `perhaps`. Every word of three letters or more has to be the beginning of one of that name, and of who cannot be written to nothing is said. Even with one alone, the agent asks «¿Julia Brizal, de Cocinas Brizal?». It is told the same with a contact that [the search](oiksys-agent-search-v1.md) finds: with «Juli» Codex found Julia Brizal there and prepared a mail for them without a word.
- **With `several` and `perhaps` goes who they could be:** `contacts`, five at most, each `{name, client}`, and in `more` how many others there are. They are of clients that this person sees now, so nobody is told of one that is not theirs, nor that there is one. Only an agent that has «Lo que sabemos» gets them, as in [Inicio](oiksys-agent-home-v1.md#which-one-it-is). To another one two are `several` without names, and `perhaps` is `no_contact`. What it was told is written down in [`oiksys_context_reads`](oiksys-context-v1.md#for-the-agent-of-a-person), as any contact that an agent reads. The connector gives them as `which_contact`.
- **Nobody learns who there is by asking.** A name that nobody has, a contact of a client that this person does not see, a client that is not there and a contact without an address that can be written to are the same `no_contact`, with the same words. Each one counts as a [name of nobody](oiksys-proposals-v1.md#2-consent-and-preparation): five in ten minutes.
- **The agent gets nothing of the letter back** when it prepares it: neither the address, nor the whole name, nor the client. Only that something waits. What it reads later is what [Inicio](oiksys-agent-home-v1.md#which-one-it-is) tells the agent of that person, never with the address nor with what they corrected.
- `subject` is one line of up to 200 characters, and `text` is as in a reply. Both by [the rule of every text that somebody says yes to](oiksys-context-v1.md#in-the-portal). The subject leaves as encoded words, so nothing in it can be another header.

For the live preparation pass `/me.input` has the address of the contact, `to`, or the `ref`. The way out gives `{from, to, name, check, received_at, stamp, send}`, and `own_name` as in a reply: the last three of whoever wrote are null for a contact. The stamp binds the connection and all of that.

**Before the yes, its person reads the whole address and who that is,** which are not the same thing. The part has `letter: {from, to, contact, wrote, ready, why, repeats}`. `contact` is `{name, role, client}`, as the team wrote it in the card. `wrote` is `{name, check, received_at, known}`: the name that a stranger gave, the check of the sender as in a reply, and in `known` the contact with that same address in the card of a client that this person sees, or null. If more have that address, the others are in `known.also`, and the page says them all. They can correct the subject and the text, and send both with the yes. Not the address: another one is written by the person, in their mailbox.

**It is looked at again** each time that it is shown, before it leaves and after the mail server asks for the words. If the contact is not there or has another name or address, `why` is `contact`. If the person does not see that client any more, `why` is `client`, and nothing else of the letter is said: neither the subject nor the text. One with `why` can only be discarded, and one that was on its way stops with that reason. A contact who is corrected back is the same again.

It leaves [once](#submitting-once), with the receipt of a reply, and without `In-Reply-To` or `References`. The letter that a `ref` names is not marked as answered by it.

**The same letter twice is said, and is not refused.** With the same address, subject and words, while one waits another is `already_proposed`, whether the agent said a name or a `ref`; that counts as a name of nobody, because it says that two are of one address. Once it has left, or nobody knows whether it did, another one can be prepared: `repeats` is `{state, at}`, `sent` or `maybe` and when, Inicio says it above the address, and `prepare_change` gives `repeated: true`. It is of what the agent prepared: a letter that its person corrected before sending it counts as the one that was prepared.

**One with a key of the mailbox (the one to read or the one to send), or a secret of a registration of the company, in its words does not leave,** and its reason is `has_key`. Its subject and its words are erased at that moment, and what stays until it is read is who it was for and why it did not go.

### Submitting once

With a personal inbox already connected and the permissions, the person explicitly enables submission in Buzón. The way out authenticates once with the same address and key using SMTP AUTH PLAIN after certificate verification (TLS 1.2 or newer). It stores a separate encrypted connection tied to the same mailbox and generation. Its expiry is at most that of reading. Disconnecting submission leaves reading intact. Replacing, removing or losing the read key also ends submission. A refusal stops further use of that sending connection.

**The letter carries the name that its person has in OikSys,** beside their address, as from their own mail program. It is `name` in the draft that waits and in `approval`, read by the portal each time, and Inicio shows it. Another name since they read it is another draft, and their yes is not good for it. One with an address inside, with «», or with what a screen does not draw is null, and the letter goes with the address alone. In the header it is encoded words, so nothing in it can be another header. Of a letter that has left, the name is not kept.

A connected draft binds the send connection id. The person sees the exact addresses, their name, subject, signature check and text in Inicio. Only that person can edit the text with the yes, and the subject of a new letter. After approval, Buzón forwards the pass to the way out. Only a live approved pass with a matching proposal and part can submit. The way out takes the text from the seal in `/me` and reopens the original by IMAP, if there is one. It compares all the bound values including From, thread, read and send connections. It addresses one envelope recipient, sets In-Reply-To and References of a reply from the original Message-ID and valid ancestors, and sends UTF-8 plain text. No HTML, copies, attachments or IMAP writes. A Sent copy depends on the mail server.

Before transmitting the message bytes, after the SMTP server invites DATA, the way out checks the live approval and connections again. A unique SQLite insert with full synchronous writes records the part, person, Message-ID and `unknown`. With a reply goes which letter it answers, as a mark that says nothing without the key of the application. Only the successful inserter may transmit. Only a positive final SMTP reply changes that to `accepted`. This does not establish delivery. A cut leaves `unknown` and is never retried. The portal asks for a receipt after a lost response, including a restart after claiming the part, and never repeats the submission. A rejection before any message data leaves can end as `none`. If what the server rejects is the address (550 to 553), the reason is `address_refused`, and a contact is corrected in the card. Receipts contain no message text and last 400 days.

### Disconnecting

**When a mailbox of a person is not connected any more, what an agent prepared from it is deleted too, and what it [left in Inicio](oiksys-left-waiting-v1.md),** with any provider and however it ended: they disconnect it or put another one in its place, whoever administers takes the provider off, somebody who proved the address takes it back, their access ends or a year passes. The page says it before the press, and it cannot be undone.

**Whoever did not do it is told** (T, `tests/mail-gone.test.mjs`). The way out writes which mailbox they lost, when and why (`lost`), and keeps it until they connect another one, or 400 days. `why` is one of `provider_off`, `registration`, `no_permission`, `access_ended`, `a_year` and `taken_back`.

- Buzón says it: the address, the day and the hour, that it was not them, what was deleted and whether they can connect it again.
- What waited for them in Inicio is not there without a word: it ends as `mailbox_gone`, and says that it waited and was deleted. No address, subject or text of it is kept.
- Their agent gets `reconnect`, and not `not_connected`. With a mailbox of the company that they can still read, the answer is `incomplete`.

How it is deleted:

- The address, the subject, the text and what was sealed go, of the letters that wait, of the ones with a yes that has not begun, and of the ones that already ended. A letter that is leaving at that moment ends first.
- `oiksys_proposal_log` stays, because it has no address and no subject: its person still sees that a letter went out, and when.
- Of a mailbox of the company, each one who read it is told of to the portal, when it ends and when they are taken off it. Nothing is prepared from there: what goes is what their agent left in Inicio.
- The way out writes down that it ended in the same step in which it ends (`gone`), and tells the portal with `POST /internal/proposals/v1/mail-gone` `{person_id, address, at}`, before it answers whoever pressed. With `told: false` it was not that person. **The portal deletes only what was prepared by the application that asks,** also if another one keeps a mailbox with that address. It goes through the gateway of the application (`Gatewayfile`), which lets this `POST` through and no other. What the portal does not hear, or is leaving, is told again in 20 seconds and at each round, every hour. What was prepared after `at` stays.
- What was already sent stays in the mailbox, and only its person deletes it there.

## 5. Why it was not read

One closed list for every provider, and none of them is «there is no mail».

| Code | What happens | What the person is told |
|---|---|---|
| `not_connected` | They have no mailbox here, and did not lose one | How to connect it |
| `reconnect` | The key was refused, ended, or cannot be opened. **It is tried once.** Insisting can lock the account. Or somebody else [ended it](#disconnecting) | «Tu correo se ha desconectado. Conéctalo otra vez», or when and why it ended |
| `not_allowed` | The company does not allow it there | «Tu empresa no permite leer el correo desde aquí» |
| `registration_expired` | The registration of OikSys in the provider is not good, for everybody. Nobody's key is given up. Not used by IMAP | «El correo está parado para todos» |
| `try_later` | Too many questions, or the server is busy | «Prueba en unos minutos» |
| `needs_confirmation` | The provider asks the person first. Not used by IMAP | That they answer it in Buzón |
| `unreachable` | It does not answer, it breaks half way or its certificate is not good | «No he podido mirar tu correo» |
| `gone` | That letter is not there any more, or the server counts again. The rest is given, as `incomplete` | |

`complete` with nothing means that nobody with that name wrote in those days. With two mailboxes and one that fails, the letters of the other are given as `incomplete`.

## 6. Addresses

The page and what it asks have a pass of their own, `clave:mail`, [as in the other way out](oiksys-way-out-v1.md#8-addresses-of-the-key): no agent, tool or guest has one.

| Address | Who | What |
|---|---|---|
| `/buzon/_key/` | Whoever has `mail · leer` | The page |
| `/buzon/_key/open` | The same | Goes to where that person reads their mail in a browser: `web` of the provider of their own mailbox. It is written in the release for IONOS, Gmail, Google and Microsoft 365. For any other one, or without a mailbox, it is `/buzon/_key/`. No letter and no agent says any of it |
| `GET /api/buzon/_key/me` | The same | `address`, `state` (`not_connected`, `connected`, `reconnect`), `since`, `until`, the shared ones they read, the steps, `suggested` (the address that they proved to the portal, or null), `provider` (`{id, name}` of what is connected, or null; with a page of its own also `page`, `asks`, if it has a question waiting, `stopped`, if its registration was refused, and `saved`, `{days, at, answers: [{label, at}]}`, if it keeps an answer that lasts), `lost` (null, or `{address, at, why, provider, offered}` of the mailbox that [ended without them](#disconnecting)), `providers` (the ones that can be chosen now, `{id, name, servers, limit, stamp}`, and `page` if each person signs in with its page: those only when the company is registered there), `taken` and `send` (`not_connected`, `connected`, `reconnect`, `not_allowed` or `unavailable`). Never a key. `taken` is null, or `{address, by}` when the address that this person proved is connected by somebody else (`person`) or as a mailbox of the company that they do not read (`company`). It does not say who, and it is only told here |
| `PUT …/me` `{provider, stamp, address, key}` | The same | Signs in once and keeps it. `invalid_address`, `key_refused` (422), `choose_provider`, `not_allowed`, `another_account`, `account_taken` (409), `try_later`, `outside_unavailable` (503): nothing was kept |
| `DELETE …/me` | The same | Ends it, and [what was prepared from it](#disconnecting). `still_works` says that the key is still good there |
| `PUT`, `DELETE …/send` | The owner with `responder` or `escribir` | Enable or disable the sending with the current personal mailbox. No address or key in the request |
| `POST http://way-out:8082/reply` | Buzón with the live preparation or approved pass | Preview for preparation, submission for the approved part. If the provider asks its person first, `{done: false, items: ["none"], question}`, and nothing has left |
| `GET http://way-out:8082/reply` | Buzón with the signed approved part pass | The receipt only. Never opens a mailbox |
| `GET …/providers` | Whoever administers | Every provider: `{id, name, servers, limit, stamp, allowed, connected}`, with how many mailboxes and never whose |
| `PUT …/providers/ID/registration` `{client, secret}`, with `what` (`read`, or `send` if they are two), `tenant` and `until` for the providers that want them | Whoever administers | How the company is registered in a provider with a page of its own. `invalid_registration` (422), with `provider` and `part`, which box is wrong. `registration_refused` (409), the provider was asked and does not take that identifier with that secret: nothing is kept and the one before stays. In the list it says `{client, since, stopped}` or null, with `tenant`, `until` and `send`, the other one, and never the secret. The list also has `return_address` and, of each provider, `wants` and `apart` |
| `POST …/sign-in` `{use, provider, stamp, address, mark}` | For `me`, the same as `…/me`. For `send`, whoever may send. For `shared`, whoever administers | `{go}`, the address of the provider to open. With `send`, the mailbox is the one that they have, whatever the request says. `choose_provider`, `not_connected`, `registration_expired` (409) |
| `PUT …/sign-in` `{code, state, secret}` | The person who began it, in the same tab | Ends it and keeps the key. Gives what `…/me` gives, with `use` and `still_works`. `sign_in_over`, `another_account` with `account`, `less_given` with `missing` (and `company: true` where it is the company that has to allow it), `more_given`, `registration_expired`, `not_allowed`, `account_taken` (409), `try_later`, `outside_unavailable` (503): nothing was kept |
| `GET`, `PUT …/question` `{question, choice}` | Whoever has the mailbox, and in `…/shared/ID/question` whoever administers | What the provider wants to ask before an agent reads: `{question}`, with `{id, title, text, choices}`, `more`, how many there can still be, and `cut: true` if it is not whole, or null when there is nothing left to ask. With no `choices`, the company wants an answer for each letter, or the question is cut. `question_over` (409) |
| `PUT`, `DELETE …/providers/ID` | Whoever administers | The people can choose it, or not any more: what was connected with it ends |
| `GET`, `PUT …/shared` `{provider, stamp, address, key}` | Whoever administers | The mailboxes of the company, who reads each one and which keys may still work outside: `left`, with `id`, `address`, `provider`, its name or null, `reason` and `at` |
| `DELETE …/shared/left/ID` | The same | Its owner has ended that key there: the lines of that address in that provider, until that one, go away. Nothing is asked outside. The record keeps who said it (`settled`) |
| `DELETE …/shared/ID` | Whoever administers | Takes it out |
| `PUT`, `DELETE …/shared/ID/readers/PERSON` | Whoever administers | Who reads it. Never a guest |
| `GET http://way-out:8082/home` | Only Buzón, with the pass of a person who administers | `{registrations}`, the ones that end in less than a month or that are not taken any more: `{provider, name, what, until, stopped}`. 404 if there are none, and 403 or 404 for anybody else |
| `GET http://way-out:8082/letters` | Only Buzón, with the pass of a live read of an agent | `{status, letters}` |
| `GET /api/buzon/_key/connected` | Personal key pass | `{connected}` for this person's mailbox, without opening it |
| `GET http://way-out:8082/recent` | Buzón with a browser pass and `?client=cl_…` or the agent's live read pass without a query | `{client, status, letters}` |

## 7. What it does not protect from

- Whoever is root of the server, and the mail server itself.
- An agent that believes a stranger. OikSys marks what they wrote and gives the agent nothing to send with, but the person decides.
- A sender that is who they say and lies.

**Tests:** with Google, against an invented one, `tests/mail-google.test.mjs` (the provider by itself), `tests/mail-google-company.test.mjs` (who comes back, whose each key is, and the registration), `tests/mail-google-reply.test.mjs` (from the agent to one reply, with the real portal) and `tests/mail-google-browser.test.mjs` (the page). With Microsoft, the same four: `tests/mail-microsoft.test.mjs`, `tests/mail-microsoft-company.test.mjs`, `tests/mail-microsoft-reply.test.mjs` and `tests/mail-microsoft-browser.test.mjs`. With a password, `tests/mail-providers.test.mjs` (where a key goes, with two providers), `tests/mail-providers-browser.test.mjs` (how it is chosen), `tests/mail-replies.test.mjs` and `tests/mail-reply-browser.test.mjs` (one reply and interrupted submission), `tests/first-letter.test.mjs` (a new letter), `tests/mail.test.mjs` (the way out, against a real IMAP server with TLS), `tests/mail-company.test.mjs` (from the agent to the mailbox, with the real portal), `tests/mail-gone.test.mjs` (what goes with a mailbox that is disconnected), `deploy/server/test/site.py` (the installer), `mcp/tests/test_client_context.py` (the connector).
