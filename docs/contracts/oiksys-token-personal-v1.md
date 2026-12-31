# Personal read-only token for the tools of the team: `oiksys.personal-token.v1`

A person who makes a tool on their own computer can see it with **their real data** instead of the simulator's invented
data. They create a token for themselves, and with it the kit reads from OikSys what this person may read today, for a
few hours, and nothing else. It gives nothing that they cannot see in the portal; what changes is that the data ends up
on a laptop. That is why it is short, read-only, recorded and can be revoked.

Off by default: `OIKSYS_BFF_TOKEN_PERSONAL=1` opens it. Off, every route here is 404 and no token works.

## Rules

| Rule | Value |
|---|---|
| Who creates one | A person of the team, only for themselves, having typed their password again within the last 15 minutes (below). A guest never |
| What it is | `oks_pat_` and 32 random bytes in base64url. It is shown once. OikSys keeps its SHA-256 and its first 12 characters |
| How long | 8 hours unless another number is asked for, from 1 to 24. It is not renewed |
| How many | Three active ones per person |
| What it opens | Reads of the team's part of the catalogue ([`oiksys-capacidades.v1`](oiksys-capacidades-v1.md)), only through the route below. When it is created it can be limited to a list of them |
| What it never opens | Anything else: actions, administration, `/internal/*`, the pages, `/m/*`, the API of a full module, the connector, or the management of tokens |
| Permissions | It carries none. Each request uses those the person has at that moment |
| Revoking | The person, their own; whoever administers, anyone's. It counts from the next request |
| Rate | 60 requests a minute for each token |
| Record | Creating, revoking and each use: first characters, person, capability, status and time, never the content |

It also needs `OIKSYS_BFF_CLIENTES_PANEL=1` and `OIKSYS_BFF_MIEMBRO_LOCAL=1`, because without a browser session only the
portal's own data can say which clients a person sees and whether they are of the team. Without either, creating and
using a token give 503 `token_no_disponible`. An installation without Plane always has both.

## Reading: `GET /api/kit/v1/capacidades/<id>/<version>`

```text
GET /api/kit/v1/capacidades/anuncios.totales/1?client_id=cl_…
Authorization: Bearer oks_pat_…
```

The token goes only in that header; a browser session is not valid here. `<version>` is the major version, and there is
no default nor fallback to another. The parameters, those of the path included, go in the query, each once, with the
rules of a read of [`oiksys-caja.v1`](oiksys-caja-v1.md). Nobody gives an address: the server builds it from the
catalogue.

- **A capability of an application of the installation.** First the server looks at whether the person may use that
  application and has every permission in `permisos` of the capability. Otherwise it is 403, and no identity is signed.
- **A capability of a module.** The server asks the module with a signed identity of
  [`oiksys.identity.v1`](oiksys-identity-v1.md) that carries `canal: "token_personal"`, lasts 15 s at most and never
  longer than the token. In it `clients` is always `[]`; the clients go in `clientes`. Its `capabilities`
  are always false, also for whoever administers: a token manages nobody. The module checks the permission
  as always, and `me` answers 401 if the token was revoked. Redirects are not followed.
- **A capability of the portal,** such as `bff.my-tools`: the server answers it by itself. `bff.my-pieces` needs
  a session of Plane and gives 503 `plane_session_required`.

The answer is that of the owner, with its status, as JSON of 4 MiB at most, with `Cache-Control: private, no-store`. The
errors of the server are `{"error": {"code": "…"}}`:

| Answer | When |
|---|---|
| 400 `invalid_request`, `caja_parametros_invalidos` | A repeated parameter, or one that is not valid |
| 401 `authentication_required` | No token, or one that is unknown, expired, revoked or of a person who left |
| 403 `forbidden` | Not a capability of the team's part in that version, outside the token's list, or of an application the person may not use |
| 404 `not_found` | A capability of the portal that is off, or one of the two that [give names of people](oiksys-bff-my-team-v1.md), which do not go out of the portal |
| 405 `method_not_allowed` | Not a `GET` |
| 429 `rate_limited` | More than 60 in a minute |
| 502 `respuesta_invalida` | The owner answered a redirect, something that is not JSON or too much |
| 503 `token_no_disponible`, `identity_unavailable`, `unavailable` | Something needed is off or down. Never an assumed answer |

A permission withdrawn or a client hidden shows on the next read.

## Managing them

With the session of the portal; the writes carry `Origin` and `X-CSRF-Token`. The person's own are under
`/api/bff/v1/personal-tokens`; everybody's, for whoever administers, under `/api/admin/personal-tokens`.

| Route | What it does |
|---|---|
| `GET …` | `{tokens, tokens_next, audit, audit_next}`, the newest first. `part=tokens` or `part=audit` gives one of the two, and only then `cursor` is valid, with the `…_next` of the previous page. `limit`, from 1 to 200, 50 by default |
| `POST /api/bff/v1/personal-tokens` | `{"hours"?: 8, "scope"?: [{"id", "version"}]}`, 50 pairs at most. 201 `{id, prefix, created_at, expires_at, scope, token}`: the only time `token` is given |
| `DELETE …/<id>` | 200 `{"revoked": true}`; 404 if it does not exist, is not theirs or was already revoked |

A token is `{id, prefix, person_id, created_at, expires_at, revoked_at, scope}`; a record, `{id, token_id, prefix,
person_id, actor_id, action, capability, status, at}`, with `action` `create`, `use` or `revoke`. Times are milliseconds.

Creating one answers 403 without a recent sign-in (`/auth/oidc/login?reauth=1`), 409 with three active and 400 if the
body is not valid. `{"error": {"code"}}` says which: `reauthentication_required`, `token_limit`. `GET /auth/session` carries
`capabilities.personal_tokens: true` only while they are on and for the team, and «Mi perfil» asks for them only then.

**What counts as a recent sign-in** is what the account provider signs, not that somebody came back from it. The portal
asks for the password again (`prompt=login` and `max_age`) and reads `auth_time` in the ID token: the moment the person
proved who they are. It counts only if it is later than the start of that same request, with 60 seconds of margin between
the two clocks. A provider that does not send `auth_time`, or that lets the person through without asking, leaves them
signed in as always and unable to create a token.

## On the laptop

The kit reads real data through a small server of its own (`devkit/simulator/real.mjs`):

- It listens only on `127.0.0.1` and refuses a request whose `Host` is not the local address with its port, or whose
  `Origin`, if there is one, is not that same page.
- It passes on only the reads of the tool's manifest, only to the address of the installation, and never follows a
  redirect.
- It takes the token from `OIKSYS_TOKEN` or from `~/.config/oiksys/token`, a file of the person with mode 600. It never
  writes it down nor gives it to the tool.
- It does not save the answers, and its bar says that the data is real and shows the first characters of the token.
- `devkit comprobar` fails if a file of the tool contains `oks_pat_`.
