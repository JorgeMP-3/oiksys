# Clients whose ads a person can see: `oiksys.bff-clientes.v1`

`GET /api/bff/v1/clientes` is the capability `bff.clientes@1`: the active clients of the registry that this person of the
team may read in Anuncios (`anuncios:leer` of [`oiksys.permisos.v1`](oiksys-permisos-v1.md)). For every client they may
see, whatever the reason, there is [`oiksys.bff-my-clients.v1`](oiksys-bff-my-clients-v1.md).

```json
{"schema_version": "oiksys.bff-clientes.v1", "clients": [{"id": "cl_…", "name": "Nombre comercial"}]}
```

Without any permission the list is empty. 401 without a session, 403 for a guest, 400 with parameters, 405 with another
method, and 503 if the permissions or the registry cannot be read: never a part of the list. The answer is private and
is not stored.
