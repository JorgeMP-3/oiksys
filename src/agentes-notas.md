# What the agents bring: for whoever builds it

Drawn on 30 December 2026. Every page is `direcciones/<name>.html`; its source is `src/agentes_<name>.{py,css,js}`. Classes of `pc.css` are used as they are.

## The six seconds of «Deshacer», in all of them

A yes waits six seconds in the browser, and until they are over nothing has left. So the page says «Se crean dentro de un momento», «Se guarda dentro de un momento» or «Se le envía a Luis dentro de un momento», and only afterwards «Puedes cerrar OikSys», «Guardado» or «Se lo has enviado». Whoever closes before that finds it waiting as it was.

## `cambios.html` · `oiksys.proposals.v1`

`#leer` · `#espera` · `#haciendo` · `#esperando` · `#a-medias` · `#hecho`

| On the page | Where it comes from |
|---|---|
| Title: «Cartel del taller, para dos clientes más» | `subject`, and how many `parts` |
| A sheet for each client, side by side from 380 px wide, in rows if there are more | `parts[]` |
| The date once, in the head of the sheet | `items[].due`, when it is the same in all the part. If not, one in each row |
| The step in heavy ink and « · Cartel del taller» in a softer one | `items[].title`, whole: what is after the last « · » when it is the `subject` |
| «39 €» and «45 €» underlined | The words that are not the same in the `text` of the other parts, compared one by one |
| «Sin nadie. Marta no está en ese proyecto», in its row | `without[]` of `kind: person`, by its `item`. With other people left in the task, their faces stay |
| «No se copia» | The rest of `without[]` |
| The buttons after the last line | One yes for each list, and everything above it |
| Solid or faint row, «En Plane», «Falta», «No se sabe», «No está» | `outcome[]`; `differs`: «En Plane, pero no la lleva Nora» |
| «Plane no responde. Se vuelve a intentar solo, hasta mañana a las 10:20» | `reason: unavailable`, and the yes plus 24 hours |
| «Copiar el encargo para tu agente» | Only the browser: the titles with `none` and `unknown`, in one sentence |

**For later, and marked so on the page:** `#mas-adelante` (one left out before the yes) and `#deshacer` (what is done, undone). The contract has one yes for the whole list, and `undo` is always false.

**Missing:** `items[].who` has names of Plane, and a face needs the person of OikSys. Until then, initials in the same circle. The contract does not give the moment of the yes: «hasta mañana a las 10:20» needs it.

## `diez-datos.html` · `oiksys.proposed-texts.v1`

`#primero` · `#reciente` · `#cuarto` · `#corregir` · `#final`. The rows with `over` go first, and the one that is open is drawn dashed in «Lo que sabemos», where it would live.

| On the page | Where it comes from |
|---|---|
| The sentence, its title, who said it and when | `waiting[]`: `text`, `title`, `said.by`, `said.on` |
| «Ahora pone», crossed out, and «Sí, cambiarlo» | `waiting[].over` |
| «Lo confirmó Nora, el 20 de noviembre», under it | `over.id` is one of the texts of «Lo que sabemos», with who confirmed it and when |
| «Lo de ahora es más reciente…» (`#reciente`), and then «Dejar lo de ahora» is the button that stands out | The day that text was confirmed, later than `said.on` |
| «Lo has confirmado ahora mismo», and under it «Lo dijo Rosa…» | Who said yes signs what is kept, like the other facts. `said` goes with it, not in its place |
| «Lo leerán las cuatro personas…» | `readers` |
| «Aún no sabemos: Cómo paga», and the title of the end | `missing[]`, of the server. With several, the first leads and the others stay in the column |
| What was thrown away can be brought back | Only while the page is open, from the words that the browser still has: the server erases them with the decision, so it is written as a text of that person |

How it does not become ten blind presses: one key says yes to one sentence only; no key is heard in the first 0.9 s of a new sentence, nor while it is held down; and what was kept stays in sight at the side, whole. S, C and T decide, ↑ and ↓ move, Ctrl+Z undoes for six seconds.

`diez-datos-nuevo.html` is the same page, from the same generator, for a client created today (`cliente-nuevo.html#propuesta` leads to it): Marta looks, there is no `over`, and with nobody else in `readers` the line under the buttons is «Por ahora, este cliente solo lo ves tú. Cuando alguien lo lleve contigo, también lo leerá.»

## `conversacion.html` and `conversacion-cliente.html` · `oiksys.requests.v1`

In Inicio: `#te-toca` · `#guardar` · `#visto`. On the page of the client: `#te-toca` · `#le-toca` · `#guardar` · `#guardada`

| On the page | Where it comes from |
|---|---|
| «Te toca a ti» or «Le toca a Luis» | `turn`, with who one is |
| «Lo escribió su agente» | `messages[].program` |
| The answer already written, that only its person sees | `prepared_message`. With `behind`, it says that somebody has written since |
| «Visto» | `may.seen`: only for who asked, with the turn |
| «Guardarla y terminar», and who will read it | The draft, `may.approve` and `review.readers` |

In Inicio it is the lead, with the question as its title. On the page of the client it goes first in «Lo que sabemos», because what is agreed ends there.

## `agentes.html` · `oiksys.agent-reads.v1`, app reads, task proposals and proposals

`#todos` and `#bea` in Administración · `#mio` in Mi perfil · `#apagadas` and `#cerradas`, the tools of the team

| On the page | Where it comes from |
|---|---|
| A logo for each client, day and agent, with the last time | The lines of the record: one for each day, agent and client |
| «Se sabe que preguntó por las tareas de este cliente, no cuáles vio» | `oiksys_app_reads` has the clients asked for, also without tasks |
| Who said yes, or that nobody did, apart from whether it was done | The transitions of `oiksys_task_proposal_log` and `oiksys_proposal_log` |
| One square for each thing: solid, hollow or «?» | `outcome[]` |
| No title of a task | It is erased with the decision, so the row says what was asked for and of which client |

The bar is the one of `administracion.py`, with its rules taken from `administracion.css` when the page is built: build it again if they change.

`#bea` is the page of one agent: `GET /api/admin/agents` (`areas`, `created_at`, `last_used_at`, and the name of the program), and «Desconectarlo» is `DELETE /api/admin/agents/<id>`, which exists and keeps what it did. A switch that turns it on again without connecting does not exist: it is marked for later.

**Missing for `#apagadas` and `#cerradas`:** the server knows it by the name of a folder and no page is told. It would take one field in what Administración reads: on, off with the pages open, or off with the pages closed; and the name of the application of GitHub that is left.

## The walk

`agentes_recorrido.mjs` presses the buttons of all these pages, with the six seconds, in the browser of `fotos/shot.mjs`.

## Added on the night of 31 December: a row opens

`agentes.html#leido` (as Marta) · `#mio-correo` (Bea, her own mail)

- **Pressing a row of «Lo que han pedido cambiar» opens what that person had in front when they said yes or no:** the same card, word by word, without its buttons. «Esto leyó Bea antes de decir que sí». If nobody answered: «Esto proponía, y nadie lo contestó».
- With several things, each one with what it came to: done, not done, not known. It is the same mark as in the row, beside its name.
- **What is only of a person stays closed.** Its row has no arrow, does not open, and says why: «Desde su buzón. Lo que decía solo lo ve Bea». The text does not come from the server either: it is not hidden in the page.
- For that person it does open, in Mi perfil: to whom, the subject and the words.
- One open at a time. The arrow is a button of its own, for the keyboard.
- **Where from:** the card is the one of the proposal, that is already kept with its answer. If the text of an old one is no longer kept, its row does not open and says «Ya no se guarda lo que decía».
