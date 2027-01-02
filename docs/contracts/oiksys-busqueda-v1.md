# The search: `oiksys-busqueda.v1`

`GET /api/bff/v1/buscar?q=…` finds clients, who to call at each one, tools, people of the company and the texts of «Lo que
sabemos», among those the person may read now. [Their agent](oiksys-agent-search-v1.md) finds the same. It is on by default. `OIKSYS_BFF_BUSCADOR=0` and a restart turn it off.

| Parameter | Rule |
|---|---|
| `q` | Required. 2 to 100 characters after trimming. Each of [its words that count](#the-words) must occur as a substring, in any order, ignoring case and accents |
| `pregunta` | Optional, 2 to 100 characters. What was written whole, when `q` is only [the word of it that says most](#what-the-person-sees). It finds nothing by itself: of many clients, contacts or answers, the ones that are given are the ones with more of its words |
| `fuentes` | Optional. Any of `clientes`, `contactos`, `herramientas`, `respuestas`, `personas`, separated by commas without repeats. All by default |

```json
{"schema_version": "oiksys-busqueda.v1", "permisos": "yV3…",
 "fuentes": [{"fuente": "clientes", "estado": "ok", "resultados": [
   {"tipo": "cliente", "id": "cl_…", "titulo": "Obrador Lumbre", "contexto": "Panadería con tres tiendas",
    "cliente": {"id": "cl_…", "nombre": "Obrador Lumbre", "logo": {…}, "colour": {…}}, "url": "/next/clientes/?cliente=cl_…"}]},
  {"fuente": "contactos", "estado": "ok", "resultados": [
   {"tipo": "contacto", "id": "<uuid>", "titulo": "Inés Lumbre", "contexto": "Dueña", "telefono": "600 000 000",
    "cliente": {…}, "url": "/next/clientes/?cliente=cl_…&contacto=<uuid>"}]}]}
```

- **`estado`:** `ok`; `parcial` if there were more than the 10 that are given; `error` if the source failed or took more
  than one second. An `error` has no results and does not touch the other sources. Finding nothing is `ok` with an empty
  list: it never says that something exists and cannot be seen.
- **`tipo`** is `cliente`, `contacto`, `herramienta`, `respuesta` or `persona`, and `url` is where it opens. `estado: "sin_permiso"` remains reserved.
- **`permisos`** is a mark of what this person may do at that moment, and of which active clients. With the same permissions
  it is the same text; whatever else it says is not to be read. It changes only with what is theirs: nothing in it tells that
  somebody else, or a client they do not see, has changed. It is absent if it could not be read within the second.
- **`contexto`** is the line under the name, when there is one: the line of a client, the role of a contact or of a person, the
  sentence of an answer. **`cliente`** says of which client it is, with the `logo` and the `colour` of
  [its card](oiksys-client-card-v1.md) if it has them. It only goes beside a client that the person sees.
- Of the clients and contacts, those that have the words as they were written go before those that only have them [in another number](#the-words), and those that are called so
  before those that only say it. So they are the ones left of many.
- The page asks without `fuentes`, so it also works against an older server that knows only `clientes` and `herramientas`.
  Another group that is absent then means an older server. An explicit error is always reported.

| Source | What it looks in | Where it leads |
|---|---|---|
| `clientes` | Those of [`bff.my-clients@1`](oiksys-bff-my-clients-v1.md), also the ones that somebody sees only by their project of Plane | `/next/clientes/?cliente=<id>`; with Plane and `anuncios · leer` on that client, `/anuncios/?cliente=<id>` |
| `contactos` | [Who to call](oiksys-client-card-v1.md) at a client of [`bff.my-clients@1`](oiksys-bff-my-clients-v1.md): name, role, client, telephone, and email. What is written only with digits and the signs of a telephone is one number: spaces, hyphens, dots, the prefix of the country and the marks nobody sees do not count, and a part of it is enough. Never for a guest nor for the trial session of a tool | `/next/clientes/?cliente=<id>&contacto=<uuid>` |
| `herramientas` | The published tools that the person [may use](oiksys-permisos-herramientas-v1.md). None if tools are off | `/m/<nombre>/` |
| `respuestas` | [The texts of active clients](oiksys-context-v1.md) with both `clientes · leer` and `context · leer` on that client | `/next/clientes/?cliente=<client>&texto=<id>&version=<version>` |
| `personas` | For whoever administers, the team now, by name and role, and after them who has no access any more, with `fuera: true` and no role. For the rest, only who administers, the same ten names at most that [they already read](oiksys-bff-administrators-v1.md) wherever something is missing: `administra: true`, without `id`, role or photo. The exact words «quién administra» select this same list for any team member, including administrators who need an owner to grant them access. Never a guest, nor for one; nor for the trial session of a tool | `/equipo/?abre=<id>`; for the rest, `/next/guias/?abrir=falta` |

## The words

Whoever looks writes a whole question, «¿Hasta cuándo puedo pedir vacaciones?». `search-words.js` says which words of it are looked for, the same for the portal,
for what the page looks through by itself, for the applications and [for an agent](oiksys-agent-search-v1.md).

- **What says nothing by itself does not count:** «hasta», «cuándo», «puedo», «el», «de». The list is in `es-words.js`. When there is nothing else, all of them count.
  Nor do the signs of a sentence at the ends of a word.
- **A plural finds its singular, and the other way round.** The ending is taken off, so what is looked for is the beginning of what was written, with three letters or more: «vacacion»,
  «paquete». Whatever has the word as it was written is found too, and goes first. «Luces» finds «luz», except in an application, that is told only one of the two.
- A verb is not looked for by its root: «pedir» does not find «piden».

There is no index. The answers are read in the same snapshot as the permissions, before applying the limit.
The client page checks again when opened.

An answer appears once per text: first those with more of the words as they were written, and then in client name and ID order, creation time and text ID. All the words that count must
occur together in one version's title and body, or some of them in the name of its client: «horario autoescuela» finds «Horario» of Autoescuela Timón. Then the title or the body needs one at least
that this name does not have, of `q` or of `pregunta`: the name of a client alone finds the client, and not everything that is known of it. The latest version wins. Only if it does not match can
the last confirmed version shown below it match (`anterior: true`). Deleted texts, other versions, questions and drafts never count.

- `id` is the text UUID. `titulo` combines the client name and the matching title, and `asunto` is the title alone. `contexto` is plain text from the
  matching sentence, shortened around a match if long, or the start of the body for a title alone.
- For a body match the URL adds `&desde=<start>&hasta=<end>` with zero-based UTF-16 offsets, end exclusive.
  The page marks that range only in the version it just read. The URL carries no search terms.

| Answer | When |
|---|---|
| 400 | `q` is missing or has another length, or a parameter is unknown, repeated or badly formed |
| 401 | No session |
| 403 | A guest |
| 404 `{"error": {"code": "not_found"}}` | The search is off |
| 405 | Not a `GET` |
| 429 `{"error": {"code": "rate_limited"}}`, `Retry-After: 1` | More than 10 at once or 5 per second in a session. Each process of the server counts its own |

The answer is private and is not stored. `GET /auth/session` carries `search: true` when the search is on and the person
is of the team, and nothing otherwise. A page shows its button only then.

## What the person sees

«Buscar», «/» and Ctrl or ⌘+K open a layer over any page, with one list: the picture of each thing (the piece, the logo of the client, the
face or an icon), its name, and a line with what it is and of whom. A telephone is read there, without opening anything.

- Before anything is written it has the clients of the person, read at that moment, and then the pages of their menu.
  [The office](oiksys-proposed-texts-v1.md#what-is-missing) comes first among the clients, with the line of its own page, «Cómo hacemos las cosas aquí».
  What is found inside it is labelled «Es de la oficina», because there the line says whose it is.
- The order is: pages, clients, contacts, what waits, answers, tools, people and help. Six of each at most, and the line under them
  says where there are more. After the contacts, a group with something called as they wrote, with [all the words that count](#the-words) in its name, or some there and the rest in the line under it, that says of which client it is,
  goes before the ones that only speak of it: with «cartel de reyes», the piece «Cartel de Reyes» goes before a message that says it inside. And what has no other word in its name, before the rest: with
  «horario autoescuela», what is known as «Horario» of that client goes before its appointment «Primera semana del horario nuevo». What only speaks of it waits
  for the applications that have not answered, 0.6 seconds at most; the rest is shown at once. What answers after that goes at the end.
- The first one is in hand, and Enter opens it. ↓ and ↑ choose another. Nothing found offers the same words to Ayuda.
- **When nothing has all the words that count, the page looks once more, with the one that says most alone** and the whole question in `pregunta`, and says it before the results: «Nada con todas esas palabras. Con
  «vacaciones»:». It is the word that names a client of the person or, without one, what comes after an article, and then the longest; and a day or a month, only if there is nothing else. It is one search more for each text, and
  none while somebody has not answered, has failed or was read by halves, because then nobody knows that there is nothing. A 429 is not asked again, and Enter pressed before does not open
  what comes. If there is nothing either, that word is what is offered to Ayuda.
  There, what has more of the words of the question goes first, whatever it is and whoever finds it, and with as many, what has more of them in its name: «cuándo sale el cartel de Reyes»
  has «Cartel de Reyes» at the top. It looks at what is read of each one, its name and its line. For that it waits 0.6 seconds at most for the applications; what answers later goes after, in the same order. An agent does not have this second look: it tries again by itself.
- A piece of an application, one with its picture, opens in large over the same page, and is answered there if it waits for this person.
  The document says where that comes from (`data-ok-piece`). Without it, or in another tab, its link opens it in its application.
- **When every source has answered in full and nothing was found**, the work page says where it looked and offers to
  [ask the team](oiksys-requests-v1.md#in-the-pages) above the link to Ayuda. These are choices for a question and do not count
  as results. The list comes from a fresh read of [my clients](oiksys-bff-my-clients-v1.md), with the office first only if it is
  there. The application names refer only to sources of that page. A partial client directory gives no count. Only the names
  already available in [administrators](oiksys-bff-administrators-v1.md) are suggested for missing access.
- Closing it empties it. Opening it again asks again.

## The work of the applications

An application that declares it is asked [what it finds](oiksys-work-v1.md#what-an-application-finds): it answers also with what waits for
nobody, and checks the person and the client in that same request. `search-waiting.js` asks all of them at the same time as the portal, 200 ms after the last key.
What it says is not kept: another text, or the same one later, asks again.

## What waits for the person

Of the rest, and of the portal itself, the search finds what [Inicio](oiksys-work-v1.md) has for this person: what waits for them and
the notices. `search-waiting.js` reads it in the browser from the same sources, so each one is found only by whom
its application gives it to, and it does not find what does not wait for them: a task of another day of somebody else.

- A row is found by all [the words that count](#the-words), in any order, in what is read of it: its name, its client, its state and its day. Those that
  have every word as it was written go first, and of them the ones that have them in the name. Six per application, and it says when there were more. Those of an application open in
  it; those of the portal, in Inicio.
- For a letter left in Inicio or a reply to one, the line includes the signature check of the original letter. The search reads no mailbox.
- **A key does not ask for these rows.** The sources are read with the first search of a page, and again when somebody searches
  after 30 seconds. Until they answer again, what they had said counts, for five minutes at most since it was asked for. After that
  nothing of it is found, and the line says where it is still looking.
- **Each source by itself.** What has answered is shown, the line names those still being looked in («Buscando todavía en
  Tareas») and what comes late goes at the end, so nothing moves under a finger. If one fails, the line says where it could
  not look and that there is nothing in the rest, never «Nada con ese nombre». If an application says that something of some client
  will not come (`incomplete`, as `true` or as a list), the line says that something of it may be missing.
- **What was read with other permissions is dropped before it is looked through.** `permisos` of the answer to that same text is
  what says so. Without `permisos` nothing that waits is shown, and it says that it could not look there.

## The help

The answers of Ayuda for this person are found by their name, their line and the other words they have («invitar», «permisos»,
«contraseña»), three at most, and open there. `search-help.js` reads the page of Ayuda once, when somebody searches, and follows
the same rules as it. When a company has guides, they are found the same way.

## The pages

The pages of this person are found in the browser, by the start of a word of their name (`search-model.js`), with [the words that count](#the-words). A page is also
found by the name it had before («Guías» for Ayuda), and the views of Ayuda by theirs, where there is something in them. A guide is offered only
when Ayuda opens it. The result always shows the name of
today, and a page that the person does not have is not found by any name. Another program of the menu opens in its own tab.
