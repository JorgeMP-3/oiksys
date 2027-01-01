# Who is asking: `oiksys.identity.v1`

A module never sees the session of the portal. For each request the proxy asks the portal who it is, and hands the module
a signed pass of 15 seconds. With it the module may ask the portal who the person is and which clients they see. **The
pass says who. What they may do is asked of [`oiksys.permisos.v1`](oiksys-permisos-v1.md).**

```text
browser ─▶ proxy ─▶ portal: /internal/auth/v1/verify      204 with X-Oiksys-Identity
             └────▶ module, with the pass ─▶ proxy:8081 ─▶ portal: /internal/identity/v1/me
```

## What the proxy does

Before asking, it deletes every `X-Oiksys-*` header that comes from outside. Then:

| It sends to `GET /internal/auth/v1/verify` | Value |
|---|---|
| `X-Oiksys-Module` | The module that owns the address, from the table below. Never from the request |
| `X-Forwarded-Method`, `X-Forwarded-Uri` | The real method and the original address |
| `Cookie`, `Origin`, `X-CSRF-Token`, `Sec-Fetch-Mode`, `Sec-Fetch-Site`, `Accept` | As they came, with the cookie names below behind Tailscale Serve |

Behind [Tailscale Serve](../install.md#private-access-through-tailscale-serve), the proxy adds
`oiksys-<portal port>-` after `__Host-` on outgoing portal cookies, including sign-out. It ignores unprefixed
portal session, flow and [device preference](oiksys-invitaciones-v1.md#the-one-of-the-standalone-server) cookies
and removes its own prefix before asking the portal. The optional connector
uses its own port in the prefix and receives only its own connection cookie. The [lab](../tailnet-lab.md)
uses `lab-` in place of `oiksys-`. Cookies still cross HTTPS ports. Share the name only with trusted services.
Public installations send `Strict-Transport-Security: max-age=31536000`. Behind Tailscale Serve, both private
installations and labs omit that header on every port because it affects the entire host.

| `X-Oiksys-Module` | Addresses, also under `/api/` |
|---|---|
| `anuncios`, `crm`, `tableros`, `issues` | `/<module>/` |
| `equipo` | Only `/api/equipo/` |
| `agente` | `/agentes/` |
| The ID of an application of the installation | [Its `ruta`](oiksys-modulo-v1.md#installation-applications) |
| `herramienta` | `/api/m/<nombre>/`, the [full modules](oiksys-modulo-v1.md#full-modules-b2) |

- With 204 it takes `X-Oiksys-Identity` from the answer, removes `Cookie` and `Authorization` from the request and passes
  it to the module. Any other answer goes to the browser as it is.
- Only a `GET` of the exact health address goes in without a pass: `/api/<module>/salud`, or the `salud` of the manifest.
  Another spelling of it, or one with parameters, does not.
- `/internal/*` is 404 on the public listener. The internal one, `http://proxy:8081`, passes it to the portal and writes
  the address of whoever calls in `X-Oiksys-Peer`, after deleting the one that came.

On the [standalone server](../install.md#install-a-reviewed-application), each installed application has a private
gateway named `proxy` on its own network. Its only internal requests are GETs for `/internal/identity/v1/me` and
`/internal/permisos/v1/*`. The installation proxy writes the gateway's actual address as `X-Oiksys-Peer`.
The portal identifies each application by its own gateway on the front network.

The page `/equipo/`, Administración, is of the portal in every installation: the public proxy sends it there, and the
portal checks who may manage roles before serving it. Where there is Plane, the module `equipo` keeps only
`/api/equipo/`. A proxy that still sends `/equipo/` to that module shows the page of before.

## `verify`

| Answer | When |
|---|---|
| 204, `X-Oiksys-Identity` | They may go in |
| 302 to the same address without its query | `GET` or `HEAD` of `/<path>/_key/return`, where somebody comes back from the page of another program with what opens their account, and any answer that would not be 204 |
| 302 to the sign-in, with `next` | A page (`GET` or `HEAD` outside `/api/`) without a session |
| 302 to the page that says they have no access | A browser asks for a page of a module that does not admit them. Not in `/agentes/`, which gives the 403 |
| 400 `invalid_request` | An address or a method that is not understood |
| 401 `authentication_required` | An address of `/api/`, or a change, without a session |
| 403 `forbidden` | The module does not admit them, the address is not of that module, or a change comes without the right `Origin` and `X-CSRF-Token` |
| 403 `second_factor_required` | Only in `/agentes/hermes/`: the person may administer agents and signed in without their second factor. A browser that asks for a page gets one that explains it |
| 404 `not_found` | It does not come from the proxy. For a full module, also if it is not published or the person may not use it |
| 503 `identity_unavailable` | It cannot be known. It is never a reason to let somebody in |

- The person has to be of the team in a full module and in an application of the installation. There they also need a
  permission of the application, looked at each time, and a role it admits.
- **`/<path>/_key/` and `/api/<path>/_key/` are of nobody but the way out.** They have a pass of their own, `clave:<application>`,
  for the same people as the application, through the same gateway, and with the same checks of the permission and in `/me`. The
  pass of the application is refused there, that one is refused everywhere else, and so is any other spelling of `_key`.
- `/agentes/` also needs a sign-in with the second factor from whoever has `agente · administrar`.
- The portal gives the same pass to the requests of one session and module while it has at least 3 seconds left, and
  never makes it longer. Signing out, a removal, and a change of classification or of who administers count on the next
  request. On each request with the company's own sign-in the portal checks that the person is active and the link
  still belongs to them. New sessions also keep the generation of the link. Withdrawing and creating it again ends
  those sessions even if the person is the same.

## The pass

A JWT, signed with RS256. The module accepts nothing else: this algorithm, this type, its own audience and a key it
already has. It never looks for a key where the JWT says.

| Part | Value |
|---|---|
| Header | `alg: "RS256"`, `typ: "oiksys.identity.v1+jwt"`, `kid` |
| `iss` | The public origin of the portal |
| `aud` | The module, or `herramienta:<uuid>` for a full module. `clave:<application>` for [the page of the key](oiksys-way-out-v1.md#5-how-a-key-arrives) of an application that goes out, and only at its addresses. A module refuses the pass of another |
| `sub` | The OikSys ID of the person, a UUID that never changes |
| `member_type` | `team` or `client`, a guest. The module checks it too |
| `email`, `email_verified`, `language` | Always `null`, `false` and `"es"` |
| `authorization_version` | A SHA-256 that names what the portal knew of the person when it signed the pass. It gives no permission |
| `membership_check` | On a fresh, uncached `clave:plane-tasks` pass only, the portal binds the other person, their generation and optionally the client’s current project and `recent`, that the page looks by itself, for [one read-only check](oiksys-way-out-v1.md#membership-checks). No tool, agent, or browser-supplied target |
| `iat`, `nbf`, `exp` | Seconds. `nbf` is `iat`, and `exp` is 15 seconds later at most. No margin is added |
| `jti` | A UUID of this pass |
| `canal`, `herramienta` | `canal: "herramienta"` with the UUID of the [tool that proposed the action](oiksys-caja-v1.md). `canal: "token_personal"`, without `herramienta`, in a read with a [personal key](oiksys-token-personal-v1.md). They give no permission |
| `canal: "agent"`, `operation`, `connection_id` | [One live call](oiksys-app-reads-v1.md), only an installed `agent_operations` read, [the search](oiksys-agent-search-v1.md) or [what it puts in Inicio](oiksys-agent-home-v1.md), of the named audience. The client and project links are bound by `authorization_version`. Only its own peer can use `/me`, with no browser session. It gives no authority to write. No administration, tool or personal key |
| `canal: "agent"` in [a list of changes](oiksys-proposals-v1.md#2-consent-and-preparation) | The same pass, with the change as its `operation`. It only prepares. For `mail.reply@1`, `/me` supplies `input.ref`, the opaque reference of the chosen letter, for [`mail.write@1`](oiksys-mail-v1.md#writing-first) that or `input.to`, the address that the portal has of a contact, and for a [program with an MCP](oiksys-outside-mcp-v1.md) `input.where`, the words of the person for a place. For a [message by a bot](oiksys-telegram-v1.md#5-a-message-to-somebody-of-the-company), `input.to`, the identifier of who is written to, or null when the name is of nobody |
| `canal: "approved"`, `operation`, `connection_id`, `approval`, `approved_part` | [One part of a list](oiksys-proposals-v1.md#4-doing-it) that its person approved. The portal asks for it with nobody in front. Only while that part is being asked for does `/me` answer its application and its way out, after looking again at the person, the clients of the part, the consent and the connection. It adds `approval`, with what was seen and who it is for. For a letter by mail also the name of its person, that whoever receives it reads |
| `intento` | The UUID of a [confirmed action](#the-pass-of-a-confirmed-action). Only with `canal: "herramienta"` |

The module receives the public key as a JWK (`kty`, `n`, `e`, `kid`, `alg`, `use`) from whoever installs it. To change the
key, both public ones are given to the modules for a time.

### The pass of a confirmed action

A pass with `intento` belongs to an action that the person confirmed in a [tool](oiksys-caja-v1.md#team-actions), not to
their session. It lets the portal finish it, or find out how it ended.

- `/me` goes on answering after the person signs out. It stops when the action has its final result, or when the person is
  deactivated or changes between team and guest.
- `/me` always has `clientes` with this pass, whatever `OIKSYS_BFF_CLIENTES_PANEL` says, and `clients` is empty.
- Somebody who is a guest by then gets a pass only to ask how it ended (`consultar`). **The owner of the action refuses
  `aplicar` when `member_type` is `client`.** The pass does not say which of the two it is for.

## `/me`

`GET http://proxy:8081/internal/identity/v1/me`, with the pass in `X-Oiksys-Identity`. It needs no other credential: only
a server that is a peer of the module of `aud` gets an answer.

For the [recent exchange](oiksys-mail-v1.md#the-last-messages-with-a-client) only, an installed mailbox or
[Slack](oiksys-outside-mcp-v1.md#the-channel-on-a-client-card) with this endpoint accepts `?client=cl_…` on a browser pass.
The portal checks both the application's `leer` and `clientes · leer` for the active client.
It gives just that entry in `clientes`, `agents_generation` and `contacts: [{name, email}]` for contacts with an address.
Only Slack gets `client_name` to match the channel.
An inaccessible client and an unknown one give 404. The corresponding agent pass accepts no query.
The same contacts come from its authorized live call. Both paths check again before delivering anything.

On a [Citas read](oiksys-app-reads-v1.md#next-appointment) the client scope is in `clientes`. A range adds
`input` with either `period` or both `from_date` and `to_date` from the live call. Only when the portal reads for
a private page does Citas receive `input: {by_client: true}` instead. A request for one client's next appointment has no `input`.

```json
{"schema_version": "oiksys.identity.v1",
 "user": {"id": "<uuid>", "member_type": "team", "email": null, "email_verified": false, "language": "es"},
 "clientes": [{"id": "cl_…", "nivel": "read"}],
 "clients": [{"id": "<uuid of a Plane project>", "level": "read"}],
 "capabilities": {"manage_people": false, "see_clients": false},
 "authorization_version": "<hash>", "valid_until": "2026-12-25T10:00:15.000Z"}
```

| Field | Meaning |
|---|---|
| `clientes` | The active clients that the person may `leer` in the application of this module, sorted. Empty for a guest, and in a module that has no permission by client. In a [full module](oiksys-modulo-v1.md#full-modules-b2), those of its `clientes_de`, which can also be `clientes`, the list itself |
| `clients` | **Deprecated.** The projects of Plane that the person sees. Empty in a full module, in an application of the installation, with a personal key and without Plane. Use `clientes` |
| `capabilities.manage_people` | They administer. Never with a personal key |
| `capabilities.see_clients` | They administer, and the setting `personas.incluir_clientes` lets them see guests. Never with a personal key |
| `valid_until` | The `exp` of the pass |

- `clientes` is absent if `OIKSYS_BFF_CLIENTES_PANEL` is not `1`, except in an application of the installation, in a full
  module and with `intento`, which always have it. Absent is «not known», not «none».
- `user.id` and `authorization_version` have to be those of the pass. If they are not, the module uses nothing of the
  answer.
- **The same `authorization_version` does not mean the same rights.** What is withdrawn after the pass was signed, as said
  two points below, leaves the answer, and the version stays. A module does not keep an answer by its version: to know
  what is in force, it asks again.
- `read` never becomes a permission to change something.
- Within the 15 seconds, `capabilities` can go down and never up. In an application of the installation and in a full
  module, a client that is withdrawn disappears at once.
- The module leaves out what is of other clients before it reads any data. A client that is not theirs is 404, the same
  as one that does not exist.

| Answer | When |
|---|---|
| 400 `invalid_request` | It carries parameters |
| 401 `authentication_required` | The pass is not valid or has expired, its session or its person no longer is, or its action has finished |
| 403 `forbidden` | The person can no longer go in |
| 404 `not_found` | Whoever asks is not a peer of that module, or the person may no longer use the full module |
| 405 `method_not_allowed` | Not a `GET` |
| 503 `identity_unavailable` | It cannot be read, or the full module is no longer published. The module does not close the session because of it |

Errors here and in `verify` are `{"error": {"code": "…"}}`. No answer is stored.

## Team or guest

| `OIKSYS_BFF_MIEMBRO_LOCAL` | Who decides |
|---|---|
| `0`, by default with Plane | Plane: a guest of the workspace is `client`, and the rest `team`. If Plane does not answer, what it said last |
| `sombra` | The same, and it counts in the server's output how often Administración would say something else |
| `1`, always without Plane | Administración. Somebody **not classified** is neither: no pass, no permissions and no tools, until an administrator classifies them |

`OIKSYS_BFF_CLIENTES_PANEL` has the same three values for `clientes`: absent, compared in the server's output, and served.
Without Plane it is always `1`. Another value stops the start.

`GET` and `PUT /api/admin/membership`, only for whoever administers, with `Origin` and `X-CSRF-Token` to change:

- `GET` gives `{"people": [{"user_id", "name", "is_owner", "owner_only", "member_type"}]}`. `member_type` is `null` for somebody not
  classified. `owner_only` marks configured owners and people with a stored administrator role, even while guests.
  Changing their classification needs an owner (403 `forbidden` otherwise). A guest with a saved team role also has
  `stored_role`, the ID of the role that applies again with their personal grants when they rejoin the team.
  It does not apply while they are a guest.
- `PUT {"user_id", "member_type"}` classifies: 200 with both. 400 `invalid_membership`, also to make an owner a guest,
  whoever asks; 404 `not_found`; 503 `membership_unavailable` if the accounts service could not require their second
  factor. The errors are `{"error": "<code>"}`. It counts on the next request, and is logged.

### Own accounts in an installation without Plane

Everybody signs in with the company's own accounts. An account goes in only if it was linked to a person before: signing
in may give it a name to show, and never makes it of the team or of anything. A person not classified sees the page of a
guest and nothing else, also if they are an owner. In `/auth/session`, `user.plane_role` is `null`, `user.projects` is
empty, and `plane_connected` and `plane_connectable` are `false`. The first owner is linked
[with the portal stopped](../without-plane.md#first-sign-in). That same transaction records the first owner's
[initial personal grants](oiksys-permisos-v1.md#the-first-owner-of-a-new-company).

The [emergency sign-in](../without-plane.md#emergency-sign-in) only works for an administrator of the team, looked at when
the link is made, when it is used and on each request.

## Questions about a person

### For Equipo

`GET /internal/identity/v1/people/<user_id>`, with a pass of `aud: "equipo"`, tells it before a removal whether the person
is active and which user of Plane they are. Whoever asks has to administer.

```json
{"schema_version": "oiksys.identity.persona.v1", "user_id": "<uuid>", "status": "active",
 "plane_user_id": "<uuid>", "plane_link_generation": "<uuid>"}
```

`status` is `active` or `disabled`. The last two are both `null` without a link. Somebody who does not exist is 404, and so
is a guest if whoever asks does not have `see_clients`. The errors are those of `/me`.

### Who a user of Plane is

`GET /internal/identity/v1/plane/<uuid>`, through the internal listener, with the credential of
[a service](oiksys-permisos-v1.md#questions-from-a-service) that has the scope `identidad:resolve`. The connector uses it
for whoever connected with their Plane account.

```json
{"schema_version": "oiksys.plane-persona.v1", "user_id": "<uuid>", "generation": "<uuid>"}
```

It only answers for an active person with a link, and otherwise 404. `generation` changes each time the link is made
again. The rest: 400 `invalid_request`, 401 `invalid_service`, 403 `scope_forbidden`, 405 and 503 `unavailable`. An answer
is kept 15 seconds at most, and an old one authorizes nothing.

Who is behind a connection made with their OikSys account is [`oiksys.mcp-person.v1`](oiksys-mcp-person-v1.md).

## Which key is in use

`GET /internal/identity/v1/sonda` lets whoever installs check that the public key they gave the modules is the one the
portal signs with. It answers 204 with a pass of 5 seconds, `aud: "oiksys-sonda"` and no `member_type`, which no module
and no address of the portal accepts. Only from inside the container of the portal: from anywhere else it is 404.

## Settings

| Setting | Content |
|---|---|
| `OIKSYS_IDENTITY_MODULES` | The built-in modules that are on, and whom each one admits: `{"anuncios": ["team"], "crm": ["team"]}`. Without it, none. The applications of the installation are on by being in it, only for the team |
| `OIKSYS_IDENTITY_KEY_FILE`, `OIKSYS_IDENTITY_KID` | The private RSA key, of 2048 bits or more, in a file that only the account of the server reads; and its name |
| `OIKSYS_IDENTITY_PEERS` | From where each one calls: `{"proxy": ["proxy"], "anuncios": ["anuncios-a", "anuncios-b"]}`. Exact IPs or names of containers. `proxy` and every module that is on have to be there; an application of the installation is by default the name of its ID |
| `OIKSYS_IDENTITY_B2_PEERS` | The same for full modules, by the UUID of each. Only with `OIKSYS_BFF_HERRAMIENTAS_B2=1`. One that is missing gets no pass |

- Removing the last module closes the module pass, probe and lookup routes. It leaves the trusted proxy and
  independent services in place. Keep the key, key ID and proxy peer for service credentials, incoming or outgoing
  events, WhatsApp binding and MCP connect. MCP connect can still sign its own assertion with no module audience.
  Configured full tools keep only their own UUID audiences. If no module or service needs identity, the portal
  ignores leftover key and peer settings. Invalid settings for an enabled service stop startup.
- One IP or name serves for one thing only. The portal looks at who opened the connection, and believes `X-Oiksys-Peer`
  only from the proxy. If a name cannot be resolved and nothing else matches, 503.
- What names an application that is no longer installed is ignored, with a line in the server's output.
