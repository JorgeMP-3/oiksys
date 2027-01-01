# The way out of an application, and the keys it uses: `oiksys.way-out.v1`

> **State: the first delivery is built and [reviewed](https://github.com/JorgeMP-3/oiksys/pull/144). The second is built and its code is not reviewed yet.** The contract was written on 28 December 2026, before the
> code, because it keeps the keys of people, and corrected that night after [its first review](https://github.com/JorgeMP-3/oiksys/pull/139#issuecomment-8160081056). Its first use is
> [the tasks of Plane](oiksys-plane-tasks-v1.md). The code is in [`deploy/server/way-out`](../../deploy/server/way-out).

An application of the standalone server that needs a program from outside, such as a task manager, declares it. Whoever installs
it reads what it declares and accepts it. From then on, a small program of OikSys goes there for it: **the way out**. It is
the only one that can leave, it goes to the accepted address and to no other, and it keeps the keys.

**The application never has an outside key.** The personal flow below adds the key of the person asking and gives back the answer.
For a [company read](oiksys-adverts-v1.md), the way out initiates the read itself and publishes a complete result.
The personal forwarding routes, names, account checks, generation rules and key page API below apply to `persona` only.
Handing the key to the application would be one program less, and was ruled out for four reasons:

- There is one program to review, and one way of keeping and erasing, instead of one in each application.
- An application, or a later version of it, cannot take the keys of everybody, write them down or send them away.
- The key of a person is only used while that person is asking for something.
- What a key may be used for, by whom and on which project, is decided outside the application that uses it.

**It is built in three deliveries,** with the three steps of the tasks of Plane. Where nothing is said, it is of the first one. The second begins to send changes. *Later* is what no delivery has yet.

In the tables, **how it is proved** says where: (T) a test of the repository with invented programs, `tests/way-out.test.mjs`, which calls
the way out directly, without an application; (S) on an installed server, `deploy/server/test/applications.mjs`; (B) in a real browser; (P) with Plane 1.5.1 as published.

The mail of a person goes out by [another program](oiksys-mail-v1.md), in the same place and with the same folders.

## 1. What an application declares

`servidor.salida`, a new optional field of its [manifest](oiksys-modulo-v1.md#installation-applications). One for each application:

```json
"salida": {
  "programa": "Plane",
  "rutas": [
    { "metodo": "GET", "ruta": "/api/v1/workspaces/{espacio}/projects/{proyecto}/work-items/", "accion": "leer" },
    { "metodo": "PATCH", "ruta": "/api/v1/workspaces/{espacio}/projects/{proyecto}/work-items/*/",
      "campos": { "state": "terminar", "assignees": "pasar", "target_date": "terminar" } }
  ],
  "clave": {
    "de": "persona", "cabecera": "X-Api-Key",
    "quien": { "ruta": "/api/v1/users/me/", "id": "id", "nombre": "display_name", "correo": "email",
      "rechazo": { "detail": "Given API token is not valid" } },
    "crear": "/settings/profile/api-tokens/", "pasos": ["…"]
  }
}
```

| Field | Rule |
|---|---|
| `programa` | The name that people read, 1 to 60 characters |
| `rutas` | From 1 to 20. `{espacio}` is the last part of the accepted address. **`{proyecto}` is in every route, once:** it is the project of a client, as the registry has it. `*` is any other segment, of 1 to 64 letters, digits, `_` and `-` |
| `accion`, `campos` | Each route says which action of the application it needs. A GET has `accion`. Another method has `campos`, the only fields its body may have, each with its own action |
| `clave.de` | `persona` for each person, or `empresa` for the [closed nightly reader](oiksys-adverts-v1.md) |
| `clave.cabecera` | The header the key goes in. It never goes in an address or in a body |
| `clave.quien` | A GET that says whose a key is: its address, and the fields with the identifier, the name and the e-mail. Only the way out asks it. `rechazo`, optional, is the field and the exact words with which the program itself refuses a key: [what it is for](#7-what-is-still-valid-outside-and-who-finds-out) |
| `clave.crear`, `clave.pasos` | Where a person makes and deletes a key, and up to six sentences in Spanish that explain it |

The application has to be [by client](oiksys-permisos-v1.md#a-permission), and the actions, its own.

For `empresa`, only the [adverts manifest](../../deploy/adverts/oiksys-modulo.json) is supported. It replaces
`{proyecto}` with `act_{cuenta}` and declares each GET with the exact `query`, including nested fields.
`clave` contains `de`, `cabecera`, `red` and `imagenes`. The administrator supplies the key and ties the account to a client.

## 2. What whoever installs accepts

The address is never in the manifest. `review-app` and `add-app` write the program, the address, each route with its fields and its action, and who puts the key. For company reads they also show the exact queries and picture path.
For a personal key they show all the numbered steps a person will follow. So does `update-app` when adding the first way out.

```sh
sudo deploy/server/oiksys add-app deploy/plane-tasks --digest "$REVIEWED_SHA256" --roles admin member \
  --outside https://plane.example.test/demo
```

[`update-app`](../install.md#update-an-application) requires `--outside` for the first `salida`. For a
[private destination](#private-https-destinations), include `--private-outside` on that same command.
Later updates keep the address and the choice of DNS. The program and key definition stay fixed. The instructions in `clave.pasos` can change.
The installer shows both sets of instructions for confirmation. People keep their accounts and keys.
New routes may follow the old ones in order
(the first match wins), and a write can name additional fields. Every existing field and route retains its action.
The installer shows the additions with their actions and asks for confirmation before stopping any service.
An existing action still works for whoever has it. A new action needs a separate grant.

| Rule | How it is proved |
|---|---|
| With `salida`, `--outside` is needed, and without it, refused. Nothing is installed otherwise | (T) each case ends before the portal stops |
| `https://`, a name, an optional port and, only if the routes have `{espacio}`, one last segment. No user, query or other path. A rehearsal (`LAB=1`) also takes `http://` | (T) a list of addresses that must fail |
| The address stays in `roles.json`, beside the roles of the application. **There is no way to change it:** the application is taken out and installed again, because the keys are of the other place | (T) `update-app` with another address fails |
| The application gets the accepted address in `OIKSYS_OUTSIDE`, only to write links | (S) |

## 3. What happens with each request

The way out is a container for each application that declares `salida`, with the image of the release and not with code of the application.
It has the private network of the application and one of its own with exit. The application asks
`http://way-out:8082/out<route>` and sends in `X-Oiksys-Identity` the [pass](oiksys-identity-v1.md#the-pass) of the request it is answering.

### Who asks, and for what

| Rule | How it is proved |
|---|---|
| The pass has to be valid when it first arrives, and of this application. The same one serves until 15 seconds after that first arrival, because an answer of several pages outlives it | (T) one that arrives late; a known one, 14 and 16 seconds after it first arrived; one of another application, one with a bad signature, one of [the key](#8-addresses-of-the-key) |
| No guest or pass with `canal` opens a key. The exceptions are the [agent's bounded task list](oiksys-app-reads-v1.md#the-way-out), that its search reads too, with its own lifetime, per-person budget and checks, and the five rows below | (T) each kind of `canal`, and a guest |
| While an agent prepares [a list of changes](oiksys-proposals-v1.md), only the GETs that its card has in `prepare`, with their whole query: 40 for each pass, and the same budget as its list | (T) `tests/proposals-company.test.mjs`: nothing but GETs before the yes |
| Of a part that its person approved, only what the card has in `do`, 120 for each pass. **Each change is compared with what was seen just before it leaves:** the title, the text, the day and the labels by their digest, the same people or nobody yet, the identifier that OikSys gives to that thing of that part, and a step only inside its piece. Then only the people of a step that this part created, and only the ones that were seen. The portal is asked before each one | (T) twenty-one changes that were not seen, and passes of another list, another part, an agent and one that the portal no longer knows: nothing leaves |
| Of a task that was already there, that part changes only the field that was seen, to the value that was seen: its state, its day, that is never taken away, or who has it. This part has to have read the task before, and its `updated_at`, its state and its people have to be the ones of `seal`, with the account of the pass among them. It is handed over only by whoever is the only one that has it, to the person that `people` of `/me` still has, with the account that they have connected now | (T) another state, day, field, task, person and method; no day; words, state and people that change in the middle; a receiver that is gone, or with another account; a shared task: nothing leaves |
| Of [a new task for somebody](oiksys-proposals-v1.md#giving-somebody-a-task), whose `seal` has its words and not their digest: the same title, the text with each line in a paragraph and no other mark, the same day or none, no label and no other task around it. It leaves only with the account that was there when it was prepared, and for one person, with the account that they have connected now: who `people` of `/me` still has or, if `/me` has no `people`, [whoever asks](oiksys-proposals-v1.md#for-oneself) | (T) `tests/way-out.test.mjs`: another title, text, day, person, account, label and identifier, one inside another task, two, and a receiver who is no longer connected: nothing leaves |
| In [a list](oiksys-proposals-v1.md), `/_accounts` says which account each connected person has, to prepare a part and to do it, so that the program can say who each one is. The agent does not receive it | (T) `tests/proposals-tasks.test.mjs` |
| **It asks the portal whether this person may do this action on this project,** with the credential of the application: `personas/<person>`, for the team and the [generation](#6-how-a-key-ends), and `clientes` with the `accion` of the route, or of each field, and `con=proyectos`. The project of the address has to be in that answer | (T) a PATCH with only `leer`; `assignees` with only `terminar`; a GET of a project of another client, of no client and of an archived one, also with `"*"`. The five get 403, and the invented Plane receives nothing |
| It asks once for each pass **and action** in a reading, so that a yes to `leer` does not serve for a route that asks for `terminar`, **and again before each change.** If the portal does not answer, no | (T) the permission is taken away between two requests of one pass: the change does not leave. At worst, somebody reads for 15 seconds what they could read just before |
| **Before the second delivery it sends no change,** whatever is declared or granted: a method other than GET is 403 `not_declared`. It is written in the program, and is not a setting | (T) in the first one, each declared change, by somebody with the three permissions |
| *From the second:* **the question about a change is the last thing before it leaves,** after the wait for a place, one for each action of the fields of its body. Its yes is for that change alone: neither the next one nor a reading uses it. The key is read after that yes, so one that is cut meanwhile does not go out | (T) a key cut while the portal answers: 409 `no_key`; the permission is taken away while sixteen others are outside: 403, and the outside receives nothing; a change with two fields and only one permission; a yes to `leer` of the same pass |
| *From the second:* **a change that nobody waits for does not leave.** If the application has closed its request before the change goes out, it is not sent; if the connection with the outside is still opening, or the answer has not come, it is cut. What had already left may be saved | (T) an application that gives up while sixteen others are outside, and one that gives up with the change on its way |
| It uses the key of the person of the pass, and there is no way to name another | (T) two people at once, a hundred times, with a program that says whose key came |

It does not ask `comprobar`. With `"*"`, that one says yes to a project of nobody and to the one of an archived client, and `clientes` has neither.

For the key page and its static files, a correctly signed team pass for `clave:<application>` that expired on the way gets a non-cacheable 302 to the same address on GET or HEAD. The key API returns 401 `expired` and does nothing. A wrong signature, issuer or audience gets 401 without redirection. This does not change `/out/`.

### What goes out

| Rule | How it is proved |
|---|---|
| The container of the application still has no route to the outside, and has neither the folders nor the memory of the way out | (S) from inside it: Plane, a public address and the server itself do not answer, no name from outside is looked up, and `/keys` does not exist. The same after Docker and the server restart |
| The way out does not pass packets between its two networks (`net.ipv4.ip_forward=0`; Docker leaves it at 1), and listens only on the private one | (S) a container with root, in the network of the application and with the way out as its router: nothing it sends leaves the server |
| Only a declared method, route and field. A route with `%`, `//`, `.` or `..` is refused. The body of a change is a JSON object of 16 KiB at most, with one declared field at least: `{}` asks for no permission, so it is 403 `not_declared`. What goes out is written again from what was checked, never the text that arrived | (T) every other method on each route, one field more, `{}`, a list, a field twice, and paths that try to leave. The outside receives nothing |
| It does not follow redirects, checks the certificate, and goes to no other address | (T) a program that redirects to another one that writes down what it gets; a certificate of another name, one that has expired and one that nobody signed: the key does not arrive |
| 10 seconds and 4 MiB for each answer, counted once decompressed | (T) an answer that is small until it is opened |
| 256 MiB of memory for its container, as an application, and 16 requests outside at a time for everybody. The next ones wait, within their 10 seconds | (S) forty answers of 4 MiB asked at once: it does not fall |
| Towards the outside go the method, the route, the query, the body, `Accept`, `Content-Type` and the key. Back come the status, the body, `Content-Type` and `Retry-After` | (T) |
| **An answer with the key in it is none:** 502 `outside_failed`, and nothing of it is passed on. It is looked for in the body, `Content-Type` and `Retry-After`, as it is and as a program writes a text: percent-encoded, in JSON or in base64. Sixteen characters in a row are enough, or all of a key that has fewer than 32. *Not covered:* fewer than those characters, or written in any other way, such as backwards, encrypted, in another character set or with a compression that the way out does not know; a key with `>`, `?` or `~` in the base64 of addresses, or with quotes or bars in JSON inside JSON. With a key of one or two characters almost every answer is refused. It is for an outside that repeats what it receives by accident, like a page of errors, and not for one that wants to give keys away: that one has them already | (T) an outside that repeats it in the three places, cut short, in base64 and at the end of 3 MiB |
| The key is read again after the wait for a place and, in a change, after the question to the portal: just before it goes out | (T) somebody cut while sixteen others are outside: 409 `no_key`, and it does not go out |
| A change is sent once and never repeated by the way out | (T) a program that closes the connection after receiving |
| Neither a key, an address, a body nor an error of the outside is written in a log | (S) a marked key is searched for in every log and every file of the server |

### Team projects

For the first pages of the installed [team list](oiksys-app-reads-v1.md#team-tasks) and [completed tasks](oiksys-agent-activity-v1.md#applications), the way out checks coverage
once per read, with the same personal key, within the same request and rate limits. An agent's `jti` identifies its
read. On the page Tareas supplies a new `X-Oiksys-Team-Read` UUID for each list, since the portal can reuse the same
pass. It grants no access. Each work-item route still requires the live project and the usual permission checks.

Only the way out can issue `GET /api/v1/workspaces/{workspace}/projects/?per_page=1000&fields=id,member_role,guest_view_all_features`.
It uses at most three seconds of the remaining budget. It keeps only the IDs of permitted projects with confirmed
visibility for that read. No project list, role or guest setting passes to the application. On a successful first page
the way out sets `X-Oiksys-Whole-Project: yes` only for a member (15), an administrator (20), or a guest (5) with
`guest_view_all_features` set to the boolean `true`. Unknown, absent or repeated entries and failed checks never
confirm full visibility. Tareas treats a missing header as an incomplete project, including with an older way out.

### What it answers

An answer of the way out itself has the header `X-Oiksys-Way-Out` with its code. Without it, the answer is the one of the outside, as it came.

| Status and code | When |
|---|---|
| 401 `authentication_required` | No pass, or one that is not valid here |
| 403 `forbidden` | A pass with `canal` outside those exceptions, a change that is not what was approved, a person who is not of the team, or an action they may not do on that project |
| 403 `not_declared` | The method, the route or a field is not declared |
| 409 `no_key` | This person has no key that works |
| 502 `outside_failed`, 504 `outside_timeout` | The outside did not answer well. **For a change it means that nobody knows whether it was done:** the application reads again and does not repeat it |
| 503 `unavailable` | The portal could not say who is asking or what they may do, or the outside could not confirm the owner of the personal key. No change was sent |

`GET http://way-out:8082/_account` tells the application about the person who asks, never a key: `{"user_id", "account", "state", "until"}`. `account` is the identifier in the
outside program, and the other two are the ones of [section 8](#8-addresses-of-the-key). An application asks it first, together with its questions to the portal, so that the pass arrives while it is valid.

`GET http://way-out:8082/_accounts` tells it who else has connected their account, for whoever may be given something of that program: `{"accounts": [{"user_id", "account", "name"}]}`. `name` is the one they have in OikSys, or `null`: it tells apart two people who are called the same outside. Only the ones in `connected`, once the portal has said of
each one that they are of the team, have a permission in this application and are of the same [generation](#6-how-a-key-ends). Never an e-mail or a key. If the portal does not answer about one of them, 503. Whoever asks needs what `_account` needs.
*Proved:* (T) somebody without a permission, one whose access ended, and the portal down.

## 4. Where a key is, and who can open it

| Folder | What it has | In the copies |
|---|---|---|
| `/var/lib/oiksys-keys/<application>/`, `/keys` in the container | One file for each person, with their key | **Never. It is outside the folder of the installation,** which is all that a copy takes, of any version of the installer |
| `/var/lib/oiksys/way-out/<application>/accounts.db`, `/keep` in the container | Who is who, what is left to delete outside and the record | Yes, as the credential of the application |

Only the container of the way out has them. The installer makes `/var/lib/oiksys-keys` for root only, `0700`, and the folder of each application inside it for the user of the way out, `0700` too. (S) another user of the server cannot list either. A file is encrypted with AES-256-GCM. Its encryption key comes, through HKDF-SHA-256, from the service credential of the application. It is tied to the application, the address, the person and the account.

| Who | Can they open a key |
|---|---|
| The way out of that application | Yes, for the length of one request. It keeps none in memory |
| The application | No. It has the credential and not the file |
| The portal, the connector and other applications | No |
| The proxy and the gateway of the application | They see a key pass once, when it arrives, and write nothing of it down |
| Whoever has a copy | No. It has the credential and not the file |
| Whoever has root on the server | **Yes.** The file and the credential are on the same machine. The encryption only helps if a file ends somewhere alone |

| Rule | How it is proved |
|---|---|
| A file moved to another person, or used with another address, does not open | (T) both |
| No address gives a key back, whole or in part, to anybody, [also if the outside does](#what-goes-out) | (T) every answer, with a marked key |
| No copy has a key | (S) `backup` run from the checkout before this change, and the nightly copy: both archives, searched for the marked key and for its file |

## 5. How a key arrives

**First, whoever administers says which account each person is,** by its e-mail in the outside program. Whoever administers is
`manage_people` in [`/me`](oiksys-identity-v1.md#me), who also needs a permission in the application to go in. They may name their own,
because a company can have only one administrator, and it is recorded.

Then the person, on their phone, opens the page of the key, `/<path>/_key/`:

1. It says which account they are there. While nobody has said it, it says that whoever administers has to, and **shows no field**.
2. «Abrir Plane» leads to `clave.crear`, where they make a key, with the sentences of `clave.pasos`, and copy it. It opens in a new tab, so that this page waits for them.
   The page has `<meta name="referrer" content="same-origin">`: Safari hands the policy of a page to the tab that it opens, and with the `no-referrer` of the portal the form of the outside program goes with `Origin: null`. Plane 1.5.1 refuses that sign-in. *Seen in WebKit on 28 December, whatever `rel` the link has; Chromium does not do it.* The outside program still learns nothing of where they come from.
3. They come back, paste it and press «Conectar». The field empties with any answer. The page keeps nothing in the browser, and no other page can put it inside itself.

**The application does not serve that page nor see its requests.** Three rules make it so:

| Rule | How it is proved |
|---|---|
| `/<path>/_key/…` and `/api/<path>/_key/…` are of the way out, and the gateway takes them there. The portal checks the session, the `Origin` and the `X-CSRF-Token` before, as in every change. A manifest that uses `_key` in one of its addresses is refused, and any other spelling of `_key` gets no pass: 403 | (S) the application writes down everything it receives while a key is connected, and the marked key is not there |
| **They have a pass of their own,** with `aud` `clave:<application>`. The way out takes no other one there, and does not take that one anywhere else. So the server of an application cannot name, cut or close anything with the pass that it gets | (T) a pass that the application received gets 401 in each address of section 8 |
| **The proxy refuses, on every address of every application, a request with the header `Service-Worker`:** 403. A browser sends it when it looks for a script that a page wants to leave installed, and such a script could read a key days later, with no page of the application open. It is there from the first day, because one that was left before it would stay | (B) an application tries to leave one for its own path and one for `/`, also with `Service-Worker-Allowed`. Both fail, and a marked key that is then pasted reaches only the way out. Without the rule, the test fails |

The way out asks `clave.quien` with the key that has just arrived, at the accepted address, and compares:

| The key is | Answer | Is it kept |
|---|---|---|
| Of the account named for this person | 200, connected | Yes. The one before, if it was another, ends as in [section 6](#6-how-a-key-ends) |
| The same one again | 200, with the `since` it had | It was already |
| Of anybody else: a colleague, a shared account, a bot | 409 `another_account`. It does not say whose | No |
| Of an account that another person of OikSys already has | 409 `account_taken` | No. Naming it is refused too |
| Expired, deleted or of another Plane. They cannot be told apart | 422 `key_refused` | No |
| Not 1 to 255 visible ASCII characters | 422 `key_refused` | No. It does not even go out |
| Of a person for whom nobody has named an account | 409 `account_not_named` | No. It does not even go out |
| Any, while the program does not answer | 503 `outside_unavailable` | No |

A personal key must match the named e-mail, ignoring case. The first connection also binds the outside account ID.
Every replacement must match both. **Naming an account always starts again**, even with the same e-mail.
A rejected replacement leaves the current key alone unless the answer shows that its own account has changed.

*How it is proved:* (T) each row, with what is in `/keys` before and after, and two people who connect the same account at the same moment: one of them gets it. (P) the first, the third and the fifth.

**When a personal account changes hands.** The way out asks `clave.quien` at each session `/_account`, including
when the application can serve a cached list. Pages of that read can share its check within the pass. A direct
read without that check verifies the owner itself. An agent's fresh list shares one check per call, before
the first permitted project. Each change verifies the owner again after queuing, before the final permission check.
A timeout or unreadable answer stops the operation and keeps the key. If the ID or e-mail differs, the way out
ends the connection, erases the key and records `account_changed` in the list in section 7. The key page tells
the person and whoever administers to review the account and revoke the key in Plane. It shows only the
previously named address. An administrator must name the account again. An answer for an old key cannot
erase a replacement. Plane can still change an account between verifying it and using it.

*How it is proved* (T) cached and direct reads, an agent list, a change, reconnection, a change of case, a failed lookup and recovery. (P) the administrator's warning.

## 6. How a key ends

**A name and a key are only good for the [generation](https://github.com/JorgeMP-3/oiksys/pull/130) the person had when they were
given,** `agents_generation`. The portal changes it when the access of somebody ends, and the way out compares it on each request, and when it starts, and once an hour. With another one, the key does not open, its
file is erased, there is [one line in the list](#7-what-is-still-valid-outside-and-who-finds-out) and the account has to be named again. It is the same rule that ends the agents of a person, and coming back does not undo it. Their state is `ended` and not `not_named`, so that the application can say it.

Becoming a guest or losing every permission does not change the generation: whoever gets it back before the hourly round keeps the key and the name, because the key opens nothing meanwhile.

| When | What is erased | Who does it, and how soon | How it is proved |
|---|---|---|---|
| The person disconnects | The file | The way out, before it answers, also if the outside is down | (T) |
| They are removed, their sign-in is withdrawn, or they recover a lost phone or password | The file and the name | It opens nothing from the next request with a new pass. A reading that had begun can go on for 15 seconds, and a change cannot. The file goes with the next request or the next round | (T) each of the three, **and undone before the round:** 409 `no_key` and one line in the list |
| They become a guest, or lose every permission in the application | The file | The same. *Once [«Clientes» limits every application](https://github.com/JorgeMP-3/oiksys/blob/JorgeMP-3/clients-limit/docs/clients-limit.md), whoever loses their only client loses the key within the hour, also if another client is coming. To decide later* | (T) both, with a clock |
| Whoever administers cuts it, or names an account for them again | The file. With a cut, the name too | At once | (T) both |
| The person puts a new one | The one before | At once, when the new one is already kept | (T) also with a cut between the two |
| The outside refuses it: it expired, or was deleted there | Nothing yet: it is `refused` and no longer used. The file goes when another is put, or with its year | When the outside answers 401 or 403, the way out asks `clave.quien`, once a minute at most. Only if that is refused too is it the key; otherwise the answer is about that request. A `refused` one is tried again at the same pace, so a fault outside mends itself | (T) both kinds of 403; (P) a key that expires |
| The file does not open: it is damaged, or the credential changed | The file | When somebody needs it. The person connects again | (T) |
| A year has passed | The file | The hourly round. `until` says the day, so that the application can say it before | (T) with a clock |
| The application is taken out, or its installation is cancelled | Its folder in `oiksys-keys`, and the credential that opened it | `remove-app`. **Before erasing,** it writes in the retired folder who had a key, and shows it. `start` shows it again while that file is there | (S) also cut after erasing |
| Its record (`accounts.db`) cannot be read when that happens, or after a restore | The same. Taken out, the record is not erased: it stays unread in the retired folder | The way out writes that file, so it can hold anything: nothing in it stops the installer, and it never counts as «nobody». It says that it could not be read. (T) seven kinds of file, one without an end among them |
| A copy is restored | **There are no keys in it, and every name falls,** because [a restore changes the generation of everybody](https://github.com/JorgeMP-3/oiksys/pull/130). So whoever was cut after the copy does not come back | `restore` and `install` empty `oiksys-keys` before anything starts. Each key that the copy knew of is a line in the list, and the installer writes about the rest ([section 7](#7-what-is-still-valid-outside-and-who-finds-out)) | (S) copy, connect somebody else, cut another, restore: nobody is connected, nobody can connect until they are named, and the warning is written |
| The door for agents opens, **the first time too** | The file and the name of everybody | The door changes the generation of everybody. `open-agents` says so before it begins, if an application with a way out is installed | (S) opened for the first time, and closed and opened again: nobody is connected, and the text is shown |
| The company moves to another server | The new one has no keys, as after any restore. **The old one keeps them, with the credential** | Whoever moves it deletes `/var/lib/oiksys-keys` there. `docs/install.md` says it in «When moving» | (S) the text is shown by `restore` |
| The application, or OikSys, is updated | Nothing. No second copy is made either | | (S) |
| OikSys goes back to a release without `salida` | It cannot: that release refuses the manifest. The application is taken out first | `rollback` stops before anything changes, and says so | (S) |

The round erases nothing for an answer it does not understand: only a whole one of the portal ends a key. With any other, nothing opens either. (T) the portal down, and one that answers 401.

Erasing is deleting the file. It does not write over the disk, so whoever takes the disk could recover it, together with the credential. **A key only ends for good
where it was made.**

## 7. What is still valid outside, and who finds out

OikSys can delete its copy, not the key. When erasing a key it asks `clave.quien` once more for up to 3 seconds, except for `account_changed`, where the answer just confirmed the key still works and the line stays. **There is one line in a list
unless the program itself says that the key is of no use:** a 401 or 403 with the words of `clave.quien.rechazo`. Any other refusal can be of something in front of it, like a proxy, that refuses everybody, and a manifest without `rechazo` always leaves the line. It says the person, the account, the day and the reason, without the key. The lines are written from the first delivery, and before the file goes.

| Who | How they find out | What they do |
|---|---|---|
| The person who disconnects | The same answer says it | Delete it in the outside program, where the page leads |
| Whoever administers, for somebody who left, was cut or lost their phone | The list, on the page of the key | What the application says for its program ([for Plane](oiksys-plane-tasks-v1.md#5-what-a-key-of-plane-can-do)) |
| Whoever takes the application out | What `remove-app` writes, and `start` again | Tell those people |
| Whoever restores a copy | The installer writes: «Keys connected after &lt;day and hour&gt; are not in any list. Each person looks in Plane for the ones called "OikSys"». The hour is the one of the last round that `accounts.db` has, so it is never later than the copy | Tell everybody who uses the application |

*Later:* the button «Ya la he borrado», which closes a line, and a row in Inicio for whoever administers while there are any. Until then a line stays as long as the record.

*How it is proved:* (T) deleted outside first, and then disconnected: no line. The other way round: one line, for whom it says. A 403 with other words: one line. (P) the first.

## 8. Addresses of the key

All with the session of the portal. `<user_id>` is a person of OikSys. Errors are `{"error": {"code": "…"}}`.

| Route | Who | What it does |
|---|---|---|
| `GET /api/<path>/_key/me` | Each person | `{"schema_version": "oiksys.way-out.v1", "state", "named", "account", "since", "until", "pending", "program", "create", "steps", "administers"}`. `state` is `not_named`, `named`, `connected`, `refused` or `ended`, for whoever had a name and lost it: they have to be named again. `pending` has their lines of section 7. The last four are for the page: the name of the program, where a key is made there, `clave.pasos`, and whether they administer |
| `PUT` of the same, `{"key"}` | Each person | [Connects](#5-how-a-key-arrives). The answer is the one of `GET`, with `still_works`: whether the key that was there before still works outside, or nobody knows |
| `DELETE` of the same | Each person | Erases. 200 also if there was none, with the same answer |
| `GET /api/<path>/_key/people` | Whoever administers | Everybody with a named account, with `state`, `since` and `until`, and the whole list of section 7 |
| `PUT /api/<path>/_key/people/<user_id>`, `{"account"}` | Whoever administers | Says which account they are. 409 `account_taken` |
| `DELETE` of the same | Whoever administers | Cuts |
| `POST /api/<path>/_key/pending/<n>` | Whoever has that line, or administers | *Later.* «Ya la he borrado» |

**It is recorded,** in `accounts.db` and for 400 days: the moment, who did it, to whom, and what: an account named, a key connected, refused on arrival
with its code, or erased with its reason, and a line closed. Never a key, a part or a hash of one. *How it is proved:* (T) the record of each case, and that a member gets 403 in the ones of whoever administers.

## 9. What this asks of other pieces

| Piece | Change |
|---|---|
| [PR 130](https://github.com/JorgeMP-3/oiksys/pull/130) | It goes in first: the generation, and changing it after a restore, are its own |
| `src/permissions.mjs`, `oiksys-permisos-v1.md` | `con=proyectos` in [`clientes`](oiksys-plane-tasks-v1.md#2-who-is-who), and `agents_generation` in `personas/<user_id>`, only for an application with `salida`. It comes from the row of the person: `identity/services` has no new field, or no copy could be made. (S) a `backup` with the application installed |
| `src/identity/`, `oiksys-identity-v1.md` | The `aud` `clave:<application>`, for the same people as the application and from the same gateway, which today can only be of one. With it `/me` goes on saying `manage_people`. **`src/identity/routes.mjs` looks at the permission only of what is in `INSTALLED`, and this `aud` is not there:** it has to be looked at as the application. (T) somebody of the team without any permission gets 403 at `_key` |
| `devkit/modules/application.mjs`, `src/modules.mjs`, `oiksys-modulo-v1.md` | `servidor.salida`, and `outside` beside the roles |
| `deploy/server/Caddyfile` | `Service-Worker` refused in every application, and the module `clave:<application>` for `_key` |
| [PR 119](https://github.com/JorgeMP-3/oiksys/pull/119) | It writes the routes of the applications again and none leads to `/<path>/_key/`, which is a page of OikSys and goes outside the frame. Whichever goes in second adds it. In that frame the page of an application can only ask for the page of a client: it also has to be able to ask for `/<path>/_key/` and for an address that begins with the accepted one, or «Abrir en Plane» leads nowhere |
| `deploy/server/way_out.py`, new, `applications.py`, `application.yaml`, `Gatewayfile`, `oiksys` | The container, its network, `_key`, `--outside`, the folder of the keys, and what `remove-app`, `restore`, `install` and `rollback` do in section 6 |
| `deploy/server/way-out/`, new | The program and its page |
| `docs/install.md` | All of section 6 that whoever operates has to know |

`deploy/server/cold.py` and the nightly copy do not change.

## 10. What it does not protect from

- **Root on the server,** and a copy of the whole machine made by whoever hosts it, which does have the keys. Who can make one is asked before the server is chosen.
- **A page of an application that draws a false field and asks for the key.** It can always do it, inside its own page. The real one is only at `/<path>/_key/`.
- **Another page of the portal while a key is being pasted.** Until [applications have an address of their own](../one-file-per-module.md#what-you-are-trusting), the page
  of an installed application can read another open one of the same person, and use the addresses of section 8 as whoever has it open. It is the trust that installing one already asks for, and PR 119 ends it.
- **The application acting as the person who has it open,** on the projects and with the actions that this person has, and only on the declared fields.
- **The way out itself.** Its container can reach the network **and the server it is on,** also by its public ports. What makes it go to one address is its program, which is of the release and reviewed with it.
- **Somebody else getting the name of the accepted address.** If the company lets it expire and another one takes it, with a good certificate, the way out would send them the keys. Whoever gives up that name takes the application out first.
- **Two administrators who agree,** or one with somebody else's key: they can name an account that is not theirs. It is in the record, and the owner of the account can no longer connect it, so it shows.
- **What the phone keeps:** the clipboard, and what the outside program downloads.

### Private HTTPS destinations

For an application with a personal key, the operator selects private HTTPS by giving
`--outside https://plane.example.test/demo --private-outside` on `add-app` or the first `update-app`
that adds a way out. Both the installer and the catalogue reject private routing for a company key.

Prepare the root-owned directory `/var/lib/oiksys/private-outside/<application>/` first.
`host` contains the exact accepted hostname and one RFC 1918 IPv4 address separated by a space.
`root.crt` contains only public PEM certificates of the private authority, one or more complete
blocks. Use mode 0644 so the container user can read the file. The installer parses each block
and rejects any other content, including a private key. Use real directories and regular files
throughout. A symlink can outlive its target in a backup.
The option requires valid settings. Without the option, any entry at that path, including a broken
link, stops the first installation or first way out. The installer checks this before changing
the running installation. It prints the private IP or the choice of public DNS before installing
and whenever it presents new routes for approval.

Only this way out gets the host mapping and read-only certificate (`NODE_EXTRA_CA_CERTS`). Docker
still resolves services on its networks, with external DNS forwarding disabled for this way out. It checks
the name, chain and validity of HTTPS, uses the accepted URL and refuses redirects. Treat this authority as
trusted for **every** TLS connection in that process, but for [the one of the mail](oiksys-mail-v1.md#1-what-is-declared-and-accepted), that also goes to public providers. Protect its private key separately on the destination.
The installer records `private_outside: true` next to `outside` in the application policy when first
accepting the address. Later updates recheck the files and retain this choice without either option.
An update to an application using public DNS refuses both the private option and a leftover folder.
If the private folder or a required file is damaged, configuration, changes to the agent door and
both manual and nightly backups fail before closing the portal. The error names the application.
Removal checks every private route except the one being retired. A switch to a release
without private routing is refused before shutdown, with the current private route unchanged. Older
catalogues reject the new field. The new catalogue refuses a private route when an older installer calls
it without declaring its support. Use the installer of the running release for maintenance.

`status` reports public DNS or the configured private address. For a private destination it warns
if the container has a different mapping or certificate digest. Compose mounts the file read-only
without creating a missing source. The SHA-256 of the certificate file is a service label, so
`start` recreates the affected way out when the authority changes, including after an atomic rename.
The installer checks the file format and permissions offline. The HTTPS connection checks the
server certificate and trust chain.

The directory belongs to the installation. Portal backup and restore include the host mapping and
public CA. Personal keys are still outside the copy. The directory survives app removal. Before reusing
an identifier, check it against the new destination. The archive and catalogue are tested in
`deploy/server/test/site.py` with a simulated Docker lifecycle. The certificate checks are in
`tests/way-out.test.mjs`.

## Membership checks

For [departure follow-up](oiksys-team-v1.md#following-a-departure--oiksysdeparturesv1) the portal itself sends an empty
`POST /api/tareas/_key/membership` through the gateway with a short-lived `clave:plane-tasks` pass.
Only the portal can sign `membership_check: {person, generation}` for a specific audit event or add a
`project` UUID for a [client withdrawal](oiksys-team-v1.md#taking-one-client-away) or its preview. The normal key page pass
does not work here and this one cannot operate the key page. No route is added to the application or to `/out`.

The way out checks `manage_people`, the team and live permission of the requesting administrator, their own connected key
and generation, and its owner at Plane's `/me`. It only looks up the other person's **mapping** at the signed generation,
including if the key has already been erased. It never uses the other person's key for this read. With the administrator's
key it makes a fixed GET to `/api/v1/workspaces/{espacio}/members-lite/?per_page=1000` on the accepted origin.
For a signed project, the way out also verifies the administrator's current `leer` project list before and after the
key owner check and reads only `/api/v1/workspaces/{espacio}/projects/{project}/project-members-lite/?per_page=1000`
instead. Plane enforces its workspace and project permissions. Only `{member: boolean}` returns. Only a verified account ID
that is absent or inactive in a complete, valid list means out. An account ID, when known, and the named email must agree.
With only a named email, an active match means still in. An inactive match or no match is inconclusive because the address
may have changed hands. A separate
[human confirmation](oiksys-team-v1.md#confirming-an-inconclusive-plane-check) is a portal record only. The checking account must be present
and active. Truncation (including more than 1000 entries), duplicate IDs, reassignment, missing mapping, wrong generation,
a refused key, timeout or other failure means unknown. The portal keeps the line with the first failure time.

A key that Plane refused is asked about again here too, once a minute at most, as when its person opens the application.
If Plane takes it, it is connected again and the check goes on. If not, the answer is `409 no_key` and the portal says whose
key it is.

`membership_check.recent`, only ever `true`, says that the page looks by itself and nobody pressed a button. Then:

- The members of a workspace or project, and the owner of the key, may be up to 20 seconds old, for the same administrator
  with the same key. They stay in memory. The permissions, the pass and the other person's mapping are read each time.
- When the administrator has spent 30 of their 60 requests of that minute, whatever they were for, the answer is
  `429 try_later` without a request to Plane. The other half is for their own work in Tareas.
- Without `recent` everything is read again, up to the limit of the minute.
