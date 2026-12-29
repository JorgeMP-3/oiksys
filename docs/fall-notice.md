# A notice when it falls

If the company's OikSys stops working, its owner gets a mail between five and ten minutes later, also when the server is off. When it works again, another one. On a normal day, nothing.

**A server that is off cannot tell anybody.** So every two minutes it calls another machine, and that one writes when the call is missing or says that something is wrong. It has [Healthchecks](https://github.com/healthchecks/healthchecks), which is free software: an account at [healthchecks.io](https://healthchecks.io/) or the same program on a machine of your own.

## The page of the owner

Give it to the owner on the day it is turned on. The mails say the same.

> **Si te llega un correo de OikSys**
>
> El asunto empieza por una palabra en inglés. **UP** es que ya está bien: no hagas nada. **DOWN** es que algo va mal:
>
> **«DOWN | OikSys…»: no funciona, o no para todos.** Antes de llamar a nadie, lee el final de este correo, debajo de «Last Ping Body»:
>
> 1. Si pone «No reinicies el servidor», reenvía este correo a quien lo instaló. No hagas nada más.
> 2. Si pone «todo funciona», cierra OikSys en el móvil y ábrelo otra vez. Si se abre, lo que falla es este aviso. Díselo sin prisa a quien lo instaló.
> 3. Si pone otra cosa, o no se abre, ve a la web donde alquilas el servidor. Si está apagado, enciéndelo. Si está encendido, reinícialo **una sola vez**. No toques nada que diga reinstalar o borrar.
> 4. Espera diez minutos. Cuando vuelva te llegará otro correo, con UP en el asunto.
> 5. Si no llega, reenvía este correo a quien lo instaló.
>
> **«DOWN | Disco de OikSys…»: queda poco sitio, o ninguno.** Con el disco lleno nadie puede iniciar sesión.
>
> 1. Llama hoy a quien lo instaló y reenvíale este correo. Al final está cuánto queda. Si alguien ya no puede entrar, llama ahora mismo.
> 2. No apagues ni reinicies el servidor. Así no se gana sitio, y OikSys puede no volver a abrir.
>
> **«DOWN | Copia de OikSys…»: no consta una copia buena de anoche.** Funciona, y esta noche lo intenta otra vez. Si mañana por la mañana no ha llegado el correo con UP, reenvíalo a quien lo instaló.
>
> **No pulses «Unsubscribe»**, al final de cada correo: dejarías de recibirlos. Guarda aquí la web donde alquilas el servidor y el teléfono de quien lo instaló: ______________

## Turn it on

**The owner, or whoever installs with them at their side,** at healthchecks.io or in your own copy:

1. Create the account **with the mail that the owner reads on the phone**. Whoever has that account can silence the notices.
2. In the project, **Integrations** has to show that mail, confirmed. Every address there gets the notices.
3. In the settings of the account, turn off the **monthly reports**, or a normal month brings a mail. Put the time zone.
4. In the settings of the project, **API Access**, create an API key that can write.

**Whoever installs,** on the server, from the checkout, in a terminal. It asks for that key, uses it once and does not keep it:

```sh
sudo deploy/server/oiksys watch set https://healthchecks.io
sudo deploy/server/oiksys watch test
```

The first one makes three checks there, with their texts and times, and calls them. The second one sends a mail with DOWN and, half a minute later, another with UP. **It is not finished until the owner says that both arrived,** and not in the spam. Then delete the API key there.

Repeat `watch set` whenever you like, with a new key: it puts the same three right. Do it too after an update that changes the steps of the mail: Healthchecks keeps the ones of the last `watch set`. `sudo deploy/server/oiksys status` says when the last call arrived.

## When each mail arrives

| What happens | The mail arrives | Why not before |
|---|---|---|
| The server is off, without network, or its calls stop | **8 to 10 minutes** after | A restart takes a few minutes, and a call can get lost |
| The server is on and the database, the sign-in, the portal or its certificate fails, or the disk is full | **5 to 8 minutes** after | What restarts by itself is back before |
| The installer has it closed: a copy, an update, a backup | After **30 minutes** closed | It closes on purpose. The nightly copy needs up to three minutes, and an update that fails and goes back, some more |
| It comes and goes, or the server restarts again and again | When it has not worked for **20 minutes of the last hour** | A restart, an update and a copy within the same hour take less |
| A restore on the same server | **10 minutes** after `restore` begins, if it is not over by then. The mail says not to restart the server | The program that calls is part of what is being restored |
| Little disk is left, for five minutes | **5 to 8 minutes** after | An update takes room and gives it back |
| The last good copy is more than 26 hours old, the same limit as in `status`, or has a date to come | Within two minutes | The one of tonight has two hours to arrive |

It works again: within two minutes, as soon as people can sign in. If it had been off, that is after the portal has opened, not when the server starts. If it was coming and going, or it is the second time within an hour, when it has gone well for **15 minutes**: otherwise there would be two mails each time.

**Little disk** is less than 3 GB plus four times the last nightly copy: an update and that copy still fit. It counts on the fullest of the disks that the company uses. While the nightly copy is being made, only the 3 GB count: the copy has already taken its room, and gives it back. A disk that was already short stays so. **A full disk** is less than 16 MB where the data is. Every container goes on saying that it is well, and whoever has a session may get in for a while, but nobody can sign in. So it is told as a fall, in a second mail. A restart leaves everybody out.

They are three notices because Healthchecks writes only when one changes. In a single one, a copy that is late since the night would hide that the server fell at noon.

## What leaves the server

Every two minutes, to three addresses:

- one of the fixed texts of [`watch.es.json`](../deploy/server/watch.es.json), such as «la base de datos no contesta»;
- when one of these two is wrong, a figure: how many GB are left and are needed, or how old the copy is;
- the word `OikSys` as the name of the program, and the public address of the server, which any connection shows.

Nothing else: no name, address of the portal, text or count of anything. The mail shows that public address and the name of the project in Healthchecks, so do not write there the name of a client.

**The three addresses are a secret.** Whoever has one can say that all is well. They are in `/var/lib/oiksys-watch/settings.json`, which only root reads, and no command prints them. If somebody has seen them, delete the three checks in Healthchecks and repeat `watch set`.

## What stays in English

Healthchecks writes the mail, and it has no other language. In Spanish: the name in the subject, which says what DOWN and UP mean, what to do, and what the server said last. In English: DOWN and UP, the first line, the titles, the table with the times and the link to unsubscribe.

## Another server

**A restored company calls nobody.** These settings are outside the installation, so no copy carries them, and `restore` says so when it ends. A rehearsal never says that all is well in the place of the real one. Each server that turns it on gets three checks of its own.

**Another company installed on the same server calls nobody either,** until somebody runs `watch set` there, and then it gets three checks of its own. The calls of the first one have stopped, so its owner gets the mail in ten minutes, unless somebody ran `watch off` and paused its check before. The first one, restored on this server, calls again by itself. If the second one turned it on in the meantime, or if the first one had not started since it was updated to a release of 29 December 2026 or later, `status` says that it is off: repeat `watch set`.

When a company moves for good, run `watch set` on the new server and delete the three of the old one in Healthchecks. A clone of the whole disk does carry the settings: run `watch off` in it before anything else.

`sudo deploy/server/oiksys watch off` stops the calls. Then pause the check «OikSys» in Healthchecks before ten minutes, or it writes that OikSys has fallen. Pausing it while the server still calls does nothing. To turn it on again, repeat `watch set`. `oiksys stop` is told like any other fall.

**For a restore on the same server,** begin it as soon as the data is moved away: the calls have stopped, and until `restore` begins the mail would ask to restart the server. If the owner already has a mail from before, tell them not to restart it.

## What it does not see

- **The way in from outside.** It looks from the server itself. If the name of the company expires or a firewall closes, the portal works there and nobody can enter.
- **Short stops.** Less than 20 minutes in an hour, and none of five on end, sends no mail.
- **Each application,** the mail of the invitations and the door for agents.
- **Healthchecks itself.** If it stops, nobody writes. `status` says when a call did not arrive.

## With your own copy of Healthchecks

It goes on **another machine, with another supplier or at least another account,** or both fall together. It needs a name with HTTPS, a mail relay, and that somebody updates it. `watch set` takes its address instead of healthchecks.io and refuses one without HTTPS, except in a lab.

It was tried with version 5.0.3, from its image. The mails and the calls of 5.1 are the same in its code. Nobody has tried healthchecks.io yet.

## For whoever builds on it

[`watch.py`](../deploy/server/watch.py) does everything, with two units of systemd: `oiksys-watch.timer` and `oiksys-watch.service`. They run the program of the installed release. `start`, `update` and `rollback` put them again and make a call: if it does not arrive, the command says so. After a rollback to a release without it the calls stop, the command says it too, and the owner gets the mail in ten minutes.

| In `/var/lib/oiksys-watch/` | What it has |
|---|---|
| `settings.json` | The three addresses, the machine that gets them, the identifiers of the owners, which say of which company it is, and whether it is on |
| `last.json` | For `works`, `disk` and `copy`: whether the last call that arrived said that it was well (`well`), and when (`at`). `failed`, why the last one did not arrive. Of the company also: the last look (`looked`), what was missed in the last hour (`lost`: when, seconds, and whether the installer had it closed), the last time that something was wrong (`bad`), the last time that the owner heard that it is back (`back`), and whether it comes and goes (`unsteady`). There is a second one in `/run/oiksys-watch/`, which is the one that counts until a restart, because the disk can be full |

When something has just stopped, the calls go on, and say that it does not answer since a moment ago. If the server had been silent for so long that the owner already has the mail, it says nothing until people can sign in: otherwise they would hear that it is back before it is.

`python3 deploy/server/test/watch.py` tries the rules in a few seconds with a stand-in for Healthchecks.
