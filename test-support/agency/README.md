# A day in Agencia Tejado

Run this from the checkout on the host after updating the invented agency or a copy of it. Use the Incus name of the copy for a rehearsal.

```sh
node test-support/agency-day.mjs <incus-container> /path/to/muestra
```

The folder contains `piezas/` and `piezas/mini/`. The names, times and filenames in `day.json` come from `muestra.json`. Its `installed` and `original` IDs identify the invented directory and the earlier sample work. A different directory stops the command. It never signs anybody in or contacts Plane.

The command prints 28 lines for two personal permissions, six texts, three appointments and seventeen pieces. The date is local to the agency when the command first runs. Existing appointments keep their dates. Only the exact three earlier posters can be replaced, each while it is still undecided at version one. An old open page cannot decide on the replacement.

The portal, Citas and Campañas each prepare one transaction before any of them commits. A failure during preparation rolls all three back. They have separate databases. If a connection fails during the final commits, run the same command again. The permission history, text IDs and deletion records, and a single `agency_day` receipt in each sample SQLite file keep a repeat from undoing later work.

For a fresh company, run `node test-support/company-with-applications.mjs`. Open [Bea](http://localhost:4400/__entrar?quien=bea) for three decisions or [Nora](http://localhost:4400/__entrar?quien=nora) for the requested change. The checkout includes all eighteen small JPEGs and both versions of the poster and the other two pieces awaiting a decision at full size. The installed agency gets every full-size picture.

## Its mail

[`mail/`](mail/README.md) is a mail server for its people, so that Buzón has something to read. One command puts it in the agency or in a copy: `test-support/agency-mail.sh`.

## Its chat

[Canales](chat/README.md) is the agency's invented chat with its own OAuth and MCP server. Install or update it with `test-support/agency-chat.sh`.

## Its phones

[Bolsillo de prueba](telegram/README.md) provides five invented phones and a local Telegram Bot API for messages and notices. Install or update it with `test-support/agency-telegram.sh`.
