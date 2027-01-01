# A notice in Telegram, and a message with a yes: `oiksys.telegram.v1`

Marta links her Telegram once, in «Mi perfil», and chooses it for her notices. She tells her agent «dile a Luis por Telegram que el cartel está listo», reads the words and who gets them in Inicio, says yes, and Luis has the message once, with her name.

**State** Joined on 31 December 2026, and used with an invented Telegram only.

| Piece | What it does | Where |
|---|---|---|
| **The card** | The [manifest](oiksys-modulo-v1.md) of the application `telegram`, and nothing else: no code | `deploy/telegram` |
| **The way out** | The only one with the key of the bot and with the chat of each person. It links, it sends, and it is also the application: [there is no other container](#7-how-it-is-installed) | `deploy/server/telegram-out` |
| **The portal** | Whose turn it is, who may, what is read before the yes, and where each person wants their notices | `src/work-notices.mjs`, `src/proposals.mjs`, `src/personal-change.mjs` |
| **The connector** | No tool of its own: `list_app_reads` and `prepare_change`, whose descriptions name Telegram, so that whoever is asked for it finds them. Whether this company has it is said only by `list_app_reads` | `mcp/plane_mcp/tools/app_reads.py` |

**The account is a bot of the company,** never the personal Telegram of anybody: that key would open all their conversations. A bot cannot write first, so only who has linked theirs gets anything.

## 1. The card

`servidor.bot`, in the place of `salida`, `correo` or `mcp`: `{"programa", "steps"}`, the name that people read and how the bot is made, in 1 to 6 sentences for whoever administers. It has no page in the menu (`interfaz.menu: false`), no data of its own and no client (`acceso.por_cliente: false`).

| Permission | What it is |
|---|---|
| `telegram · leer` | Linking one's Telegram, and receiving there |
| `telegram · escribir` | Sending a message after reviewing it. As in any change that an agent prepares, `mcp · editar` too |

One operation, `telegram.say@1`, a [personal change](oiksys-proposals-v1.md#a-personal-change):

```json
"input": { "to": { "type": "person" }, "text": { "type": "string", "maxLength": 2048 } }
```

## 2. The bot of the company

Whoever administers makes it with @BotFather and pastes its key in `/telegram/_key/`, that «Programas para agentes» leads to. The way out asks the program whose key it is, and keeps it only if it is of a bot, and if no other program is reading it (`bot_in_use`).

- **The key is in the way out,** encrypted, in `/var/lib/oiksys-keys/telegram`, that no copy takes. No page, agent, portal, log, error or database has it. In the Bot API it is inside the address, so an error of the network is thrown away whole, no address is written anywhere, and an answer with the key inside counts as one that nobody understands.
- Another key of the same bot keeps every link. Another bot ends them all, once its key is kept: nobody has spoken to it yet. If it cannot be kept, the bot and the links stay as they were.
- Telegram takes some seconds to answer. Whoever does not administer any more when it does puts nothing.
- If Telegram refuses the key, nothing goes out until there is another one, and the page says so.

## 3. How a person links theirs

In «Mi perfil», «Tus avisos» → «Telegram»:

1. The page asks for a code: 8 characters, good for 10 minutes and **once.** Only the last one that was asked for is good. It is in the memory of the way out and nowhere else. Asking for another one, or undoing the link, also ends the one that is being used at that moment.
2. «Abrir Telegram» opens the bot with it (`<name>/<bot>?start=<code>`), and the person presses «Iniciar». It can also be typed there by hand.
3. The page says whose Telegram it is, by its name there, chooses it for their notices, and lets them undo it. In Telegram the bot says of which person of OikSys it is now, so a link that somebody else sent is seen for what it is.

**One Telegram is of one person.** One that is already of somebody else is not linked, and both sides say so.

**Of what arrives, only a code is looked for.** Only in a private conversation, and only from its owner. Nothing else is kept, written in a log, or given to anybody, and nothing in OikSys starts with it. The bot answers with one of these four fixed sentences. The last two, once a minute at most in each conversation and thirty times in all, so that nobody can use up what Telegram lets the company send:

| What arrives | What it says |
|---|---|
| A good code | «Este Telegram queda enlazado con Marta Roble en OikSys. Si no lo has pedido tú, bloquea este bot.» |
| A good code, from a Telegram that is of somebody else | «Este Telegram ya está enlazado con otra persona. Desenlázalo antes en su perfil de OikSys.» |
| A code that is old, used or wrong, no code, or anything from a stranger | «Para enlazar tu Telegram hace falta un código nuevo. Pídelo en OikSys, en Mi perfil.» It never says which, nor of which company it is |
| Anything from who is linked | «Aquí no lee nadie. Contesta a quien te escribió por donde habláis siempre.» |

After five wrong codes from one conversation, its codes are not looked at for 10 minutes.

**A link ends** when its person undoes it, loses `telegram · leer`, leaves the company, or has [all their agents ended](oiksys-way-out-v1.md#6-how-a-key-ends). That is asked each hour, and also before anything is sent to them. If the portal does not answer whole, nothing ends and nothing is sent. A link has the chat encrypted beside the key, so a copy brings none back. The database only has a mark, to know the same Telegram again. The secret that it is made with is also beside the key: from a copy, the number of nobody comes out. A link that does not open holds no Telegram, so whoever has that one now links it.

**Which messages are read.** The way out asks with `offset` only once after each group, to say what it has read, and then without a number. After a week without messages Telegram [chooses the next number at random](https://core.telegram.org/bots/api#update), and whatever is below `offset` counts as read.

**Telegram says that it cannot write to them,** with a 403 (they blocked the bot, or closed that account): the link stays as `blocked`, nothing more is sent there, and «Mi perfil» says it. They unblock it and link again. A 400 is of that one message, and the link goes on.

## 4. Where a person wants their notices

One value more in `oiksys_notice_preferences`, `way`: `mail`, that is what everybody has, or `telegram`. `enabled: false` is still neither. The version before ignores it and sends mail.

The page is [«Mi perfil»](#3-how-a-person-links-theirs). `GET /api/bff/v1/work-notices` gives `{"enabled": true}` as before. **With Telegram installed, and only to who has `telegram · leer`,** also `way`, `telegram`: `on`, or `off` while whoever administers has it turned off, and `mail`: whether they have a verified address. Without one, what does not reach their Telegram goes nowhere, and «Mi perfil» says so. `PUT` takes `{"enabled"}` as before, or `{"enabled": true, "way"}`. A change of `way` does not lose what was already waiting.

What sends it is [the same as by mail](oiksys-work-notices-v1.md): the same work, ten minutes, once, the same sentence and the same link, without names or words. Only the last step changes. The portal asks `POST http://gateway-telegram:8080/internal/notice` with a signed header of its own type, `oiksys.work-notices.v1+jwt`, for `telegram`, 15 seconds, with the person in `sub` and good for one call. No agent, person or tool can have one. The words are of the way out.

| It answers | When | The portal |
|---|---|---|
| `{"sent": true}` | Telegram has it | Nothing more |
| `{"retry": true}` | It surely did not leave, and it may later: too many requests | Tries again after 2, 5 and 15 minutes. If the last one does not leave either, it goes by mail |
| `{"mail": true}` | It surely did not leave, and it will not: not linked, blocked, no bot | Sends it by mail **now,** in that same attempt |
| Anything else, or nothing | Nobody knows | Nothing more. It can cost one notice, never a second one |

While Telegram is turned off, or the person has lost the permission, their notices go by mail without asking anybody. Their choice stays. Who has no verified address and chose Telegram gets them only there.

## 5. A message to somebody of the company

`prepare_change("telegram.say@1", {to, text})`, only when its person asks for it. `to` is the name that they said.

**The portal looks for the name** [as in any change that names somebody](oiksys-proposals-v1.md#2-consent-and-preparation): whole words are enough when they are of one person alone, and two who are called or look the same are nobody. Then it asks the way out, with their identifier or with none, whether they have linked theirs.

**There is one answer for a name of nobody, for a name of two and for who has not linked their Telegram or has blocked it:** 409 `refused`, `not_linked`. So nobody learns who works in the company by asking, nor by the time that it takes: for a name of nobody the same is looked at, of whoever asks. Each one counts as a name that did not match, and after five in ten minutes that connection gets 429 `too_many_names`. The same words again for somebody who has them waiting are `already_proposed`, and that counts too, because with two names it says that they are of one person. In no page does anybody see whether a colleague has linked theirs, so the agent is told to say only that it cannot be sent by there, without reasons, not to ask again for a name that it has, and to offer what does work: [a question](oiksys-requests-v1.md) in the Inicio of whoever can answer it. **«Escríbele a Inés» may be a contact of a client:** if somebody is called like that, or almost, among the contacts with an address of the clients that this person sees, the same answer has them in `contacts`, [as a new letter does](oiksys-mail-v1.md#writing-first), and the agent asks which one and whether it is by mail. If there is only one, with just the whole name that was said or of the client they are speaking of, and nobody said «por Telegram», it does not ask: it prepares the mail, and its person reads for whom before it leaves. It is looked at in the three cases, so it says nothing of who works here. Of one that waits or was sent, [Inicio](oiksys-agent-home-v1.md#which-one-it-is) tells an agent that may prepare here who it is for, by their whole name, and how it begins.

Other reasons: `not_ready` (there is no bot, or its key was refused), `sender_name` (the person who sends is called or looks the same as somebody else, so the message would not say who it is from) and `program_off`.

**What its person reads in Inicio** before the yes, in `GET /api/bff/v1/proposals`:

```json
{ "client": null, "things": 1, "text": "El cartel está listo",
  "message": { "program": "Telegram", "from": "Marta Roble", "account": null, "place": "Para", "where": "Luis Pardo", "everybody": [] },
  "items": [ { "title": "Luis Pardo", "who": [{ "name": "Luis Pardo", "id": "…", "photo": null }], "due": null, "labels": [] } ],
  "without": [] }
```

`from` says that it goes out from the bot of the company with that name, and not from an account of theirs. They can correct the words with the yes. The six seconds, `undo`, `discard` and `read` are [the ones of every list](oiksys-proposals-v1.md#3-the-yes).

**What the other person gets,** and nothing more. It is plain text, without `parse_mode` and without previews, so the words are the ones that were read:

```text
Marta Roble te escribe:

El cartel está listo
```

**After the six seconds** the portal looks again: the sender has the permission, the consent, the agent and the same name, the program is on, and the one who receives is of the company, is called the same and nobody looks like them. The way out asks the portal for both people, looks for the link that there is now, asks once more whether the yes is good, writes down `unknown` on the disk, and only then sends.

| How it ends | `outcome` | `reason` |
|---|---|---|
| Telegram has it. It does not say that anybody read it | `done` | null |
| It did not leave | `none` | `not_linked` (they undid it, or blocked the bot), `cannot_receive` (they left, or are called another way), `sender_name`, `access`, `program_off`, `not_ready`, `try_later`, `unavailable` |
| **Nobody knows** | `unknown` | `interrupted` |

- **It surely did not leave** only when it stopped before that line on the disk, or when Telegram says it itself: JSON with `"ok": false` and the HTTP status 400, 401, 403, 404 or 429. The number inside (`error_code`) is not looked at, because Telegram says that it may change. Any other thing is that nobody knows: a cut, a 500, a page of somebody in the middle, or an answer with the key inside.
- **It is never sent again,** not even after a restart. The receipt has the part, the person, the moment and the result, no word of it, and lasts 400 days.
- After a 429 nothing is sent before what it says in `retry_after`, not even after a restart, and a day at most. The one of `getUpdates` only stops asking for what arrives. The page of the bot says until when. A person sends 20 messages a minute at most.

## 6. Turning it off

- **For everybody, in «Programas para agentes»:** no agent prepares, nobody says yes, what is in its six seconds does not leave (`program_off`), and the notices go by mail. The links stay. Turned on again, everything goes on as it was.
- **Taking the key out,** in the page of the bot, does the same and also stops listening.

## 7. How it is installed

```sh
sudo deploy/server/oiksys add-app deploy/telegram --roles admin member \
  --outside https://api.telegram.org --sign-in https://t.me
```

`--outside` is the only name that is ever called. `--sign-in` is the one that a browser opens, and the way out never calls it. Both are read before saying yes and cannot be changed later. A redirection is not followed. `--private-outside` works as [for the others](oiksys-way-out-v1.md#private-https-destinations), with one line in `host` for the first name.

OikSys asks (`getUpdates`) and nobody calls it, because it lives in a private network. Only one asks at a time: while an update is tried, the new one does not. Without the application nothing changes for anybody, and the choice does not come out.

It needs [the door for agents](../install.md#the-door-for-agents) open for the messages, and not for the notices.

## 8. Addresses

Their answers have `schema_version: "oiksys.telegram.v1"`. Those of `_key` have the pass `clave:telegram`, [as in the other ways out](oiksys-way-out-v1.md#8-addresses-of-the-key), and need `telegram · leer`, also for who administers.

| Address | Who | What |
|---|---|---|
| `/telegram/_key/` | Whoever has `leer` | The page of the bot, for who administers. The others are led to «Mi perfil» |
| `GET /api/telegram/_key/me` | The same | `{program, state, account, since, bot, code, administers}`. `state` is `not_ready`, `not_linked`, `linked` or `blocked`. `account` is the name there. `code` is null, or `{until, state}` with `waiting` or `taken` (it came from a Telegram of somebody else), and never the code itself |
| `POST …/me` `{}` | The same | A new code: `{code, open, until}`. The one before is over |
| `DELETE …/me` | The same | Undoes the link |
| `GET …/registration` | Whoever administers | `{program, bot, open, since, state, wait, steps}`, with `open` the address of the bot in Telegram. `wait` is `{messages, links}`: until when Telegram has asked not to send, or not to ask for what arrives, or null. `state` is `none`, `on`, `refused` or `taken` (another program is reading the same bot). Never the key |
| `PUT …/registration` `{key}` | The same | Keeps it. `key_refused` (422), `bot_in_use` (409), `outside_unavailable` (503): nothing was kept |
| `DELETE …/registration` | The same | Takes it out |
| `POST http://gateway-telegram:8080/internal/notice` | Only the portal | Section 4 |

`GET /api/admin/config` gives `bot: "/telegram/_key/"` with the switch of this program, so that «Programas para agentes» leads there.

## 9. What it does not protect from

- **Telegram can read what goes through a bot.** A message leaves the company, and its person reads that before the yes. A notice has nothing to read.
- Whoever has the phone or the account of somebody reads what comes to it, until the link is undone.
- Whoever is root of the server, or has the key of the bot in another place.
- A person who writes something false with their own name.

**What its public pages do not say,** and the first real bot will: with which status it answers when a person has blocked the bot (403 here) and when two programs read the same one (409 here).

**Out of this version:** the real Telegram until the company makes its bot, groups, files, answering from Telegram, and a message to somebody outside the company.
