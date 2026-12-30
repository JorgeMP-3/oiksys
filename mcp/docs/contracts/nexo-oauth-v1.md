# `nexo-oauth-v1`: the portal's sign-in through the connector

> Retained for old installations. [v2](nexo-oauth-v2.md) retires the approval scope and write on 30 December 2026.

The portal is a first-party client of the connector's OAuth server. It gets an opaque credential to read Plane as the
person who signed in. Agents (MCP clients) keep their own consent and resource; neither credential works for the other.

Addresses come from the installation (`site.json`): below, `PORTAL` is `installation.origin` and `CONNECTOR` is the
origin of `mcpUrl`. With the example they are `https://oiksys.example` and `https://mcp.oiksys.example`.

## Client

- Fixed `client_id=nexo`, confidential (`client_secret_basic`), PKCE S256 required. It cannot be registered with DCR or
  CIMD: a client that copies its name or callback gets the ordinary consent, not this profile.
- The secret (32 characters or more) is a file on each side: `PLANE_MCP_NEXO_CLIENT_SECRET_FILE` here and
  `OIKSYS_OAUTH_CLIENT_SECRET_FILE` in the portal. Without it the profile is off.
- Exact callback: `PORTAL/auth/callback`. For tests, `PLANE_MCP_NEXO_LOOPBACK_REDIRECT_URI` admits one exact loopback
  callback, for example `http://127.0.0.1:8787/auth/callback`. No wildcards and no variable port.
- There is no consent screen: it uses the person's Plane session, or goes through Plane's sign-in.
- Only `authorize` is public. Token, revocation and reads use the internal origin `http://plane-mcp:8000`, without
  redirects. The issuer and the resource keep their public values there too.

## Sign in

`GET CONNECTOR/oauth/authorize` with `response_type=code`, `client_id=nexo`, `redirect_uri`, `code_challenge`,
`code_challenge_method=S256`, `state`, `scope=nexo offline_access` and `resource=CONNECTOR/nexo`. It returns `code`,
`state` and `iss`, or an OAuth error with `state` and `iss`. The portal checks `state` and that `iss` is `CONNECTOR`.

`POST http://plane-mcp:8000/oauth/token`, form-encoded, with `Authorization: Basic`:

- code: `grant_type=authorization_code`, `code`, `code_verifier`, the same `redirect_uri` and `resource`;
- refresh: `grant_type=refresh_token`, `refresh_token` and the same `resource`.

Success: `access_token`, `token_type=Bearer`, `expires_in`, `refresh_token`, `scope=nexo`. Tokens are opaque and never
reach the browser. By default access lasts 3600 s and refresh 90 days; use `expires_in`.

- A code lasts 300 s and works once. Refresh rotates every time: store the new pair atomically and refresh one at a
  time for each session. A used code or a rotated refresh token that comes back revokes the connection.
- Never retry an exchange or a refresh whose answer was lost: sign in again.
- Each exchange and refresh checks the native credential in Plane. A revocation there cuts reads and refresh.

`POST http://plane-mcp:8000/oauth/revoke`, same Basic, with `token` (better the refresh one). It revokes the whole
connection. An unknown token answers 200 `{}`; if Plane's revocation is pending, 503, and it can be retried. Leaving
the portal does not close the Plane session.

## Errors

- OAuth: `{"error", "error_description"}` with 400 `invalid_grant`, `invalid_target`, `invalid_scope`,
  `invalid_request` or `unsupported_grant_type`; 401 `invalid_client`; 429; 503 `server_error`.
- Reads: [`nexo-sections-v1`](nexo-sections-v1.md).
- The connector waits 15 s for Plane; the portal, 20 s for the connector.

## Approving formats

Off by default. The portal and the connector read `OIKSYS_FORMAT_APPROVALS_ENABLED` (this exact name, without the
`PLANE_MCP_` prefix); Plane reads `NEXO_FORMAT_APPROVALS_ENABLED`, which in the other two is the old name and works for
one version. While off, `nexo.approve` is neither announced nor issued and the POST answers 404 `not_found`.

When on, only the `nexo` client may ask for `scope=nexo nexo.approve offline_access`. A refresh keeps the scope it was
granted, neither more nor less; to change it, authorize again. Earlier credentials do not gain it.

`POST http://plane-mcp:8000/nexo/estudio/format-approvals/`, with the final slash and the bearer. A bearer with only
`nexo` gets 403 `insufficient_scope` before Plane is called.

```json
{
  "workspace": "ejemplo",
  "request_id": "55555555-5555-4555-8555-555555555555",
  "items": [{
    "project_id": "22222222-2222-4222-8222-222222222222",
    "work_item_id": "33333333-3333-4333-8333-333333333333",
    "execution_id": "44444444-4444-4444-8444-444444444444",
    "expected_review_version": 0,
    "expected_issue_revision": "2026-10-21T00:00:00Z",
    "artifact_sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  }]
}
```

No query and no extra fields. Canonical UUIDs, a version from 0 to 2147483647, a revision of up to 80 characters, a
lower-case SHA-256, 1 to 20 items without a repeated `execution_id`, and at most 12288 bytes. The body never carries an
identity: the connector adds the person's own credential when it calls Plane, once.

Success is 200, in the same order, and each item stands on its own:

```json
{"schema_version": "nexo-format-approvals.v1", "request_id": "55555555-5555-4555-8555-555555555555",
 "results": [{"execution_id": "44444444-4444-4444-8444-444444444444", "status": "approved", "review_version": 1}]}
```

A failed item has `status="failed"` and `error: {code, status}`; it is not a creative rejection. Repeating the same
`request_id` returns the present state and does not approve twice. Errors of the whole request: 400 `invalid_request`,
401 `invalid_token` (it revokes the connection), 403 `insufficient_scope`, 404 `not_found`, 405 `method_not_allowed`,
429 `rate_limited` and 503 `section_unavailable`. The connector never retries this POST, not even after a timeout.
