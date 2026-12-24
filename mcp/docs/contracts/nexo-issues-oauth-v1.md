# `nexo-issues-oauth-v1`: the identity of a person for Issues

An addition to [`nexo-oauth-v1`](nexo-oauth-v1.md) for the portal's Issues section: a second fixed client that only
learns who the person is. It shares no resource, scope, credential or session with `nexo`.

| Field | Value |
| --- | --- |
| Confidential client | `nexo-issues`; not through DCR or CIMD |
| Issuer | `CONNECTOR` |
| Authorize, in the browser | `CONNECTOR/oauth/authorize` |
| Exact callback | `PORTAL/issues/auth/callback` |
| Resource | `CONNECTOR/nexo/issues` |
| Scope asked for | `nexo.issues.identity offline_access` |
| Scope issued, also on refresh | `nexo.issues.identity` |
| Token and revocation, server | `http://plane-mcp:8000/oauth/token`, `/oauth/revoke` |
| Identity, server | `GET http://plane-mcp:8000/nexo/issues/me` |

PKCE S256, `state` and the exact issuer are required. No loopback callbacks, wildcards or added redirect parameters.
Token and revocation need the client's Basic and the exact internal host `plane-mcp:8000`; forwarded hosts are ignored.

The secret, 32 characters or more, is its own file: `PLANE_MCP_ISSUES_CLIENT_SECRET_FILE`. Empty leaves the client off.
Rotation, reuse and revocation work as in `nexo-oauth-v1`.

## Identity

The route takes no final slash, query, workspace, user or cookie. Only the bearer of this client, resource and scope
works; the others get 401, and this one works nowhere else.

```json
{
  "schema_version": "nexo-issues-me.v1",
  "user": {"id": "11111111-1111-4111-8111-111111111111", "email": "persona@example.test", "email_verified": true}
}
```

It is the active Plane user. `email_verified` is Plane's own mark, never deduced from the provider, the name or the
domain. The UUID has to match the subject of the bearer. There are no administration claims.

Plane decides who may enter, on connecting, on each exchange and on each read: an active user with a verified email or,
if Plane has sign-up closed, an active member of the workspace whose email domain is exactly one of
`NEXO_ISSUES_EMAIL_DOMAINS` (a comma-separated setting of Plane; empty closes this way in). Subdomains do not count.

Answers are `Cache-Control: no-store`. Errors carry no personal data: 401 `invalid_token`, 400 `invalid_request`,
429 `rate_limited`, 503 `identity_unavailable`. An outage is never taken as a valid identity.

## Between the connector and Plane

Only the connector's service principal can call them:

- `POST /auth/mcp/nexo/issues/requests/` with `{state, scope: "nexo.issues.identity"}` → `{request}`. The route fixes
  the purpose `nexo_issues`, without levels and without deletion.
- `/auth/mcp/connect/?request=…`: the person's Plane session. This client shows no consent.
- `POST /auth/mcp/exchange/`: adds `purpose: "nexo_issues"`, `levels: {}`, `allow_delete: false`. Any other value is
  rejected.
- `POST /auth/mcp/nexo/issues/me/` with `{token_id, token}` → `nexo-issues-me.v1`.
