# Bolsillo de prueba · five invented phones and one bot

A closed rehearsal for Agencia Tejado. Anyone with the page can choose any of the five phones and make the bot. Never put real messages or a real bot token here. No webhook or traffic to Telegram.

## Install on the host

```sh
test-support/agency-telegram.sh CONTAINER 8500
test-support/agency-telegram.sh COPY 8500 9500
```

Open the printed HTTPS address (outside port in a copy). The service runs inside Incus at `/srv/agency-telegram`, independent of the portal. Repeat the command to update. The database, key digest, update queue and conversations under `data/` survive an update and restart.

1. Choose **Crear el bot** on the home page and confirm. Its username is **TejadoAvisosBot**. Copy its key straight to the program that will use it, then close the receipt. The page shows it only once. To replace a lost key, revoke it from the host and issue another on the same page. This preserves the bot and messages.
2. Open **PAGE/TejadoAvisosBot?start=CODE**, using the printed page origin instead of PAGE. Choose Marta and press **Iniciar** to send `/start CODE`. Viewing the link alone sends nothing. Alternatively open Marta directly and type the command or any text. **Bloquear** and **Desbloquear** act on her phone alone.
3. Open Luis to see his own messages. **Grupo de prueba** lets someone add the bot and speak in a group. Group updates have a negative chat ID and must never link a private phone.

## For the way out

- **Bot API origin** `https://telegram.tejado.test:18500`. The client appends `/bot<TOKEN>/getMe`, `/bot<TOKEN>/getUpdates` or `/bot<TOKEN>/sendMessage`. No token in a log, command line or screenshot. Resolve `telegram.tejado.test` to `172.17.0.1` inside the lab and trust `/srv/agency-telegram/data/root.crt`. Only the browser pages use the outside port.
- **Start link origin** the printed HTTPS address. Use the bot username from getMe with the start link above. The link accepts 1–64 letters, digits, hyphens or underscores. The browser never needs the bot key to start a conversation.
- JSON and form POST or GET with query arguments. Success is `{ok:true,result:…}`, with a User, an array of Updates, or the sent Message. In private chats `message.from.id` on an incoming message equals `message.chat.id`. Names are invented. The phones in order are Marta (5100000001), Jorge (5100000002), Luis (5100000003), Nora (5100000004) and Bea (5100000005). These IDs exercise integers larger than 32 bits.
- Failed calls have the corresponding HTTP status and `{ok:false,error_code,description}`. Expect 400 for a chat that has not started, 401 for a revoked key, 403 for a block, 409 for overlapping polling and 429 with `parameters.retry_after` in seconds. A lost send response says nothing about delivery.

## Rehearsal controls

```sh
phone() { incus exec CONTAINER -- /srv/agency-telegram/control "$@"; }
phone drop                 # commit the next successful send and cut the reply once
phone rate 30              # sendMessage returns 429 with retry_after 30
phone fail                 # sendMessage returns 500
phone slow 15              # delay sendMessage by 15 seconds
phone echo                 # sendMessage error repeats the request URL including the key
phone normal               # stop fault injection
phone revoke               # invalidate the current key, including for a waiting poll
phone week                 # a week without updates: the next update_id is chosen at random, and is a lower one
phone reset                # clear chats, blocks, updates and faults, keep the bot and current credential
```

Only one fault at a time. Never log the body of an error in the echo rehearsal.

For `rate`, `slow`, `fail` or `echo`, append a method to target it instead, e.g. `phone echo getMe` or `phone rate 20 getUpdates`. Delays and retry intervals are 1–120 seconds. New commands affect new calls. A poll already in progress notices revocation within half a second.

## What this lab models

The [Bot API](https://core.telegram.org/bots/api#getupdates) defines the results, queue and offset rules. Incoming messages and bot membership changes wait up to 24 hours. Positive offsets acknowledge lower IDs, also one that arrives while that poll waits. Negative offsets retain the last N. A poll has a limit of 1–100 updates, a timeout of 0–120 seconds here and a remembered `allowed_updates` list. A second poll ends the first with 409, as [reported by Telegram client users](https://github.com/yagop/node-telegram-bot-api/issues/1350). The group has privacy mode off. A user adding the bot produces a service message, and blocking or unblocking produces a `my_chat_member` update. The [first contact rule](https://core.telegram.org/bots#how-do-bots-work) and [start parameters](https://core.telegram.org/bots/features#deep-linking) apply.

[sendMessage](https://core.telegram.org/bots/api#sendmessage) accepts 1–4096 characters after parsing. The lab returns text and entities with UTF-16 offsets. Plain URLs become links. Literal tags remain text unless the sender specifies `parse_mode`. HTML, Markdown and MarkdownV2 cover common inline emphasis, code and web links. The lab escapes text, only opens HTTP(S) links and fetches no previews. It does not implement all nesting and escaping rules, custom emoji, explicit entity input, media, edits or Telegram-specific URL schemes.

I could not verify the exact refusal wording, rate thresholds, link detection and rendering quirks of each client or when a live server discards a poll. Status codes, examples and explicit fault controls make these cases repeatable. This is a local substitute, never a connection to a real account.

## Disposable test

The service needs systemd, OpenSSL and Python 3.11+ with SQLite. No package install. To use it without host forwarding, copy the files as in [agency-telegram.sh](../../agency-telegram.sh), then run `bash /srv/agency-telegram/up.sh http://127.0.0.1:28500` inside the Incus lab. The argument is the browser origin and must match exactly for form submissions. The API remains private. A cloned lab with a different Incus name keeps the conversations but must issue a new key. Only a digest of the bot key is stored.

**Destructive, for an isolated copy only.** Resolve the private name above in the copy. In `/srv/agency-telegram`, use a test environment with [python-telegram-bot](https://python-telegram-bot.org/) (tested with 22.5) and run `python check.py --reset-disposable-lab`. It erases the conversations, issues and revokes keys, receives a start command from a phone, sends to it and exercises the failures. It leaves the bot without a key.

To remove, disable and stop `agency-telegram.service` and the matching `tail@PORT.socket` if enabled, remove the Incus devices webPORT and tailPORT, then run `sudo tailscale serve --https=OUTSIDE off` on the host for that page only. The data stays under `/srv/agency-telegram/data`.
