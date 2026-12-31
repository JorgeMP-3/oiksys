# `oiksys-mcp-connect.v1`: how an agent connects for a person

A person connects their own agent (Claude, ChatGPT) to the connector. The portal says who they are, the connector asks
what the agent may do, and each application checks the person's own permissions. The consent is a ceiling for one
connection. It grants nothing that the panel denies.

`PORTAL` is `installation.origin`. `CONNECTOR` is the origin of `mcpUrl`. The [standalone connector](../../deploy/server/connector.yaml)
uses `OIKSYS_MCP_PRINCIPAL=person`, `PLANE_MCP_CONNECT_ENABLED` and `PLANE_MCP_CONSENT_AREAS_V2_ENABLED`.
The portal opens `/auth/mcp/connect` with `OIKSYS_MCP_CONNECT`. With consent disabled an agent cannot connect.
Only the portal and Issues have first-party OAuth exchanges. A client cannot select them by name, scope or redirect.
The OAuth scope named `plane` survives for interoperability and grants no direct access to Plane.

## 1. From the portal's session to the connector

1. The connector checks the OAuth request (client, redirect, PKCE), stores it and makes an opaque `request` of 256 bits
   that lasts 15 minutes at most. It ties it to its own cookie, `__Host-mcp-connect`: `Secure`, `HttpOnly`,
   `SameSite=Lax`, `Path=/`, without `Domain`. The client's `state` and the PKCE verifier never go in the address.
   A redirect or a `client_id` whose host is not written in plain letters, digits, dots and hyphens is refused: a browser
   can read it as another host. An international name goes as `xn--…`.
   When the client or its redirect cannot be trusted there is nowhere to send the person back to: the connector answers
   400 with a page that says why, in Spanish and with the styles of the consent page.
2. The browser goes to `PORTAL/auth/mcp/connect?request=<request>`. The portal uses its own session, or asks the person
   to sign in and comes back. It takes no return address, identity, role or permission from the request.
3. The portal signs an assertion and redirects only to `CONNECTOR/oauth/connect/receive#assertion=<JWT>`. The fragment
   does not reach servers or `Referer`; the page removes it from the history and posts it to its own origin. Answers
   carry `Cache-Control: no-store` and `Referrer-Policy: no-referrer`, except this page, whose policy is `same-origin`:
   with `no-referrer` a browser sends `Origin: null` with the form, which point 5 refuses. Without JavaScript it stops
   there.
4. The connector checks the signature, the key, every claim, the cookie and that `request` is this one, still open. The
   `jti` is used once, also with several instances and after a restart. If anything fails there is no consent.
   With `OIKSYS_MCP_PRINCIPAL=person` it also asks the portal, here and again when the person accepts, who they are and
   what they may do: a guest, or somebody without `mcp · leer` ([`oiksys.permisos.v1`](oiksys-permisos-v1.md)), gets 403,
   and an answer that does not come is 503. **An access that ended since the assertion was signed connects nothing:** if
   `agents_generation` is not the current one of the person, it is 400 here and again when they accept, also if they are
   active again. If it ends after that last check, the connection keeps the generation that was signed, and it is over
   before its first token ([`oiksys.agent-connections.v1`](oiksys-agent-connections-v1.md#the-generation-of-a-person)).
   The page receives `marca` (the name of the company), `person`, `client_name`, `client_host`, `verified`, `redirect_host`,
   `areas` and `csrf`. `person` is the name of whose account the agent enters with, and the page says it first: on a
   shared computer it is whoever left the portal open. It is `null` where the connector does not ask who they are
   (`OIKSYS_MCP_PRINCIPAL=plane`), and then the page says that it is the account open in this browser. **Anybody can
   register a program with any name,** also one that comes back to this device, whose name is shown as it gives it. So the
   page always says two things apart:

   - **Where the access goes:** `redirect_host`, the host of the redirect already checked, or «this device» if it is a
     loopback. Also for a verified program, which can come back to another site or to this device.
   - **Who the program says it is, and whether that is verified:**

   | `verified` | `client_host` | What the page says |
   |---|---|---|
   | `true` | The host of the client's metadata document, which backs it | That it is verified, and the host. If the access goes to this device, that the site is verified but not which program here is asking |
   | `false` | The same as `redirect_host` | That nobody has verified the program, as a warning |
5. The person chooses and accepts or cancels. The POST needs the CSRF token of this request and the exact `Origin`.
   Cancelling returns `access_denied` to the client through the redirect already checked.

### Space for new connections

The connector shares these limits across all addresses and workers of its SQLite database. It checks space and writes
the row under the same writer lock. The hourly limits per address (by default 2,000 registrations and 5,000 starts) still apply.

| Before a person approves | Places | Maximum stored per row |
|---|---:|---:|
| Programs without a connection, including metadata documents where enabled | 512 | 24 KiB |
| Authorization requests, including used requests until expiry | 1,024 | 16 KiB |
| Hourly address counters, including invalid registrations | 2,048 per endpoint | 128 bytes |

This bounds the public data at 28.5 MiB (29.89 MB rounded up), counting UTF-8 bytes after JSON escaping and reserving
space for fixed fields. With the installed 4 KiB SQLite pages, even allowing a leaf and a branch page per row and per
primary key, plus up to six overflow pages per program, two for its key and four per request, the live pages fit in
128 MiB (134.22 MB). This allowance excludes connected programs, authenticated data, old free pages SQLite reuses
and the transient write-ahead log. A larger database from before the update keeps its free space for reuse.

The connector sweeps on startup and each minute, even without new visits. An upgrade backlog drains in batches of
128 requests and 128 programs at a time. It removes expired requests and their short-lived consent state. A program
without a connection normally lasts 30 days. When a new registration needs a place, the oldest unused registration
more than an hour old makes room. On upgrade the same rule applies to any excess over 512. An open request protects
its program for the full 15 minutes. A connection keeps its program, including on upgrade. If a program tries an
identifier the connector no longer knows, the page asks the person to remove the connection in their assistant and
add it again.

At capacity, a new registration gets 503 with `temporarily_unavailable` and an explanation in Spanish. A new
authorization gets a Spanish 503 page without a redirect. The person can finish an open consent. Code exchange,
token renewal and connected agents use none of these places.

### Assertion

`RS256`, `typ=oiksys.mcp-connect.v1+jwt`, and a `kid` among the portal's public keys, installed as a file
(`PLANE_MCP_CONNECT_BFF_KEYS_FILE`; one or two, to rotate them). Keys named by the request itself are never followed.

| Claim | Value |
|---|---|
| `iss` | `PORTAL` |
| `aud` | `oiksys-mcp-connect` |
| `sub` | UUID of the OikSys person, not of Plane |
| `agents_generation` | UUID: the generation of that person when the portal checked their session. If their access ends before the portal signs, it signs nothing |
| `request` | The pending request |
| `jti` | Random UUID |
| `iat`, `nbf`, `exp` | Whole seconds, `nbf=iat`, 60 s at most, without leeway |

These and no others: one that is missing or left over is refused. The portal and the connector of an installation come from
the same release. While one of them is still the previous one, nobody can connect an agent and nothing else changes.

### Areas

`anuncios`, `crm`, `tableros`, `context` and `mcp`, each `none`, `read` or `write`, plus one box for deleting that only
counts in areas with `write`. `context` is [what is known of a client](oiksys-context-v1.md#what-the-agent-gets). Its `write` changes no text: it
lets the agent [prepare questions for another area and draft answers](oiksys-requests-v1.md#the-consent), and [propose what is worth knowing of a client](oiksys-proposed-texts-v1.md#what-the-agent-gets). A person sends, approves or keeps each one, and nothing in it can be deleted.
**Only what the company has is offered:** `areas` names them, and one that is not there, or
deleting where nothing can be deleted, is refused. In a company without applications those are `context` and `mcp`, both with `write`. There is
nothing to choose, and the page says what the agent can do and what it cannot.

**A connection keeps what was accepted.** One from before an area existed, or its `write`, does not have it, and what needs it answers so, with
where to connect the agent again.

On each call the connector checks the ceiling, the `mcp` permission and the permission of
the app and the client in `oiksys.permisos.v1`; the API that answers checks its own again. Missing identity or permissions deny access. A cut in the panel applies at once, without reconnecting.

Agent sign-in is independent of the person's Plane link. A submitted `plane` choice other than `none` is rejected.
The six-field connection format still carries `plane: none` for compatibility. `whoami` uses the OikSys profile.
[Application reads](oiksys-app-reads-v1.md) require their own grant for each connection in «Mi perfil».
[Lists of changes](oiksys-proposals-v1.md) also need `mcp` write, edit permission and their own grant. Each change waits for the person in Inicio.

## 2. Connector and portal: what was accepted

Consent is stored in the connector, with the OikSys person and their agents generation. Only a portal assertion can
start it. A new connection gets no native token or link generation. A previous connection with an old credential
delivery record is refused. The connector keeps records and can still revoke old credentials when a connection ends.

The old receipt protocol is retained only to settle old records. With `OIKSYS_MCP_CONSENT_BINDING` a new assertion
records `no_binding` even for a linked account. Under `/internal/mcp-connect/v1/` the internal proxy and the
`mcp-connect-consent` service scope are required for receipts, status, cancellation, revocation and acknowledgment.
`plane-proof` always returns 404. There is no signing method, credential issue, renewal or automatic delivery worker.
For an old installation the operator rollback command retains only DELETE on the credential service, with the
original TLS and authentication checks. The flags for that command cannot enable agent access.

## 3. Installed applications

Direct Plane tools, including workspace and issue lists, ClickUp imports into Plane, delegated reads and the bot
account, have been retired. A cached tool name, action record or a previous consent cannot reactivate one. For
tasks the portal calls Tareas and only [the way out](oiksys-way-out-v1.md) uses the person's key.
Calling a retired tool on a current connection returns an error explaining its removal and asking the agent
to refresh its tools and use `list_app_reads` for tasks. The error grants no access and makes no lookup.
The portal's separate first-party browser sign-in and Issues identity service keep their own exchanges.

## A renewal whose answer was lost

The connector rotates a renewal at every use. A local program can recover the last **answer** twice, strictly
less than 60 seconds after the original rotation. This is only for a person's dynamically registered device
client (loopback callback), the same client ID, connection, account version, source address seen by the connector,
resource and grant. First-party and remote clients keep strict reuse detection. A wrong client gets nothing.

On a public installation the address is the direct peer supplied by the deployment proxy. On a
[private installation](../install.md#private-access-through-tailscale-serve) the shared address of Serve
is never used for recovery. Caddy keeps the sign-in proxy's host-side check and copies the single
Tailscale device address to `X-Oiksys-Device` after stripping inbound internal headers. The connector is
private to the proxy and portal. On a configured `*.ts.net` origin it requires a single IPv4 or IPv6
address in the Tailscale ranges. Missing, invalid or ambiguous addresses, including an old proxy without
the field, leave strict rotation in place. A change of address between attempts ends recovery.
Registration and authorization limits still use their original counters.

The original response and a late copy contain the **same pair**. Both work until the next rotation. The expiry
times stay fixed and `expires_in` gives the remaining seconds. If the access alone has already expired, this
is zero and the recovered renewal still works. No chain forks. If a pair was shared this way,
renewing it also retires its access token. **Two consecutive rotations can never both be recovered.** After a
recovery the shared renewal can be used once. Any repeat of that next rotation ends the connection immediately,
even five seconds later, and even if the previous recovery was months ago. One clean rotation restores eligibility
for a later lost answer. Two consecutive lost answers therefore require a new consent. A previous generation
can never recover a later one. Repeating outside the bound, from another address or after another rotation
ends the connection as before. No recovery after a cut,
loss of access, expiry or change of generation. An unavailable portal still means 503.

This is a deliberate exception to strict reuse detection in [RFC 9700 §4.14](https://www.rfc-editor.org/rfc/rfc9700.html#section-4.14).
**A stolen bearer presented under the same conditions during the minute is indistinguishable from a retry.**
The address is an extra restriction, not proof of identity. Multiple devices can share an address. The connector
reconstructs the pair using HMAC-SHA256 with separate labels, the server secret, the original presented value,
connection ID, peer and a fresh random rotation ID. This public ID is replaced at the next rotation. Issuing
again from a pre-rotation backup yields a different pair. Neither the old nor the new value is stored. The
database only has token fingerprints. Both wall time and elapsed time must be within the minute. A clock
moving before the rotation, a change of server secret or an unavailable device address can require reconnecting.
The SQLite writer lock covers rotation, repeat limits and the audit. Rolling back leaves the new tables unused.

For 30 days the connector records each such repeat on a live connection in `renewalaudit`. An installation
operator can read the following in the connector's SQLite database. Match the connection ID with the agent in
Administration. `repeated` recovered an answer and `ended` cut the connection. Attempt and delay are null when
it was not the most recent rotation. No token, hash, address or contents of a call enter this record.

```sql
SELECT datetime(at, 'unixepoch') AS utc, connection_id, result, seconds_after, attempt
FROM renewalaudit ORDER BY at DESC, attempt DESC;
```

## Claude Desktop

The [download](oiksys-agent-connections-v1.md#between-the-browser-and-the-portal) is a private, unsigned
[MCP bundle](https://claude.com/docs/connectors/building/mcpb). The portal image builds the Node bridge once.
The portal adds the current company name, the installation's HTTPS `mcpUrl` and a random installation ID per
download. The ID carries no identity or access, is never sent back and needs no write in the extension folder.
The name of the extension and its local storage are scoped to the configured address, never the request host.

On the same OS account and address, installing a new download first revokes the previous connection at
`/oauth/revoke`, even when upgrading from a file without an installation ID. If this fails it stops and keeps
the old data only for another attempt to revoke. Then it asks for new consent. Reopening the **same file**
on that account can still use the same grant. Removing the extension alone does not run the bridge. Use a
personal OS account and end the connection in Mi perfil before removing the extension or sharing the computer.

The bridge uses the [SDK](https://github.com/modelcontextprotocol/typescript-sdk) for stdio. It exposes the connector's
tools only, via stateless [Streamable HTTP](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)
with JSON responses. While connecting, or on failure, `connection_status` explains what to do. Once the person
answers, `notifications/tools/list_changed` asks Desktop to read the tools again. The bridge checks `whoami`
before confirming a new connection and when asked for its local status. Both the browser confirmation and
the status name the connected person. A tool advertised under this name by the connector takes precedence.
No call is queued across consent.
Each connection still needs its own [permission for Inicio](oiksys-agent-home-v1.md) and each application.

The bridge registers a public client at `/oauth/register`, opens `/oauth/authorize` in the default browser and exchanges
the code at `/oauth/token`, all at the configured origin. No redirects on service calls. It uses S256 PKCE, a random
state, the exact issuer and a temporary `http://127.0.0.1:<port>/callback` (three minutes). Only a local HTML
file path appears in browser launcher arguments. The file redirects to the consent URL with no referrer.
Before writing the URL the bridge removes inherited ACLs on Mac and sets a protected access list granting
only the current account on Windows. The bridge removes the page on completion, timeout, normal exit or next
start after a crash. It closes the listener when answered, timed out or stopped. HTTP requests time out after
20 seconds. Only an explicit MCP 401 can trigger
one renewal and retry. A lost answer to a tool call is never retried automatically.

Only the installation ID, client ID and rotating refresh token persist, at `~/.oiksys-<sha256 of mcpUrl>/connection`,
replaced by rename. The bridge reserves a UDP port on loopback per OS home and address for exclusive use.
It sends nothing and the OS releases it on exit. An occupied port prevents startup. No PID file is needed.
Malformed data starts consent again. Failure to start the Windows helper preserves both a saved connection
and any unfinished save. A failed save after issue triggers best-effort revocation.
On Mac the directory is 0700 and file 0600. On Windows,
[DPAPI CurrentUser](https://learn.microsoft.com/en-us/dotnet/api/system.security.cryptography.dataprotectionscope)
protects the bytes through fixed Windows PowerShell code and private pipes. Only use a personal OS account.
The portal cut is immediate. An offline computer cannot erase a file remotely. On the next call or launch,
`invalid_grant` or `invalid_client` clears the local copy. Reopening after that starts a fresh consent.
Temporary failures keep it. From version 1.0.2 the bridge retries a lost renewal response once. Outside the
[recovery interval](#a-renewal-whose-answer-was-lost) the person may have to connect again.

Rehearse on an isolated Linux test machine with Docker and the root frozen dependencies. Run `mcp/build.sh`, then
`node --test test-support/claude-desktop.mjs`. The test uses loopback, a temporary certificate, the real connector
image and portal, a stand-in for the OS browser opener and a stdio client. It cannot verify Desktop's installation UI.

## Never in a log or an answer

Assertions, proofs, receipts, cookies, OAuth codes, tokens, or whether someone else's connection exists.
