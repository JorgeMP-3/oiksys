# Who receives the mail of a module: `oiksys.directorio.v1`

A module that writes to people asks the portal **who may see each client and at which address**. The recipient is whoever
has the permission in [`oiksys.permisos.v1`](oiksys-permisos-v1.md), and the address is the one that the company's own
sign-in verified. An address identifies nobody: a person is always their OikSys ID.

What each person prefers to receive, and the sending, belong to the module.

## Asking

Only through the internal listener of the proxy (`http://proxy:8081`), with the credential of a service, as in
[the questions of permissions](oiksys-permisos-v1.md#questions-from-a-service). Besides, the service needs:

- `"directorio": "read"` in its entry of `OIKSYS_PERMISOS_SERVICES_FILE`. Nothing else gives it, `apps: ["*"]` included;
- the application it asks about among its `apps`.

### `GET /internal/directorio/v1/destinatarios?app=<app>&accion=<action>`

```json
{"schema_version": "oiksys.directorio.v1", "app": "anuncios", "accion": "leer",
 "personas": [{"user_id": "<uuid>", "display_name": "Ana", "email": "ana@empresa.example", "clientes": ["cl_…"]}],
 "sin_correo": ["<uuid>"]}
```

- These are the active people of the team who have that action on at least one client. A guest or a removed person never
  appears, not even in `sin_correo`.
- **`clientes`** is their scope as it is stored: `"*"`, or a list of `cl_…` and of UUIDs of Plane projects. Whoever reads
  matches both with its clients by [the rule of the two identifiers](oiksys-permisos-v1.md#a-client-has-two-identifiers).
- **`display_name`** is `null` if there is none or if it looks like an address.
- **`sin_correo`** has whoever has the permission and no verified address: the module can say that somebody is left out.
  With the company's own sign-in off, everybody is there.
- Two people may have the same address.

### `GET /internal/directorio/v1/nombres?app=<app>`

```json
{"schema_version": "oiksys.directorio.v1", "app": "anuncios", "personas": [{"user_id": "<uuid>", "display_name": "Ana"}]}
```

To say who wrote something that the module stores with only the ID. It lists who has any action of the application on at
least one client, never with their address or their clients. Whoever has no name to show does not appear, and
`display_name` is never empty. It does not depend on the own sign-in.

### Both

The lists are sorted by `user_id`. The whole answer is of one moment; if any of it cannot be read, it is a 503 and never
a part. It carries an `ETag`, and 304 with the same `If-None-Match`.

| Answer | When |
|---|---|
| 400 `invalid_request` | A parameter is missing, unknown or repeated, or the action does not exist or `app` is not by client |
| 401 `invalid_service` | No valid credential |
| 403 `scope_forbidden` | The service does not have `directorio: "read"` |
| 403 `app_forbidden` | The application is not among its `apps` |
| 404 `not_found` | It does not come through the proxy, or no credentials are configured |
| 405 `method_not_allowed` | Not a `GET` |
| 503 `unavailable` | It cannot be read |

Errors are `{"error": {"code": "…"}}`, without addresses.

**What whoever reads must do:** keep an answer 15 seconds at most, and send nothing if the portal does not answer; never
write an address in its database or its log.

## When an address is valid

The standalone installer replaces Authentik's default email scope (always unverified) for this provider.
Only a completed activation through the emailed link, with a sign-in and the original address still equal
to the account username, proves that address. Existing users need one more sign-in after the update.

The portal keeps the address with the link between the person and their account of the company's own sign-in, not with the
person.

1. Each sign-in with that account writes the `email` it brings if `email_verified` is `true`, in lower case. If it brings
   none, or it is not verified, or it does not have the shape of an address, the one there was is deleted. Between two
   sign-ins it stays.
2. If the address cannot be saved, there is no sign-in: 503. If the link changed meanwhile, 401.
3. Removing the link deletes the address. A new link has none until its first sign-in.
4. The log says that an address was set or deleted, why and by whom, never which one.

The shape: printable ASCII, 254 characters at most, one `@`, a dot in the domain, and none of `<>(),;:"\[]`.
