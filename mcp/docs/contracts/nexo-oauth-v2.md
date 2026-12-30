# nexo-oauth-v2

From 30 December 2026 the portal uses [v1 sign-in and reads](nexo-oauth-v1.md) without the format approval extension. Update the portal first. It works with the read scope of the previous connector. Remove any explicit override for the old expanded scope.

- Sign-in requests `nexo offline_access`. Metadata lists only the read scope. A request for `nexo.approve` fails with `invalid_scope` even with the legacy switch enabled. Existing access tokens can still read until expiry. An old expanded grant requires a new sign-in on refresh.
- The session still reports `capabilities.format_approvals`, always false. A POST to `/api/sections/studio/format-approvals` with a valid portal session and CSRF header, or to the internal connector route `/nexo/estudio/format-approvals/`, gets HTTP 410 with `error.code = section_retired`. Neither forwards a write. Use the application's own review process.
- Permissions, decisions, grant history and old monthly claim rows are left in place. The portal no longer registers a source, action or client block for this workflow. See [section retirements](nexo-sections-v2.md).
