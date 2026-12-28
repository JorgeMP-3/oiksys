# The agents a person has connected, and how they are cut off: `oiksys.agent-connections.v1`

A person connects their own agent through [`oiksys.mcp-connect.v1`](oiksys-mcp-connect-v1.md). This contract is the other
half: the portal shows which agents are connected and ends any of them. **The connector keeps the connections and the
portal decides who may see and end them.** It needs no application installed.

## What is always true

- A connection belongs to one person of the team and does nothing that person cannot do at that moment.
- **Ended is final.** The next call of that agent is refused, without waiting for a cache, and so is renewing its token.
  Nothing brings the connection back. To come in again, the person connects again and it is another connection.
- **What ends the access of a person ends their agents for good:** «Dar de baja», withdrawing their sign-in and recovering a
  lost phone or password. Activating the person again, or giving them a sign-in again, does not bring them back.
- **Restoring a backup ends every connection it carries,** before the connector answers anybody, also if the restore was
  interrupted and started again. Whoever was cut after the backup was made stays out, and the rest connect again.
- When the connector does not answer, the portal says that it cannot know. It never shows an empty list instead.

## The generation of a person

`oiksys_users.agents_generation` is a random UUID. A connection keeps the one its person had when it was accepted, and is
valid only while it is still the same. The portal changes it in the same transaction as the act that ends the access: a
removal, a withdrawn sign-in, a recovery, or the restore of the whole installation. That is why none of them needs the
connector to be up. In code: a trigger for the first two, `endAgents(tx, person)` and `endAllAgents(db)` of
`src/agents-generation.mjs` for the others.

[`oiksys.mcp-person.v1`](oiksys-mcp-person-v1.md) gives it as `agents_generation`. The connector asks and compares it on
every request of an agent and before giving it any token. A connection made with another one, or with none, is ended there and
then: 401, and `invalid_grant` to a renewal. If the portal does not answer, nothing is given and nothing is ended: each call is
denied and a renewal gets 503.

`node bootstrap.mjs restored`, in the image of the portal, changes it for everybody. The installer runs it after a restore
and before it opens anything, and repeats it if it was cut.

## Between the portal and the connector

Internal network only. The public proxy answers 404 to `/internal/` on the address of the connector. JSON,
`Cache-Control: no-store`, `Authorization: Bearer` with a credential that serves for nothing else.

| Route | What it does |
|---|---|
| `GET /internal/connections/v1/people/<person_id>` | The connections of one person |
| `GET /internal/connections/v1/all` | Those of everybody |
| `POST /internal/connections/v1/<id>/end` | Ends one and answers `{"schema_version", "connection"}` with it already ended. Body `{"person_id": "<uuid>", "by": "person"\|"administrator"}`. 404 if it is not of that person. Repeating it gives the same answer, also with another `by`: who ended it first stays |

A list is `{"schema_version": "oiksys.agent-connections.v1", "connections": [...]}`, the newest first. A connection is in it
since the program gets its first token. Each one:

| Field | What it is |
|---|---|
| `id`, `person_id`, `agents_generation` | Of the connection |
| `program`, `verified`, `goes_to` | The name the program gave itself, whether somebody backs it, and the host the access went to, or `null` if it is a device |
| `areas`, `allow_delete` | What the person allowed, as in the consent |
| `created_at`, `last_used_at`, `ended_at` | Whole seconds, or `null`. `last_used_at` can be five minutes behind |
| `ended_by` | `person`, `administrator`, `access` (the access of the person ended), `program` (it signed itself out, or used a token already spent) or `expired` (90 days without coming in). `null` while it is connected |

Ended ones stay in the list for 30 days. No token, code or content of a call is ever in an answer or in a log.

| Answer | When |
|---|---|
| 400 `invalid_request` | Not a UUID, or extra keys |
| 401 `invalid_service` | No valid credential |
| 404 `not_found` | It does not exist, is not of that person, or the door is closed |
| 503 `unavailable` | It cannot be read. It never means that there are none |

## Between the browser and the portal

With the session of the portal; the writes carry `Origin` and `X-CSRF-Token`.

| Route | Who | What it does |
|---|---|---|
| `GET /api/bff/v1/agents` | The team | Their own, and the address to connect one |
| `DELETE /api/bff/v1/agents/<id>` | The team | Ends one of their own |
| `GET /api/admin/agents` | Whoever administers | Everybody's, with the name of each person |
| `DELETE /api/admin/agents/<id>` | Whoever administers | Ends anybody's, and leaves it in the record of administration with who did it |

The portal shows as ended a connection whose generation is not the current one of its person, whatever the connector says.

## Settings

Off until all are present. With the door closed these routes are 404 and no page speaks of connecting an agent.

| Side | Setting | What it is |
|---|---|---|
| Portal | `mcpUrl` in `site.json`, `OIKSYS_MCP_CONNECT`, `OIKSYS_BFF_MCP_PERSON` | As in the contracts above |
| Portal | `OIKSYS_AGENTS_ORIGIN`, `OIKSYS_AGENTS_TOKEN_FILE` | The internal address of the connector, and the credential |
| Connector | `PLANE_MCP_CONNECT_ENABLED`, `OIKSYS_MCP_PRINCIPAL=person` | As in the contracts above |
| Connector | `PLANE_MCP_CONNECTIONS_TOKEN_FILE` | The same credential |
