# The first trial

A proposal of 28 December 2026 for [the trial with three people](plan.md#next): two weeks, after step 1, without client data. Nothing here is turned on or contracted. **[Ran]** was tried on a disposable lab of `a86e9bd7`, **[read]** is in the code or a page, **[supposed]** is neither.

**It cannot start yet.** The installer installs, copies and restores, but no copy leaves the server, nobody is told when it falls, and real mail was never tried. That is three assignments of about four hours, and one more to count.

## Before the first person enters

`oiksys` is `deploy/server/oiksys`.

| It has to be true | Today | |
|---|---|---|
| **It installs** on the chosen server | With invented names and a lab certificate, yes [ran]. Never with a public certificate ([rehearsal](installation-rehearsal.md)) | Part |
| **It updates** during the two weeks | `oiksys:530` refuses any release that changes the version of the accounts service, the database or the proxy, so a security correction could not enter [read]. The branch `security-updates` (`1f180f41`) allows corrections of the same series | Join it |
| **It restores** on an empty machine | LAB_RESTORE. With the door, every agent has to be connected again afterwards | Yes |
| **People sign in** | Password and a phone code, for everyone, again every 8 hours (`iam/configure.py:123`). Two invitations in one browser can mix until [116](https://github.com/JorgeMP-3/oiksys/pull/116) is in. A lost phone needs somebody with root on the server (`oiksys:759`) | Part |
| **Mail arrives** | Only invitations and recoveries are sent, through a relay that has to be contracted (`iam/invitations.py:73`). Tried only against test inboxes | No |
| **Somebody is told when it falls** | Nobody. Docker restarts a program that dies, not one that hangs (`compose.yaml:4`). LAB_DOWN `status` gives the free disk only if an application is installed (`applications.py:86`) | No |
| **A person knows what to do when something fails** | «Contar un problema» is off (`oiksys:217`), and Ayuda sends them to the administrator by name. LAB_BLANK For three people, a message to the owner is enough | Sheet below |
| **Only the owner changes administrators** | No. Any administrator can name another (`roles.mjs:99`, [ran] with a simulated database), invite one (`invitations.mjs:108`), or give their own role every client (`permissions.mjs:181`). **In the trial only the owner administers, so nothing has to be built before it** | By rule |
| **There is something worth asking** | Without client data, an invented client gives nobody a reason to come back. Register the company itself as one more client, «La oficina»: who orders supplies, how holidays are asked for. No passwords, no clients, nothing about a person | Owner |

## Backups outside the server

**What the installer does [ran].** `oiksys backup FILE` LAB_BACKUP. The file is **not encrypted** and carries every key of the company. Nothing runs it at night, sends it, deletes old ones or says that it failed.

| Where | Price, seen 28 December | For and against |
|---|---|---|
| **[Hetzner Storage Box](https://www.hetzner.com/storage/storage-box/bx11/)**, 1 TB, Germany or Finland | €3.20 a month, plus VAT | European, SSH and nothing else to install, 10 automatic snapshots. No use if the server is in the same account |
| [Backblaze B2](https://www.backblaze.com/pricing.md), Amsterdam | $6.95 per TB a month, first 10 GB free: $0 here | [A lock](https://www.backblaze.com/docs/cloud-storage-object-lock) that not even the server can lift. American, and needs one more program |
| A computer of the owner that fetches the copy | €0 | The server holds no key to it. If it is off there is no copy |

**Recommended: the Storage Box**, or B2 if the server ends up at Hetzner. Fourteen nightly copies are under 1 GB.

- **Encryption:** [age](https://github.com/FiloSottile/age), free. The server has only the public key, so whoever gets into it cannot open an earlier copy. LAB_AGE
- **The key that opens them:** only the owner, in their password manager and on paper in another building. **If both are lost, so are the copies.** Never on the server, in a chat or with an agent.
- **Proof:** before the first person and again in the second week, somebody who did not build it takes last night's copy to an empty machine with only the guide. The owner opens it. It passes if a person signs in and reads an answer written the day before. Write down how long it took.
- What is written after the last copy is lost: up to one day.

## The trial

Three people with the role **Equipo**. The owner answers within the working day. Before the start each one is asked which agent they use: only Claude Code and Codex, on a computer, are being tried with the door. The five jobs are the sheet, which is sent to them as it is:

> **OikSys: dos semanas de prueba**
>
> Es un sitio para apuntar lo que sabemos y encontrarlo sin preguntar. Son cinco cosas, a tu ritmo.
>
> 1. **Entra.** Abre el correo de invitación en el móvil, crea tu contraseña y pon OikSys en la pantalla de inicio.
> 2. **Escribe tres respuestas** que siempre te preguntan a ti. En «La oficina», con tus palabras.
> 3. **Encuentra una** que haya escrito otra persona, sin preguntarle.
> 4. **Conecta tu agente**, si usas uno, y hazle la misma pregunta. ¿Dice lo mismo?
> 5. **Corrige una** que esté mal o se haya quedado vieja.
>
> Después, cuando dudes de algo, mira primero ahí.
>
> **No pongas** datos de clientes, contraseñas ni nada personal. Lo que lea tu agente llega también a la empresa que lo hace.
>
> **Si algo falla** o cambias de móvil, escribe a quien te invitó: qué hacías y qué ha salido. Si no abre, sigue como siempre. No tienes que arreglar nada.
>
> **Qué contamos:** cuántas respuestas se escriben y se leen, y cuántos volvéis la segunda semana. No miramos quién lee qué ni lo que le dices a tu agente. Los dos viernes te haremos tres preguntas.

**What is counted.** From the record of step 1, once a week and only as totals: answers written, answers read by a person and by an agent, and how many of the three read something on two different days. No names, texts, searches or times. `last_seen` keeps only the last visit (`identity-map.mjs:47`), so it cannot say who came back. On both Fridays, three questions: what did you find without asking, what did you have to ask, what stopped you.

**What the result means.** Nobody reminds them in the second week. If fewer than nine answers were written in the first, the count says nothing: find out why first.

| In the second week | Then |
|---|---|
| All three come back, and each found something without asking a colleague | **Go on** with one request |
| Two come back, or they come back and do not find | **Change** what stopped them, and one more week |
| One or none | **Stop.** Ask why before building more |
| Somebody sees what they should not, or something written is lost | **Close it that day** |

The agents are judged apart: if nobody connects one, the rest still counts.

## Who does what

| For a builder, about four hours each | Ends when |
|---|---|
| **1. The nightly copy** leaves encrypted, and fourteen are kept | One is fetched, opened and restored, and a night without network leaves the portal open |
| **2. A notice when it falls.** Every five minutes the server checks the portal, the database, the disk and the age of the last copy, and calls an outside address. If the call does not come, that service writes to the owner. [Healthchecks](https://healthchecks.io/pricing/) is free for 20 checks and can also be self-hosted | Turning the server off, stopping the database and filling the disk each reach an inbox |
| **3. The rehearsal on the real server,** by somebody else: public certificate, real mail, an iPhone, update and restore | The first table has no «No» |
| **4. The weekly count,** after step 1 | It gives the totals above and no name |

They need step 1, the door, 116 and the security updates joined. Owner-only administrators is a fifth, before anybody else administers.

**Only the owner:** the yes to turn it on; the server and its three names; the mail relay, the storage and the notices, which are accounts and spending; keeping the key; the three people, the dates and who answers them; and whether they may write about the company itself.
