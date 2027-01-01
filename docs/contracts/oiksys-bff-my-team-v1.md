# Who is looking, and whom they may know of: `oiksys.bff-my-name.v1` and `oiksys.bff-my-team.v1`

For a page of a tool to say «Hola, Marta», to put a name beside what somebody wrote, or to let them choose a colleague. They are
two capabilities, so that a page gets only the one that it declares: `bff.my-name@1` and `bff.my-team@1`. Both are own reads
([`oiksys-capacidades.v1`](oiksys-capacidades-v1.md)) of a person of the team, without parameters.

`GET /api/bff/v1/my-name`

```json
{"schema_version": "oiksys.bff-my-name.v1", "id": "<uuid>", "name": "Marta"}
```

`GET /api/bff/v1/my-team`

```json
{"schema_version": "oiksys.bff-my-team.v1", "people": [{"id": "<uuid>", "name": "Marta"}, {"id": "<uuid>", "name": "Nora"}]}
```

- **`id`** is the identifier of [the pass](oiksys-identity-v1.md#the-pass): the one that the server of a full module receives.
- **`name`** is one line, never an address. In `my-name` it is `null` when there is none that can be shown. In `my-team` whoever has
  none is absent.

## Whom

`people` has whoever is looking and, of the active people of the team:

- **whom they can ask in the portal about a client that they read** (`clientes · leer` and `context · leer` on that client). It is
  the same rule as [`request-areas`](oiksys-requests-v1.md#what-an-area-is), of all their clients at once: the people of an area
  that can answer about that client, who may write or confirm there. Somebody without a role is of no area, so they are not there.
  A tool tells nobody a name that the portal keeps from them. [Who else sees one client](oiksys-context-v1.md#who-else-sees-a-client), also without being able to answer
  about it, is told to an agent of who sees it and not to a tool;
- **everybody, if they administer,** as in Administración.

Never a guest, whoever has left, or somebody without a name. The order is by name.

**It is not a list of the company, and two people get different ones.** A tool keeps the `id` and never the name. Somebody who
is not in the list of whoever is looking is «Alguien del equipo».

It says no role, address, photo or client, nor why somebody is there. It gives no permission.

401 without a session, 403 for a guest, 400 with parameters, 405 with another method, and 503 if the people, the permissions or
the registry cannot be read: never a part. It takes the same turns as the questions: one at a time for each person. `Cache-Control: private, no-store`. With [a personal key](oiksys-token-personal-v1.md)
both are 404: names of people do not go out of the portal.

## What a tool can do with them

A page is code that nobody has read, and [its frame has a known limit](oiksys-caja-v1.md#known-limit). That is why each read is
declared in the manifest, is said to whoever publishes the tool, and gives a name and nothing else.
