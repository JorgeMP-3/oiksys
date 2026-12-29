# `oiksys-mcp-connect.v1`: how an agent connects for a person

A person connects their own agent (Claude, ChatGPT) to the connector. The portal says who they are, the connector asks
what the agent may do, and Plane gives a native token for that person. **The consent is a ceiling for one connection:
it grants nothing that the panel denies.**

`PORTAL`, `CONNECTOR` and `PLANE` are `installation.origin`, the origin of `mcpUrl` and `plane` in `site.json`.

Everything here is off by default. With it off, connecting goes through Plane's sign-in, as before.

| Side | Setting | Opens |
|---|---|---|
| Connector | `PLANE_MCP_CONNECT_ENABLED` | The consent screen of section 1 |
| Connector | `PLANE_MCP_CONSENT_AREAS_V2_ENABLED` | The areas of the consent as a ceiling on each call |
| Connector | `PLANE_MCP_PLANE_CREDENTIAL_CLIENT_ENABLED`, `PLANE_MCP_CONNECT_OUTBOX_ENABLED` | Sections 2 and 3 |
| Portal | `OIKSYS_MCP_CONNECT` | `/auth/mcp/connect` |
| Portal | `OIKSYS_MCP_CONSENT_BINDING` | The routes of section 2 |
| Plane | `MCP_CREDENTIAL_ENABLED` | The routes of section 3 |

Open them in this order: Plane, the portal, the connector.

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

`plane`, `anuncios`, `crm`, `tableros`, `context` and `mcp`, each `none`, `read` or `write`, plus one box for deleting that only
counts in areas with `write`. `context` is [what is known of a client](oiksys-context-v1.md#what-the-agent-gets). Its `write` changes no text: it
lets the agent [prepare questions for another area and draft answers](oiksys-requests-v1.md#the-consent), which a person sends and approves, and nothing in it can be deleted.
**Only what the company has is offered:** `areas` names them, and one that is not there, or
deleting where nothing can be deleted, is refused. In a company without applications those are `context` and `mcp`, both with `write`. There is
nothing to choose, and the page says what the agent can do and what it cannot.

**A connection keeps what was accepted.** One from before an area existed, or its `write`, does not have it, and what needs it answers so, with
where to connect the agent again.

On each call the connector checks the ceiling, the `mcp` permission and the permission of
the app and the client in `oiksys.permisos.v1`; the API that answers checks its own again. If identity, the link or the
panel is missing, it is denied. A cut in the panel applies at once, without reconnecting.

A person without a link to Plane can connect, with the `plane` area as `none` and without a Plane token.

## 2. Connector and portal: what was accepted

Internal listener only, `POST`, JSON, no query, 9 KiB at most, no repeated or extra keys, `Cache-Control: no-store`.
The caller is the connector's service principal, with the scope `mcp-connect-consent`, which nobody else has.

Before signing the assertion, the portal stores who made the `request`: person, link to Plane with its generation,
workspace and deadline. The connector never says who the person is: it only names the request.

| Route, under `/internal/mcp-connect/v1/` | Body | Answer |
|---|---|---|
| `consent-receipts` | `{"receipt": "<JWT>"}` | `{"status": "accepted"}` |
| `authorization-complete` | `{"receipt": "<JWT>"}` | Completion stored |
| `consent-status` | `{"request", "connection_id", "receipt_id"}` | `{"status": "accepted"\|"pending"\|"terminal"}` |
| `plane-proof` | `{"request", "connection_id"}` | `{"proof": "<JWT>"}` |
| `request-cancel` | `{"request"}` | `{"status": "no_binding"\|"revoked"}` |
| `revoke` | `{"request", "connection_id"}` | `{"status": "terminal"}` |
| `revocation-ack` | `{"connection_id", "revocation_id", "plane_ack_at", "ack_summary"}` | `{"status": "acknowledged"}` |

**Receipts.** `RS256`, `typ=oiksys.mcp-consent-receipt.v1+jwt`, `iss=CONNECTOR`, `aud=oiksys-bff-mcp-consent`, 300 s at
most. Both carry `receipt_id`, `request`, `connection_id`, `decision`, `accepted_at`, `iat` and `exp`. The accepted one
adds `consent_version` and `consent_hash`; the completed one, `completed_at`. The hash is the SHA-256 of
`{"areas":{…six areas…},"consent_version":"…"}`, with sorted keys, no spaces and no final newline, where each area is
`{"allow_delete":bool,"level":"none|read|write"}`.

**Nothing is lost and nothing comes back to life:**

- The connector stores each decision and its message in the same transaction and retries, also after a restart, until
  it has an answer. It keeps `receipt_id` and may sign again with new times. Sending the same thing twice gives the same
  answer; changing any field is `409 receipt_conflict`.
- A connection counts as made only when the connector stores `authorization_completed`, before its deadline and with
  the Plane token already kept. If cancelling or expiring wins, it is over, and a late answer changes nothing.
- `request-cancel` closes a request that never had a connection. If it had one, `409 binding_present`: use `revoke`.
  After it is closed, a late `revoke` gets `409 request_finalized`, which is not a confirmation from Plane.
- Revoking, a person who leaves and a changed link are final. The portal gives no more proofs from that moment, and
  the revocation stays pending until Plane confirms it and `revocation-ack` records it. `ack_summary` is the SHA-256 of
  `{"schema":"oiksys-plane-mcp-credential.v1","status":"revoked"}`.
- An outage or an unknown record is 503. It never means «it did not exist».

Errors, `{"error": {"code": "…"}}`: 400 `invalid_request`, 401 `invalid_service`, 403 `scope_forbidden`, 404 `not_found`
(off, or not internal), 409 `receipt_conflict` and 503 `unavailable`. The other two 409 have another form, on which the
connector relies: `{"error": "binding_present"}` and `{"error": "request_finalized"}`. None repeats what was sent.

## 3. Connector and Plane: the person's token

The connector calls `PLANE_MCP_PLANE_CREDENTIAL_URL`, over TLS with the installation's own authority, with
`X-Service-Principal: oiksys-mcp-credential` and `X-Service-Token`. That principal can do only this, in one workspace.
JSON, no query, 4 KiB at most.

**Proof.** Signed by the portal, new on each attempt, and never seen by the agent or the browser: `RS256`,
`typ=oiksys.plane-mcp-credential.v1+jwt`, `iss=PORTAL`, `aud=oiksys-plane-mcp-credential`, 60 s at most, with `sub`,
`request`, `connection_id`, `workspace_slug`, `link_issuer`, `link_subject`, `plane_user_id`, `link_id`, `jti`, `iat`,
`nbf` and `exp`, and nothing else. `link_id` is Plane's own row for that link: deleting it and making it again gives
another one, and the old consent stops working. Plane checks its own link, the person and the membership again.

| Route, under `/api/v1/workspaces/<slug>/mcp-credentials/` | Body | Answer |
|---|---|---|
| `POST` | `{"proof"}` | 201 `created` or 200 `reused` |
| `POST`, to renew | `{"proof", "renewal_id", "expected_token_id"}` | 200 `renewed` |
| `POST status/` | `{"proof"}`, or with `renewal_id` | State, never the token |
| `DELETE by-connection/<connection_id>/`, `DELETE <token_id>/` | empty | 200 `revoked`, also if it was already |

The answer that issues is `{"schema": "oiksys-plane-mcp-credential.v1", "status", "connection_id", "token_id",
"plane_user_id", "token", "expired_at"}`. A connection has one active token at most, for 30 days. The connector
encrypts it and never gives it to the agent.

- To renew, `renewal_id` and `expected_token_id` are stored first. Repeating the same ones returns the same token while
  it is current. An expired token can be renewed; a revoked one cannot: the person connects again.
- If the link changes or the person leaves the workspace, Plane revokes only the tokens made here, not the person's own.

Errors, `{"schema", "error"}`: 400 `invalid_request`; 401 `service_unauthenticated`, `invalid_proof`;
403 `service_unauthorized`; 409 `proof_replayed`, `link_changed`, `connection_conflict`, `operation_terminal`;
503 `unavailable`. Off, 404.

## Never in a log or an answer

Assertions, proofs, receipts, cookies, OAuth codes, tokens, or whether someone else's connection exists.
