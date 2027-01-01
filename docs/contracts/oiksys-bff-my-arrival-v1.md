# Somebody's first days: `oiksys.bff-my-arrival.v1`

`GET /api/bff/v1/my-arrival` tells somebody of the team, in their first seven days, who invited them, whom to ask for what they lack, and
who gave them each client. **Only of oneself:** it takes no parameter, and nobody reads the one of another here. Whoever administers
has the same facts of everybody in [the log](oiksys-team-v1.md#the-log-get-apiadminaudit-oiksysauditv1).

[`my_home`](oiksys-agent-home-v1.md#their-first-morning) uses this same selection for its own person under the existing Inicio permission. It has no access to this session route.

```json
{"schema_version": "oiksys.bff-my-arrival.v1", "arrival": {
  "invited": {"by": {"id": "<uuid>", "name": "Marta"}, "at": "2026-12-31T09:05:00.000Z"},
  "ask": {"id": "<uuid>", "name": "Marta"},
  "given": [{"client": "cl_…", "by": {"id": "<uuid>", "name": "Marta"}, "at": "2026-12-31T09:04:10.000Z"}]}}
```

- **`arrival` is `null`** when they are not new, or when nobody invited them, as whoever installed the company. The seven days count from the first time that they came in, not from the invitation. It is
  written since database migration 69, so it is `null` for whoever came in before, and for whoever lost their sign-in and got another.
- **`invited`** is who sent the last mail of their invitation, and when.
- **`ask`** is whoever invited them, if that person can still give access. Otherwise the first of
  [`oiksys.bff-administrators.v1`](oiksys-bff-administrators-v1.md), by its rule and with only the name. `null` when there is nobody else.
- **`given`** has every client that they see now, by the rule of `bff.my-clients@1`, and no other: a client that was taken away is not
  here. `by` is who put that client in one of their own lists that lets them see it (`clientes`, `anuncios` or `crm`, `leer`). What came
  with their role, or from a project of Plane, was given to them by nobody: `by` and `at` are `null`.
- **`before_clients`** is present only while their list is empty or contains just «La oficina». `givers` contains the same names
  as [administrators](oiksys-bff-administrators-v1.md) except oneself. `sent` is true exactly when this person has a
  [receipt for the first request](oiksys-problems-v1.md#sent-twice-without-network-or-too-big). No text or message identifier is returned.
- **`by`** is also `null` when it was not a person, when it was oneself, or when they have no name that can be shown. Whoever has left the company keeps their name.
- It never gives an address, a role, or a permission.
- 401 without a session, 403 for a guest, 400 with parameters, 405 with another method and 503 if it cannot be read, which never means
  that somebody is not new. `Cache-Control: private, no-store`. It is not a capability of the catalogue: Inicio and Clientes use it for the same first request.
