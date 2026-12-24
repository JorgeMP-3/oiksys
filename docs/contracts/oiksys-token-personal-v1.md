# `oiksys.personal-token.v1` · personal read-only token for team tools

> **Status:** built in the BFF, behind `OIKSYS_BFF_TOKEN_PERSONAL` (off by default). It extends
> [`oiksys.identity.v1`](oiksys-identity-v1.md).

## What it is for

A person building a tool on their own computer can, if they want, see it with **their real data** instead of the
simulator's invented data. The tool then reads OikSys with a token that this person creates for themselves: it gives
exactly the reads of the team catalogue that this person may make today, for a few hours, and nothing else.

It does not give anything a person cannot already see in the portal. What it changes is **where the data ends up**:
on a laptop. That is why it is short-lived, read-only, limited to the team catalogue, audited and revocable.

## Rules

| Rule | Value |
|---|---|
| Who can create one | A team person (`member_type: team`), for themselves only, from their account page in the portal, after signing in again in the last 15 minutes. Guests never. Nobody creates a token for someone else |
| Format | `oks_pat_` followed by 32 random bytes in base64url. Shown once at creation. The BFF keeps only its SHA-256, its first 12 characters for display, the person, the creation and expiry times and the optional scope |
| Lifetime | 8 hours by default, 24 hours at most. No renewal: when it expires, the person creates another one |
| How many | Three active per person at most |
| What it opens | Only reads of capabilities that are in the team part of the catalogue at that moment (`oiksys-capacidades.v1` §6: read, `acceso` `persona` or `propio`, `estable`, without personal data), through the BFF route below. Optionally narrowed at creation to a list of (`id`, `version`) pairs |
| What it never opens | Any route but `/api/kit/v1/capacidades/<id>/<version>`: actions, administration (`/api/admin/*`), `/internal/*`, service routes, the MCP, the portal pages, `/m/*`, the APIs of full modules (`/api/m/*`), the token management routes themselves, and any capability outside the team catalogue |
| Permissions | It carries none. Each request is evaluated with **the person's permissions at that moment**, as if they were reading in the portal. A permission withdrawn, a person disabled or a client hidden stops showing at once |
| Revocation | The person can revoke any of their tokens; an administrator (`can_manage_roles`) can revoke anyone's, in Administración. Checked on every request, without cache: a revoked token stops working on the next request |
| Rate | 60 requests per minute per token; above that, 429 |
| Audit | Creation, revocation and every use (token prefix, person, capability, status, time; never the body) are recorded by the BFF. The person sees their own; administrators see everyone's |

## How a request travels: the BFF reads on the token's behalf

The token never goes to a module, and it never borrows a browser session. **The BFF is the only door:**

```text
GET https://oiksys.example/api/kit/v1/capacidades/<id>/<version>?<params>
Authorization: Bearer oks_pat_…
```

1. **The token.** On every request the BFF looks it up by its hash, without cache: it must exist, not be expired or
   revoked, belong to an active team person, and allow `<id>` in its scope and its rate. Otherwise 401 (unknown,
   expired or revoked token) or 403 (capability outside the team catalogue or the token's scope), with the common error
   body. A token is never valid in a cookie, a query string or another header, and `/api/kit/v1/*` accepts nothing but
   a token: a browser session there is 401.
2. **The read.** `<version>` is the major version as a number (`^[1-9][0-9]{0,3}$`), a path segment of its own and
   never a parameter, because the catalogue may hold `id` 1 and 2 at the same time. The exact pair (`<id>`,
   `<version>`) must be in the team part of the catalogue snapshot the BFF serves, and in the token's scope if it has
   one; there is no default version and no fallback to another. `<params>` follow exactly
   the caja's rules for a read (path parameters as single segments, only declared query parameters, the built path
   normalised and matched against the catalogue template). The BFF builds the owner's public route itself; neither the
   caller nor anything in a response chooses a URL.
3. **A module capability.** The BFF calls the owner's public route through the proxy's internal listener, `GET` only
   and without following redirects, with an `oiksys.identity.v1` assertion it signs for the owner's audience. That
   assertion is **bound to the token, not to a session**: its snapshot row records the token ID instead of a session
   ID, lasts at most 15 s and never beyond the token's expiry, and carries the additive claim
   `canal: "token_personal"`. `GET /internal/identity/v1/me` for it checks again that the token is still active and its
   person still active; a revoked or expired token makes `/me` answer 401. The owner checks permissions as always.
4. **A BFF capability** (such as the self-reads `bff.my-tools` or `bff.my-permissions`). The BFF serves it itself for
   the token's person, after the same checks of step 1 and 2, with the same rate and audit.
5. The answer goes back as the owner gave it (status, `{"error": {"code"}}` or JSON up to 4 MiB), with
   `Cache-Control: private, no-store`. A 3xx from the owner is `502 respuesta_invalida`.

**Clients in a token-bound snapshot.** Plane projects can only be read with a browser session, which a token never
has. So, in every assertion bound to a token, `clients` is always `[]` (never Plane UUIDs) and `clientes` is computed
from the panel and the client registry for the audience's application, as state `1` of the identity transition
(oiksys-app#883), whatever `OIKSYS_BFF_CLIENTES_PANEL` says. If the panel or the registry cannot be read, the answer
is 503, never an assumed list. **Activation prerequisite:** the token's flag is switched on only when
`OIKSYS_BFF_CLIENTES_PANEL` is `1` in that installation and every owner of a team-catalogue capability authorizes with
`clientes` (cut 2 of #883). Until then, an owner that looks only at `clients` denies, which fails closed. The same holds for
the classification of the person: without a session, whether someone is still team can only come from the BFF's own
classification, so `OIKSYS_BFF_MIEMBRO_LOCAL` must also be `1`. If the token's flag is on and either of the two flags
is not `1`, creating and using a token answer `503 token_no_disponible`; they never fall back to the last observation
from Plane. The BFF's own reads (`bff.*`) do not depend on the panel.

**How fast a change shows.** Permissions are evaluated each time an assertion is signed, so a permission withdrawn or a
client hidden shows within 15 s at most. A revoked or expired token, or a disabled person, gets no new read from the
next request on: step 1 fails at once, and `/me` refuses any assertion already signed for that token.

This is the only exception to «no se habilita un bypass para tokens de lectura/MCP» of `oiksys.identity.v1`, and only
for this route and scope. The building PR must prove, with synthetic data: a module read and a BFF self-read with no
browser session at all; revocation stopping the next read and `/me`; two different token owners each getting only what
they may read; a capability outside the scope or the catalogue refused; with `id` 1 and 2 in the catalogue, each
version reaching its own route and an absent version refused; a redirect from the owner never followed.

## On the laptop

The kit's simulator, in real mode, is a small local broker: the tool's interface asks it, and it asks
`/api/kit/v1/capacidades/<id>/<version>` with the version its manifest declares, and the token. It reads real data on behalf of whoever reaches it, so:

- It listens **only on loopback** (`127.0.0.1` or `::1`), whatever the configuration says, and refuses a request whose
  `Host` is not `localhost` or the loopback address with its own port, or whose `Origin`, when present, is not its own
  interface's origin. Cross-origin requests get no CORS headers.
- It forwards only reads of the capabilities in the tool's manifest, only to the fixed origin `https://oiksys.example`,
  never to a URL from a request, and never follows a redirect with the token.
- The token is read from the environment (`OIKSYS_TOKEN`) or from a file only its owner can read
  (`~/.config/oiksys/token`, mode 600), never from the tool's folder. It is never logged and never returned to the
  interface.
- It does not write responses to disk. The tests never use real mode: tests, examples and screenshots keep only
  invented data.
- Its bar says clearly that the data is real and that it is read with the permissions of whoever created the token,
  showing the token's 12-character prefix as the account page shows it. It shows no name: no team read returns one.
- `devkit comprobar` fails if any file of the tool contains `oks_pat_`.
- The kit's tests prove, with a synthetic upstream, that a request from another host or origin, or for a capability
  outside the manifest, is refused before anything is forwarded.

## Switching it on

Behind a BFF flag, off by default. Rolling back is switching the flag off: every token stops working at once.
