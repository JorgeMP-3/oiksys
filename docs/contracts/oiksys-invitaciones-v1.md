# Invitaciones y segundo factor del panel

Corte L2 de #506. El BFF conserva la solicitud, la persona y el rol; la puerta de IAM crea el login y manda el
correo. Las rutas requieren una sesión de administración; las escrituras requieren Origin y CSRF, y vuelven a
comprobar la sesión y el rol en la transacción. El correo de la invitación no se incorpora al directorio de correo
verificado.

- `GET /api/admin/invitations`: `{schema_version: "oiksys.invitaciones.v1", invitations: [...]}` con `id`, `user_id`, `name`, `email`, `role`, `state`,
  `retryable`, `created` y `updated`. Estados: `pending`, `sent`, `completed`, `resend_pending`, `cancel_pending`,
  `cancelled`, `rejected`. `completed` significa que el BFF ha visto una entrada con ese vínculo.
- `POST /api/admin/invitations`: `{nombre, correo, role}`; 202 con `{id,user_id}`. Antes de contactar con IAM
  crea la persona activa, su fila de equipo y su rol, con auditoría, en una transacción. Un fallo temporal queda
  pendiente y se reintenta; si se pierde la respuesta, consultar la lista antes de repetir.
- `POST /api/admin/invitations/<id>/resend` y `/cancel`: 202 si se guardó la solicitud. IAM rehúsa ambas cuando
  el alta ya se completó. Si falla temporalmente, el BFF reintenta; el reenvío invalida el enlace anterior.
  Cada operación se reintenta con su misma clave; tras cinco fallos pasa a `rejected` («Necesita atención»).
  Un fallo ambiguo no desactiva la persona: el correo pudo haberse entregado. Un nuevo reenvío explícito tiene
  otra clave e invalida el enlace y los factores anteriores.
- `POST /api/admin/invitations/<id>/retry`: 202. Solo para una `rejected` que llegó al tope (`retryable`): vuelve a
  la operación que lo agotó (invitar, reenviar o anular), con su misma clave y el contador a cero, con auditoría
  `retry_requested`. El tope sigue. Un rechazo de IAM («correo ocupado») no se reintenta: 409.
- Anular libera el correo en IAM: invitar de nuevo el mismo correo, con otra solicitud, crea otra cuenta (la anulada,
  que nunca entró, se borra). Una cuenta activa, o que ya entró, sigue ocupándolo.
- `GET /api/admin/mfa`: `{schema_version: "oiksys.mfa.v1", required_people: [user_id, ...]}`. `PUT` con `{user_id, required}` fija o retira la
  obligación individual; retirar solo vuelve a la política del rol. `mfa.roles` se cambia por
  `oiksys.config.v1`. Quien administra siempre necesita factor.
- `POST /api/admin/identities` con `orden: "enlazar"` acepta además `nombre` y `role` opcionales. La creación
  del vínculo, la identidad de equipo y la asignación de rol, si se pide, se guardan y auditan juntas. Sin rol
  se conserva el que ya hubiese. No se convierte en equipo a una persona ya conocida como invitada de Plane.

Al imponer factor por rol, persona o capacidad de administración, el BFF quita primero la pertenencia a
`oiksys-mfa-opcional`; sin esa confirmación no concede la nueva condición. Al dejar de exigirlo, guarda el
cambio antes de añadir al grupo y reintenta si IAM falla. Las operaciones llevan auditoría sin correo ni enlace.
Una sesión OIDC que administra necesita `mfa` en `amr`, incluso si la pertenencia al grupo estuviera equivocada.
Las sesiones que todavía entran con Plane no tienen esta comprobación de MFA OIDC hasta el corte de login.

## F4 invitation admission (#1341)

The invitation routes require an OikSys OIDC session with verified MFA, including when the session is connected
to Plane. Writes retain the Origin and CSRF checks and recheck the role, live session and identity anchor in the
write transaction. The existing create response and error codes are preserved. Invalid create fields can return
`error.field` with `nombre`, `correo` or `role`. A lost response calls for refreshing the list before attempting
another write. `email_taken` also applies to an active ambiguous invitation that exhausted retries and to a
matching verified OikSys email. A retry of the existing invitation keeps its original operation ID.

The list can include `sent_at` (epoch milliseconds from the latest recorded send confirmation), `expires_at`
(epoch milliseconds when supplied by IAM and the row is sent), and `reason` (`rejected` or `unavailable` for
a recorded terminal IAM result). Older rows retain their existing fields and show only confirmed delivery data.
IAM currently supplies no expiry timestamp or progress inside its enrolment flow. An unconfirmed response can be
reconciled through the existing operation ID. SMTP acceptance followed by an IAM transaction failure can still
produce a duplicate delivery and needs operator reconciliation if observed.

While IAM enrolment enforcement (#1354) is pending, the BFF records `enrollment_factor_optional_by_role` in the audit
when the role policy permits deferring the factor at creation or when issuing the invitation. The invitation row
then includes `enrollment_factor_optional_by_role: true`. This records the known policy gap. It contains no claim about
what the invitee did and no factor material. Historic rows without that evidence omit the field.

Omitting `plane` requests OikSys admission. `plane: {}` records an explicit Plane intent and the corresponding row
includes `plane: {state: "pending"}`. This is independent of email delivery and first sign-in. A new seat still requires
a native Plane invitation. An existing member would require selection by UUID from the actor's authorized
`GET /api/equipo/v1/personas` directory, with an independent server-side check that the actor can select the target
and that the target is an eligible active team member. The existing `oidc-link.v1` write verifies active membership
and excludes bots but admits guests. The BFF currently has no authorized directory read that proves the actor
can select a given UUID. Create with a target returns `409 plane_unavailable` before creating an invitation.
The follow-up Plane write stays closed. Retain the A3 fallback until the coordinated panel flow passes end to end.

### Return to a BFF without the F4 protections

Use the reviewed schema-31 release order for both the forward switch and any return. Keep the schema-31 database,
including invitations, operation IDs, retry state, audit and roles. Before routing traffic back, start the previous
image with `OIKSYS_BFF_IAM_TOKEN_FILE=` and `OIKSYS_BFF_ALTAS_RESEND=0` in its effective Compose environment.
Recreate any retained previous-slot container that still has the IAM door enabled, and verify the effective values
without displaying credentials. Keep the mounted credential file and the OIDC configuration in place. This closes
the invitations and adopted-resend routes and stops their delivery workers while OIDC login and existing sessions
continue. MFA changes that need the IAM door are paused as well.

Do not use an automatic return that starts the earlier image with the IAM door enabled. Make closure a gate before
the traffic switch. After the switch, verify the old BFF serves schema 31, an existing invitee still has their
OikSys session and assigned role, and invitation reads and writes return 404. Compare the invitation queue and
audit, including any ambiguous delivery, before resuming invitations on a hardened image. Reconcile those rows
with IAM using the original request IDs. Enable the door again only on a BFF that enforces both actor MFA and the
active-invitation duplicate check. A3 remains the coordinated fallback.

## Adopted accounts awaiting first entry (#915)

This is additive to invitations and disabled by default: `OIKSYS_BFF_ALTAS_RESEND=1` enables the routes and worker; when off, the routes return 404 and no adopted-resend worker runs, even if IAM is configured. Enabling is a separate decision alongside #506. `GET /api/admin/adopted-enrollments` returns
`{schema_version: "oiksys.adopted-enrollments.v1", people: [{user_id, state, request_id}]}`.
States are `ready`, `pending`, `sent`, and `rejected`; `request_id` is null only for `ready`.
`POST /api/admin/adopted-enrollments/<user_id>/resend` takes exactly `{request_id}` (a stable UUID)
and returns 202 `{ok: true}` when accepted. Repeating the UUID never requests a second send; a new
explicit resend uses a new UUID. The browser saves the UUID before sending and retains it on an
ambiguous response. A pending request is retried with the same UUID.

The existing invitations guard applies: `can_manage_roles`, OIDC MFA, Origin and CSRF; session,
role and identity anchor are revalidated in the write transaction. Eligibility requires an active,
still linked adoption that the BFF has never seen log in. IAM independently refuses an inactive,
non-adopted or previously logged-in account and one with a confirmed factor. The IAM flow guard
must be effective. A successful new resend invalidates the old link; IAM alone sends the new link
by SMTP. Neither the link nor the recipient email is returned by these routes or recorded in their
audit. Audit identifies the actor, person, request and outcome. SMTP acceptance followed by a failed
IAM transaction remains an unavoidable ambiguity and cannot guarantee exactly-once delivery.
