# My pieces of Estudio: `oiksys.bff-my-pieces.v1`

`GET /api/bff/v1/my-pieces` is the capability `bff.my-pieces@1`: the pieces of Estudio that wait for the person who asks,
read from Plane with their own connection. It is not the list of everything assigned to them in Plane, nor a promise
that each piece is still open. In an installation without Plane it is 404.

```json
{"schema_version": "oiksys.bff-my-pieces.v1", "alcance": "estudio-piezas", "vinculado": true,
 "pending": [{"id": "<uuid>", "identifier": "EST-12", "name": "…", "plane_url": "https://…",
              "phase": "…", "due_date": "2026-11-05", "client_id": "cl_…"}],
 "to_review": [{"id": "<uuid>", "identifier": "EST-14", "name": "…", "plane_url": "https://…", "what": "…", "since": "…"}],
 "next_cursor": {"pending": null, "to_review": null}}
```

- `due_date` and `client_id` may be `null`. `client_id` is the client linked today to the piece's project.
- For the next page, `next_cursor.pending` goes back as `cursor_pending` and `next_cursor.to_review` as
  `cursor_to_review`. They are opaque. There are no other parameters.
- A person without a connection to Plane gets 200 with `vinculado: false` and empty lists.
- It never gives names, addresses or identifiers of other people, nor details of an approval.

401 without a session, 403 for a guest, 400 with another parameter or a cursor that is not valid, 405 with another
method, and 503 if Plane or the registry does not answer. With a [personal token](oiksys-token-personal-v1.md) it is
always 503 `plane_session_required`. `Cache-Control: private, no-store`.
