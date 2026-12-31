# Who somebody is: `oiksys.bff-people.v1`

An application keeps the identifier of a person, the `sub` of [the pass](oiksys-identity-v1.md#the-pass), and never their name.
`GET /api/bff/v1/people?ids=<uuid>,<uuid>` gives the page the names of the ones it has in front, as who made a piece. It needs only
a session of the team. It is not a capability of the catalogue, because it gives the name of anybody whose identifier one has. A
tool asks for [whom the person who is looking may know of](oiksys-bff-my-team-v1.md).

```json
{"schema_version": "oiksys.bff-people.v1", "people": [
  {"id": "<uuid>", "name": "Luis"},
  {"id": "<uuid>", "name": "Nora", "photo": {"src": "/api/bff/v1/people/<uuid>/photo/<uuid>.png", "width": 256, "height": 256}}]}
```

- **`ids`**: from 1 to 60, separated by commas, in lower case. Whoever has more asks again. It only answers about the identifiers
  that are asked for: it is not a list of the team.
- **`photo`** is [the one they have put](oiksys-photos-v1.md). Without one it is absent, and the page writes their initials.
- **Whoever has left the company keeps their name** in what they did, and not their photo.
- **A guest is absent**, and so is an identifier that is not known, somebody without a name, or whose name contains `@`. The four look
  the same. The page then says what was done without saying who.
- Fields are only added: whoever reads ignores the ones they do not know. The order is by `id`.
- It gives no permission, and says nothing of the role or the state of anybody.
- 401 without a session, **403 for a guest**, 400 with other parameters, 405 with another method and 503 if it cannot be read.
  `Cache-Control: private, no-store`.

The page of an application asks for it with the session of the person, as it asks for [their clients](oiksys-bff-my-clients-v1.md).
A portal of before answers 404: the page works without the names. In Inicio and in the page of a client the portal writes them
itself, from the `person` of [what an item can show](oiksys-work-v1.md#what-an-item-can-show).
