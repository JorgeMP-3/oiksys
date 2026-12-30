# Who administers: `oiksys.bff-administrators.v1`

`GET /api/bff/v1/administrators` tells a person of the team whom to ask for access. It needs only a session of the team.
It is not a capability of the catalogue, because it gives names of people.

```json
{"schema_version": "oiksys.bff-administrators.v1", "administrators": [{"name": "Ana"}]}
```

- Active people of the team whose role administers, only by their visible name, in alphabetical order and ten at most.
  For a caller who administers without being an owner, only owners can grant access, so only their names are returned.
  Somebody without a name, or whose name contains `@`, is left out. The list may be empty.
- [The search](oiksys-busqueda-v1.md) finds these same names for whoever does not administer, and says nothing else of them.
- It never gives an address, an identifier, a role or a count. A change counts from the next request.
- 401 without a session, 403 for a guest, 400 with parameters, 405 with another method and 503 if it cannot be read.
  `Cache-Control: private, no-store`.
