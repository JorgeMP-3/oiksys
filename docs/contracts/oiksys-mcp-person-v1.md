# The person behind a connection: `oiksys.mcp-person.v1`

The connector knows who is connected only by the `sub` of the assertion of
[`oiksys.mcp-connect.v1`](oiksys-mcp-connect-v1.md), never by an argument of a call. With this route it asks the portal
who that person is now. Off by default: `OIKSYS_BFF_MCP_PERSON=1` opens it.

`GET /internal/identity/v1/people/<person_id>/mcp`, only through the internal listener (the peer `proxy`), with the
credential of a service that has the scope `identidad:person`. No other scope gives it, `apps: ["*"]` included.

```json
{"schema_version": "oiksys.mcp-person.v1", "user_id": "<uuid>", "status": "active", "member_type": "team",
 "display_name": "Ana", "agents_generation": "<uuid>",
 "plane": {"linked": true, "plane_user_id": "<uuid>", "generation": "<uuid>"}, "company": "Empresa Ejemplo"}
```

- `member_type` is `team` or `client`. `display_name` may be empty and is never an address.
- `agents_generation` changes when the access of the person ends. A connection made with another one is over:
  [`oiksys.agent-connections.v1`](oiksys-agent-connections-v1.md#the-generation-of-a-person).
- `plane` is `null` without a link. `generation` changes each time the link is made again.
- `company` is what the company is called now ([`oiksys-company.v1`](oiksys-company-v1.md)). It is for the consent page and
  the instructions of an agent. Without it the connector goes on with the last one it knows, first the one of its folder.

| Answer | When |
|---|---|
| 400 `invalid_request` | Not a UUID, or it carries parameters |
| 401 `invalid_service` | No valid credential |
| 403 `scope_forbidden` | The service does not have `identidad:person` |
| 404 `not_found` | The person does not exist or is not active; or it is off, or not the internal listener |
| 405 `method_not_allowed` | Not a `GET` |
| 503 `unavailable` | It cannot be read, or it is not known whether they are of the team |

On each request of an agent the connector asks again and compares `agents_generation`, without a cache. Within that
request it may keep the answer for 15 seconds from its start, and never authorizes with an older one.
The answer gives no permission: that is asked of [`oiksys.permisos.v1`](oiksys-permisos-v1.md).

The connector uses this route with `OIKSYS_MCP_PRINCIPAL=person`. New agents use the OikSys person even
when the profile includes a Plane link. The link authorizes no agent tool. `whoami` never fetches a workspace
or a Plane profile. The historical `plane` and `shadow` modes can resolve old identities for other services
only. A new connection needs person mode.
