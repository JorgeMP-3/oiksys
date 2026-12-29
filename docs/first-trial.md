# The first trial

A proposal of 28 December 2026 for [the trial with three people](plan.md#next): two weeks, after step 1, without client data. Nothing is turned on or contracted. **[Ran]** was tried on a disposable lab of `a86e9bd7`. The rest was read, in the code or the page linked, unless it says «supposed».

**It cannot start yet.** No copy leaves the server, nobody is told when it falls, and real mail was never tried. That is three assignments of about four hours, and a fourth to count.

## Before the first person enters

`oiksys` is `deploy/server/oiksys`.

| It has to be true | Today | |
|---|---|---|
| **It installs** | Yes, with invented names and a lab certificate [ran]. Never with a public one | Part |
| **It updates** | `oiksys:530` refuses a security correction of the accounts service, the database or the proxy. The branch `security-updates` (`1f180f41`) lets it in | Join it |
| **It restores** | From an encrypted copy, on the same machine with its data moved away: 98 seconds, and both addresses answered [ran]. On another machine, with people signing in: [rehearsal](installation-rehearsal.md#recovery) of 25 December. With the door, everybody then connects their agent again | Yes |
| **People sign in** | Password and phone code, for everyone, again every 8 hours (`iam/configure.py:123-125`). Two invitations in one browser can mix until [116](https://github.com/JorgeMP-3/oiksys/pull/116) is in. A lost phone needs somebody with root on the server (`oiksys:759`) | Part |
| **Mail arrives** | Only invitations and recoveries, through a relay to be contracted (`iam/invitations.py:73`). Tried only with test inboxes | No |
| **Somebody is told when it falls** | Built on 28 December ([the guide](https://github.com/JorgeMP-3/oiksys/blob/integration/docs/fall-notice.md)), and off until the owner gives an outside address. Before it: nobody. With the database stopped, Docker marked the portal unhealthy and did nothing else, and the address that the installer checks, `/auth/metodos`, still said 200 [ran]. `status` gives the free disk only if there are applications (`applications.py:86`) [ran] | No |
| **A person knows what to do when it fails** | «Contar un problema» is in Ayuda in every company since 29 December ([161](https://github.com/JorgeMP-3/oiksys/pull/161)). If they cannot get in, a message to the owner | Yes |
| **Only the owner changes administrators** | Yes, since 29 December ([158](https://github.com/JorgeMP-3/oiksys/pull/158)). Before it: Any administrator can name another (`roles.mjs:99`, [ran] with a simulated database) or invite one (`invitations.mjs:108`), and give their own role every client (`permissions.mjs:181`) | Yes |
| **A text can be deleted,** with its versions | Not built: it is in part 2 of [one answer](https://github.com/JorgeMP-3/oiksys/blob/JorgeMP-3/one-answer-plan/docs/one-answer.md). Until then, a password pasted by mistake stays | No |
| **No application is installed, and no real client,** unless a client can be taken away in one place | Nothing stops somebody from installing one. Part 1 of one answer closes it | By rule |
| **There is something worth asking** | An invented client gives nobody a reason to come back. Register the company itself as one more client, «La oficina»: who orders supplies, how holidays are asked for | Owner |

## Backups outside the server

**The installer today:** `oiksys backup FILE` closes the portal, checks the data, writes one file, reads it back and opens again. On a busy machine it was closed for 2 minutes 20 seconds, and the file was 33 MB [ran]. The file is **not encrypted** and carries every key of the company. Nothing runs it at night, sends it, deletes old ones or says that it failed.

| Where | Price on 28 December | For and against |
|---|---|---|
| **[Hetzner Storage Box](https://www.hetzner.com/storage/storage-box/bx11/)**, 1 TB, Germany or Finland | €3.20 a month plus VAT | European, by SSH. The server's login could delete the copies, but not the automatic snapshots (supposed). No use if the server is in the same account |
| [Backblaze B2](https://www.backblaze.com/pricing.md), Amsterdam | $6.95 per TB a month. First 10 GB free, so $0 | [A lock](https://www.backblaze.com/docs/cloud-storage-object-lock) that the server cannot lift. American |
| A computer of the owner that fetches it | €0 | The server holds no key to it. Turned off, there is no copy |

**Recommended: the Storage Box**, or B2 if the server ends up at Hetzner. Fourteen nightly copies of that size are under 0.5 GB.

- **Encryption:** [age](https://github.com/FiloSottile/age), a free program. The server has only the public key, so whoever gets into it cannot open earlier copies. It took under a second, and a copy cut short was refused when opened [ran].
- **The key that opens them:** only the owner, in their password manager and on paper in another building. **If both are lost, so are the copies.** Never on the server, in a chat or with an agent.
- **Proof,** before the first person and again in the second week: somebody who did not build it takes last night's copy to an empty machine, with only the guide, and the owner opens it. It passes if a person signs in and reads an answer of the day before. What was written after the last copy, up to a day, is lost.

## The trial

Three people with the role **Equipo**, and the owner, who answers within the working day. Ask first which agent each one uses: the door is being tried only with Claude Code and Codex, on a computer. The five jobs are in this sheet:

> **OikSys: dos semanas de prueba**
>
> Un sitio para apuntar lo que sabemos y encontrarlo sin preguntar.
>
> 1. **Entra** desde el correo de invitación, con el móvil a mano, y pon OikSys en la pantalla de inicio.
> 2. **Escribe tres respuestas** a lo que siempre te preguntan a ti: en «Clientes», abre «La oficina». Guarda cada una y pulsa «Confirmar», para que los demás sepan que es así.
> 3. **Encuentra una** que haya escrito otra persona, sin preguntarle.
> 4. **Conecta tu agente**, si usas uno, y hazle la misma pregunta. ¿Dice lo mismo?
> 5. **Corrige una** que esté mal o se haya quedado vieja.
>
> **No pongas** datos de clientes, contraseñas ni nada personal. «La oficina» está en «Clientes», pero no es un cliente: es el sitio de lo nuestro. Lo que lee tu agente llega también a la empresa que lo hace.
>
> **Si algo falla,** abre «Menú» y toca «Contar un problema»: qué hacías y qué ha salido. Si no puedes entrar o cambias de móvil, escribe a quien te invitó. No tienes que arreglar nada.
>
> **Qué contamos:** cuántas respuestas se escriben, cuántas veces las lee un agente, cuántas preguntas se hacen y se contestan, y cuántos volvéis la segunda semana. Solo totales, sin nombres. Por seguridad queda registrado lo que lee tu agente, y lo que escribes y preguntas tú, pero no lo miramos para esto. Lo que lees tú en la página no se registra, y lo que hablas con tu agente no lo vemos. Los dos viernes te haremos tres preguntas.

**What is counted,** once a week, only as totals: answers written, times an agent read them, questions asked and answered, how many people came in, and how many on two different days. No names, texts or searches. The days come from the sign-ins that the accounts service keeps. What a person reads on a page is not recorded, and counting it would need a table that follows each one, so it is left out. On Fridays: what did you find, what did you have to ask a colleague, what stopped you.

**What it means.** Nobody reminds them in the second week. With fewer than nine answers written in the first, find out why before counting.

| In the second week | Then |
|---|---|
| All three come back, and each found something without asking | **Go on** to one request |
| Two come back, or they come back and do not find | **Change** what stopped them, and one more week |
| One or none | **Stop,** and ask why |
| Somebody sees what they should not, or something written is lost | **Close it that day** |

## Who does what

| For a builder, about four hours each | Ends when |
|---|---|
| **1. The nightly copy** leaves encrypted, and fourteen are kept | One is fetched, opened and restored. A night without network leaves the portal open |
| **2. A notice when it falls.** Every five minutes the server checks the portal, the database, the disk and the age of the last copy, and calls an outside address. When the call is missing, that service writes to the owner: [Healthchecks](https://healthchecks.io/pricing/), free for 20 checks, or our own copy of it on another machine | Turning off the server, stopping the database and filling the disk each reach an inbox |
| **3. The rehearsal on the real server,** by somebody else: public certificate, real mail, an iPhone, update and restore | The first table has no «No» |
| **4. The weekly count,** after step 1 | It gives those totals and no name |

First come step 1, the door, 116 and the security updates. Owner-only administrators is a fifth, before anybody else administers.

**Only the owner:** the yes to turn it on; the server and its three names; the accounts for mail, storage and notices, which are spending; the key; the three people, the dates and who answers them; and whether they may write about the company itself.
