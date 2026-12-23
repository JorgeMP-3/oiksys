# Administrator names: `oiksys.bff-administrators.v1`

`GET /api/bff/v1/administrators` lets a team member see whom to ask for access.
It requires a team session and no additional app permission. It is not a catalogue
capability (`x-oiksys-sin-capacidad`): it contains personal data (names).

```json
{"schema_version":"oiksys.bff-administrators.v1","administrators":[{"name":"Ana"}]}
```

Only active team members whose effective role can manage roles are listed. The
response contains only their display names, sorted by name, capped at ten; a
missing or email-shaped display name is omitted. An empty list is valid. No
email, person identifier, role or separate count is returned. Changes to roles,
status and membership take effect on the next request.

No session returns 401, guests 403, query parameters 400, unsupported methods 405,
and an unavailable source 503. Successful responses have `Cache-Control: private,
no-store`.
