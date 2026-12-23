# oiksys.mcp-person.v1

Approved ecosystem contract. The MCP reads the current OikSys person with `GET /internal/identity/v1/people/<person_id>/mcp`. The endpoint is disabled by default (`OIKSYS_BFF_MCP_PERSON=0`) and is available only on the internal listener, from the MCP peer, with a service Bearer explicitly granted `identidad:person`. Neither `apps: ["*"]` nor `identidad:resolve` grants this scope.

An active person returns `{schema_version: "oiksys.mcp-person.v1", user_id, status: "active", member_type, display_name, plane}`. `member_type` is `team` or `client`; `display_name` is a string and never an email. `plane` is null without a link, or `{linked: true, plane_user_id, generation}` for the current explicit link. A missing or disabled person returns 404; invalid credentials return 401, missing scope 403 and an unavailable source 503. Responses are private and not stored by intermediaries. The MCP may cache a successful response for at most 15 seconds measured from the start of the request, and must never authorize with a stale response.

The person comes from the verified `oiksys.mcp-connect.v1` assertion's `sub`, never a caller-supplied argument. The Plane UUID remains native design context and is not the MCP principal. Permissions are separately checked against `oiksys.permisos.v1`. The older Plane-to-person bridge remains for legacy Plane OAuth connections until their migration has been reviewed and completed.

When the MCP switches back from `person` to `plane`, connections with a current matching Plane subject remain usable. A connection created without a Plane link has no Plane subject and is denied in `plane` mode; it is retained and works again in `person` mode, or after the person links Plane and reconnects (oiksys#592).
