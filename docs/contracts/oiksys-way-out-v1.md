# The way out of an application, and the keys it uses: `oiksys.way-out.v1`

> **State: under review, and nothing of it is built.** Written on 28 December 2026, before the code, because it keeps the keys of
> people. Its first use is [the tasks of Plane](oiksys-plane-tasks-v1.md). Until it is built, an installed application has
> [no way out to the network](oiksys-modulo-v1.md#package-for-the-standalone-server).

An application of the standalone server that needs a program from outside, such as a task manager, declares it. Whoever installs
it reads what it declares and accepts it. From then on, a small program of OikSys goes there for it: **the way out**. It is
the only one that can leave, it goes to the accepted address and to no other, and it keeps the keys.

**The application never has a key.** It asks the way out, which adds the key of the person who is asking and gives back the answer.
Handing the key to the application would be one program less, and was ruled out for four reasons:

- There is one program to review, and one way of keeping and erasing, instead of one in each application.
- An application, or a later version of it, cannot take the keys of everybody, write them down or send them away.
- The key of a person is only used while that person is asking for something.
- What a key may be used for is decided outside the application that uses it.

In the tables, **how it is proved** says where: (T) a test of the repository with invented programs, `tests/way-out.test.mjs`;
(S) on an installed server, `deploy/server/test/applications.mjs`; (P) with Plane 1.5.1 as published.

## 1. What an application declares

`servidor.salidas`, a new optional field of its [manifest](oiksys-modulo-v1.md#installation-applications), with one to four entries:

```json
"salidas": [{
  "id": "plane", "programa": "Plane", "direccion": null,
  "rutas": [
    { "metodo": "GET", "ruta": "/api/v1/workspaces/{espacio}/projects/*/work-items/" },
    { "metodo": "PATCH", "ruta": "/api/v1/workspaces/{espacio}/projects/*/work-items/*/", "campos": ["assignees", "state"] }
  ],
  "clave": {
    "de": "persona", "cabecera": "X-Api-Key",
    "quien": { "ruta": "/api/v1/users/me/", "id": "id", "nombre": "display_name", "correo": "email" },
    "crear": "/settings/profile/api-tokens/", "pasos": ["…"]
  }
}]
```

| Field | Rule |
|---|---|
| `id`, `programa` | `^[a-z][a-z0-9-]{1,30}$`, and the name that people read, 1 to 60 characters |
| `direccion` | The address, when it is the same for every company. `null` when whoever installs has to give it |
| `rutas` | From 1 to 20. `*` is one segment of 1 to 64 letters, digits, `_` and `-`. `{espacio}` is the last part of the accepted address. A method other than GET lists in `campos` the only fields its body may have |
| `clave.de` | `persona`: one for each person. Nothing else is accepted in v1 |
| `clave.cabecera` | The header the key goes in. It never goes in an address or in a body |
| `clave.quien` | A GET that says whose a key is: its address, and the fields with the identifier, the name and the e-mail. Only the way out asks it, unless it is also in `rutas` |
| `clave.crear`, `clave.pasos` | Where a person makes and deletes a key, and up to six sentences in Spanish that explain it |

As with the rest of the manifest, [`update-app`](../install.md#update-an-application) refuses a version that changes any of it.

*What a company key would change, for a program that has one for everybody:* a second value of `clave.de`, put by whoever administers.
The rest of this document stays.

## 2. What whoever installs accepts

`review-app` and `add-app` write, for each entry: the program, the address, each route with its fields, and that each person puts a key.

```sh
sudo deploy/server/oiksys add-app deploy/plane-tasks --digest "$REVIEWED_SHA256" --roles admin member \
  --outside plane=https://plane.example.test/demo
```

| Rule | How it is proved |
|---|---|
| Every entry with `direccion: null` needs its `--outside`, and one that is not declared is refused. Without them nothing is installed | (T) each case ends before the portal stops |
| `https://`, a name, an optional port and, only if the routes have `{espacio}`, one last segment. No user, query or other path. A rehearsal (`LAB=1`) also takes `http://` | (T) a list of addresses that must fail |
| The address stays in `roles.json`, beside the roles of the application. **There is no way to change it:** the application is taken out and installed again, because the keys are of the other place | (T) `update-app` with another address fails |
| The application gets the accepted addresses in `OIKSYS_OUTSIDE`, only to write links | (S) |

## 3. What happens with each request

The way out is a container for each application that declares `salidas`, with the image of the release and not with code of the application.
It has the private network of the application and one of its own with exit. The application asks
`http://way-out:8082/<id>/<route>` and sends in `X-Oiksys-Identity` the [pass](oiksys-identity-v1.md#the-pass) of the request it is answering.

| Rule | How it is proved |
|---|---|
| The container of the application still has no route to the outside, and has neither the folder nor the memory of the way out | (S) from inside it: Plane, a public address and the server itself do not answer, and `/keep` does not exist |
| The pass has to be valid when it first arrives. The same one serves for 15 seconds more, because an answer of several pages outlives it | (T) a new one that is late, and a known one at 14 and at 16 seconds |
| A pass with `canal` opens no key: no tool, personal key or agent goes out with the key of a person | (T) each kind of `canal` |
| It asks the portal, with the credential of the application, whether the person is of the team and has a permission in this application: once for each pass, and **again before each request that is not a GET**. If the portal does not answer, no | (T) the permission is taken away between two requests of one pass: the change does not leave |
| Only a declared method, route and field. A route with `%`, `//`, `.` or `..` is refused. The body of a change is a JSON object | (T) every other method on each route, one field more, and paths that try to leave |
| It uses the key of the person of the pass, and there is no way to name another | (T) two people at once, a hundred times, with a program that says whose key came |
| It does not follow redirects, checks the certificate, and goes to no other address | (T) a program that redirects to another one that writes down what it gets |
| 10 seconds and 4 MiB for each answer | (T) |
| Towards the outside go the method, the route, the query, the body, `Accept`, `Content-Type` and the key. Back come the status, the body, `Content-Type`, `Retry-After` and `X-RateLimit-*` | (T) |
| A change is sent once and never repeated by the way out | (T) a program that closes the connection after receiving |
| Neither a key, an address, a body nor an error of the outside is written in a log | (S) a marked key is searched for in every log and every file of the server |

An answer of the way out itself has the header `X-Oiksys-Way-Out` with its code. Without it, the answer is the one of the outside, as it came.

| Status and code | When |
|---|---|
| 401 `authentication_required` | No pass, or one that is not valid |
| 403 `forbidden` | A pass with `canal`, or a person who is not of the team or has no permission in this application |
| 403 `not_declared` | The method, the route or a field is not declared |
| 409 `no_key` | This person has no key that works |
| 502 `outside_failed`, 504 `outside_timeout` | The outside did not answer well. **For a change it means that nobody knows whether it was done:** the application reads again and does not repeat it |
| 503 `unavailable` | The portal could not say who is asking or what they may do |

`GET http://way-out:8082/<id>/_accounts` tells the application who is who, never a key:
`{"me": {"user_id", "account", "state", "until"}, "people": [{"user_id", "account", "connected"}], "pending": 0}`. `account` is the identifier in the
outside program, `state` and `until` are the ones of [section 8](#8-addresses-of-the-key), and `pending`, how many lines [section 7](#7-what-is-still-valid-outside-and-who-finds-out) has.
An application asks it first, together with its questions to the portal, so that the pass arrives while it is valid.

## 4. Where a key is, and who can open it

`/var/lib/oiksys/way-out/<application>/` has `keys/`, with one file for each person and program, and `accounts.db`, with who is who, what
is left to delete outside and the record. Only the container of the way out has that folder, as `/keep`.

A file is encrypted with AES-256-GCM. Its encryption key comes, through HKDF-SHA-256, from the service credential of the application, which
is in another folder. It is tied to the application, the program, the address, the person and the account.

| Who | Can they open a key |
|---|---|
| The way out of that application | Yes, for the length of one request. It keeps none in memory |
| The application | No. It has the credential and not the file |
| The portal, the connector and other applications | No |
| The proxy and the gateway of the application | They see a key pass once, when it arrives, and write nothing of it down |
| Whoever has root on the server | **Yes.** The file and the credential are on the same machine |

| Rule | How it is proved |
|---|---|
| A file moved to another person, or used with another address, does not open | (T) both |
| No address gives a key back, whole or in part, to anybody | (T) every answer, with a marked key |
| `keys/` is not in any copy: neither `backup` nor the nightly one | (S) both archives, listed and searched for the marked key |

## 5. How a key arrives

**First, whoever administers says which account each person is,** by its e-mail in the outside program. Whoever administers is
`manage_people` in [`/me`](oiksys-identity-v1.md#me), who also needs a permission in the application to go in. They may name their own,
because a company can have only one administrator, and it is recorded.

Then the person, on their phone, opens the page of the key, `/<path>/_key/`:

1. It says which account they are there. While nobody has said it, it says whom to ask and **shows no field**.
2. «Abrir Plane» leads to `clave.crear`, where they make a key, with the sentences of `clave.pasos`, and copy it.
3. They come back, paste it and press «Conectar». The field empties with any answer. The page keeps nothing in the browser, and no other page can put it inside itself.

That page and `/api/<path>/_key/…` are of the way out, and the gateway takes them there. **The application does not serve the page nor
see the request.** The portal checks the session, the `Origin` and the `X-CSRF-Token` before, as in every change. A manifest that uses `_key` in one of its addresses is refused.

The way out asks `clave.quien` with the key that has just arrived, at the accepted address, and compares:

| The key is | Answer | Is it kept |
|---|---|---|
| Of the account named for this person | 200, connected | Yes. The one before, if it was another, ends as in [section 6](#6-how-a-key-ends) |
| The same one again | 200, with the `since` it had | It was already |
| Of anybody else: a colleague, a shared account, a bot | 409 `another_account`. It does not say whose | No |
| Of an account that another person of OikSys already has | 409 `account_taken` | No. Naming it is refused too |
| Expired, deleted or of another Plane. They cannot be told apart | 422 `key_refused` | No |
| Of a person for whom nobody has named an account | 409 `account_not_named` | No. It does not even go out |
| Any, while the program does not answer | 503 `outside_unavailable` | No |

The first time, the e-mail has to be the named one, without regard to capitals, and the identifier of the account is tied to the person. After
that only the identifier counts, so a change of e-mail outside changes nothing. **With any answer other than 200 the key that
there was stays and works.** Five attempts in ten minutes for each person, and then 429 `too_many`.

*How it is proved:* (T) each row, with what is in `keys/` before and after; (P) the first, the third and the fifth. (S) the application writes
down everything it receives while a key is connected, and the marked key is not there.

## 6. How a key ends

| When | What is erased | Who does it, and how soon | How it is proved |
|---|---|---|---|
| The person disconnects | The file | The way out, before it answers, also if the outside is down | (T) |
| They leave the company, become a guest or lose every permission in the application | Nothing opens it with a new pass; a reading that had begun can go on for 15 seconds, and a change cannot. Then the file | The way out asks the portal for each key when it starts and once an hour. If the portal does not answer, it erases nothing and opens nothing | (T) each of the three, with a clock; and with the portal down |
| Whoever administers cuts it | The file and the named account, so they cannot connect again until they are named again | At once | (T) |
| Whoever administers names another account for them | The file | At once | (T) |
| The person puts a new one | The one before | At once, when the new one is already kept | (T) also with a cut between the two |
| The outside refuses it: it expired, or was deleted there | It is `refused` and no longer used. The file, after 7 days | When the outside answers 401 or 403, the way out asks `clave.quien`, once a minute at most. Only if that is refused too is it the key; otherwise the answer is about that request. A `refused` one is tried again at the same pace, so a fault outside mends itself | (T) both kinds of 403; (P) a key that expires |
| The file does not open: it is damaged, or the credential changed | The file | When somebody needs it. The person connects again | (T) |
| A year has passed | The file | The hourly round. `until` says the day, so that the application can say it before | (T) with a clock |
| The application is taken out, or its installation is cancelled | Every file, and the credential that opened them | `remove-app`, which writes the accounts whose key still works outside. `accounts.db` is kept with the retired data | (S) |
| A copy made before is restored | **There are none in it.** Everybody connects again | The accounts are still named. The way out sees that there was a key and puts it in the list of section 7. Whoever was cut after the copy is cut again, [as with every removal](../install.md#back-up-and-restore) | (S) copy, disconnect, restore: nobody is connected |
| The application, or OikSys, is updated or goes back | Nothing. No second copy is made either | | (S) |

Erasing is deleting the file. It does not write over the disk, so whoever takes the disk could recover it, together with the credential. **A key only ends for good
where it was made.**

## 7. What is still valid outside, and who finds out

OikSys can delete its copy, not the key. For each key that it erases it asks `clave.quien` once more, for 3 seconds at most. If the outside
still accepts it, or does not answer, there is one line in a list: the person, the account, the day and the reason, without the key.

| Who | How they find out | What they do |
|---|---|---|
| The person who disconnects | The same answer, and their page until they press «Ya la he borrado» | Delete it in the outside program, where the page leads |
| Whoever administers, for somebody who left or was cut | The list on the page of the key, and a row in Inicio, until somebody says it is done. That also erases the account named for whoever left | What the application says for its program ([for Plane](oiksys-plane-tasks-v1.md#5-what-a-key-of-plane-can-do)) |
| Whoever takes the application out | What `remove-app` writes | Tell those people |

*How it is proved:* (T) deleted outside first, and then disconnected: no line. The other way round: one line, for whom it says. (P) the first.

## 8. Addresses of the key

All with the session of the portal. `<user_id>` is a person of OikSys. Errors are `{"error": {"code": "…"}}`.

| Route | Who | What it does |
|---|---|---|
| `GET /api/<path>/_key/<id>` | Each person | `{"schema_version": "oiksys.way-out.v1", "state", "named", "account", "since", "until", "pending"}`. `state` is `not_named`, `named`, `connected` or `refused` |
| `PUT` of the same, `{"key"}` | Each person | [Connects](#5-how-a-key-arrives) |
| `DELETE` of the same | Each person | Erases. 200 also if there was none |
| `POST …/<id>/pending/<n>` | Whoever has that line | «Ya la he borrado» |
| `GET …/<id>/people` | Whoever administers | Everybody with a named account, with `state`, `since` and `until`, and the whole list of section 7 |
| `PUT …/<id>/people/<user_id>`, `{"account"}` | Whoever administers | Says which account they are. 409 `account_taken` |
| `DELETE …/<id>/people/<user_id>` | Whoever administers | Cuts |

**It is recorded,** in `accounts.db` and for 400 days: the moment, who did it, to whom, and what: an account named, a key connected, refused on arrival
with its code, or erased with its reason, and a line closed. Never a key, a part or a hash of one. *How it is proved:* (T) the record of each case, and that a member gets 403 in the last three.

## 9. What this asks of other pieces

| Piece | Change |
|---|---|
| `devkit/modules/application.mjs`, `src/modules.mjs` | `servidor.salidas`, and `outside` beside the roles |
| `deploy/server/applications.py`, `application.yaml`, `Gatewayfile`, `oiksys` | The container, its network, `_key`, `--outside`, and deleting on `remove-app` |
| `deploy/server/cold.py` | `pack` leaves out `way-out/*/keys`. The nightly copy uses the same function |
| `deploy/server/way-out.mjs`, new | The program and its page |
| `oiksys-modulo-v1.md`, `oiksys-identity-v1.md`, `docs/install.md` | The same, in the delivery that builds it |

## 10. What it does not protect from

- **Root on the server,** and a copy of the whole machine made by whoever hosts it, which does have the keys. Who can make one is asked before the server is chosen.
- **Another page of the portal while a key is being pasted.** Until [applications have an address of their own](../one-file-per-module.md#what-you-are-trusting), the page
  of an installed application can read another open one of the same person. It is the trust that installing one already asks for. [PR 119](https://github.com/JorgeMP-3/oiksys/pull/119) ends it: the page of the key is of OikSys and stays outside the frame of the application.
- **The application acting as the person who has it open,** within the declared routes and fields, as today. With their pass it could also do what they can do on the page of the key, except see one.
- **The way out itself.** Its container can reach the network. What makes it go to one address is its program, which is of the release and reviewed with it.
- **Two administrators who agree,** or one with somebody else's key: they can name an account that is not theirs. It is in the record, and the owner of the account can no longer connect it, so it shows.
- **What the phone keeps:** the clipboard, and what the outside program downloads.
