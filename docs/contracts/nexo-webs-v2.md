# Webs retirement (`nexo-webs-v2`)

On 30 December 2026 [the decision to remove Webs](https://github.com/JorgeMP-3/oiksys/issues/364) replaced [v1](nexo-webs-v1.md). The standalone installer never enabled the service. No uploader or preview service replaces it.

- Old page and sheet links open Inicio. The written guide opens Ayuda.
- Where the installation has a Vista host, `/api/webs` and every path below it return HTTP 410 with `{"error":{"code":"webs_retired"}}` for reads and writes, including an upload with its old key. Stop sending requests. Where Vista is absent the API still answers 404.
- On the former preview host, a request to an old version or one of its assets gets HTTP 410 with a plain Spanish notice, no cookie, no redirect and `Cache-Control: no-store`. The example does the same under `/__vista/`. Ask the sender for a new link. A downloaded copy or a cached v1 response (up to one year) can still open without a request.
- Keep the database, including keys, permissions, versions and decisions, and the files under `OIKSYS_WEBS_DIR` together. The update changes neither. Returning to a version that serves Webs can reopen preview links and accept old keys. Keep the former host separate from the portal.

Covered by `frame-entry`, `frame-contract-sections`, `bff-oidc` and `without-plane` in `tests/`.
