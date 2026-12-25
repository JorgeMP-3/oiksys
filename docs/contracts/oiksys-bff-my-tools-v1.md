# My tools: `oiksys.bff-my-tools.v1`

`GET /api/bff/v1/my-tools` is capability `bff.my-tools@1`. It is an own read (`acceso: propio` in
[`oiksys-capacidades.v1`](oiksys-capacidades-v1.md)) and needs no permission of an app. It returns the published tools
the caller can use now, the same list as the menu (`GET /api/herramientas/v1`).

```json
{"schema_version": "oiksys.bff-my-tools.v1",
 "tools": [{"name": "resumen", "title": "Resumen", "description": "…", "path": "/m/resumen/"}]}
```

- A tool is listed only if it is published, its publication level admits the caller (`general`, or `grupo` with the
  caller's role; never `personal`) and the panel grants it to the caller
  ([Permission to use each tool](oiksys-permisos-herramientas-v1.md)). A tool-probe session
  sees only its own tool.
- **Only the caller's own data:** no names, emails or person identifiers (the caller's own included), no tool owner and
  no internal tool id. An empty list means no usable tool.
- Team only: no session gives 401, a guest gets 403, and a query parameter gives 400. With the tools flag off
  (`OIKSYS_BFF_HERRAMIENTAS`) it gives 404. If the registry or the permission cannot be read it gives 503, never a
  guessed list. `Cache-Control: private, no-store`.
- Within v1, fields are only added; consumers ignore the ones they do not know.
