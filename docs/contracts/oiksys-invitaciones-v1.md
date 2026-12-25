# Invitations and second factor of the panel

The BFF keeps the request, the person and the role; the door of IAM creates the login and sends the mail. The paths
need a session of administration; the writes need Origin and CSRF, and check the session and the role again inside the
transaction. The address of the invitation is not added to the directory of verified mail.

## Standalone server

The [standalone server](../install.md) enforces an additional site-wide TOTP minimum. The role and person
settings cannot waive it. Its private adapter accepts `invitar`, `anular`, `reenviar` and `grupo-mfa` with the
existing BFF request shapes. It creates a native Authentik user with a stable UUID, issues one-use 24-hour
activation links and checks the current grant again before every activation stage. The first owner is linked once
in a fresh database. There is no association by email. Giving up an individual requirement acknowledges the
change without relaxing the site's minimum. A link goes only to the SMTP recipient. Repeating an operation
after a successful commit sends no second message.

The standalone adapter also accepts two private, authenticated operations. Neither has a public route.

- `logout` takes the verified OIDC subject and the signed session identifier (`sid`). It revokes that
  Authentik session. A session from before the identifier was retained sends `null` and revokes that
  person's Authentik sessions. The portal confirms a logout only after IAM confirms it. An IAM failure
  returns 503 so the person can retry.
- The server operator's `recover` command looks up one active identity by the original owner or
  invitation address. The adapter checks both subject and stored address, revokes Authentik sessions
  and replaces the password, TOTP devices and previous grants with a one-use 24-hour activation.
  Delivery failure rolls back the IAM transaction. The portal removes the person's existing sessions.
  The identity audit records `recovery_requested` and, on completion, `recovery_sent` with actor `host`
  and the identity reference. It contains neither the recovery link nor the address.

## Administration API

- `GET /api/admin/invitations`: `{schema_version: "oiksys.invitaciones.v1", invitations: [...]}` with `id`, `user_id`,
  `name`, `email`, `role`, `state`, `retryable`, `created` and `updated`. States: `pending`, `sent`, `completed`,
  `resend_pending`, `cancel_pending`, `cancelled`, `rejected`. `completed` means that the BFF has seen a sign-in with
  that link.
- `POST /api/admin/invitations`: `{nombre, correo, role}`; 202 with `{id,user_id}`. Before it contacts IAM it creates
  the active person and their membership in one audited transaction. Team invitations also assign a role.
  Without Plane, `role: "client"` invites a guest directly. The BFF writes the guest flag and an audited
  `client` membership without ever assigning a team role. This requires local membership mode. Plane installations
  still reject this value (400). A temporary failure stays pending and
  is retried; if the answer is lost, look at the list before repeating.
- `POST /api/admin/invitations/<id>/resend` and `/cancel`: 202 if the request was saved. IAM refuses both when the
  person has already completed the sign-up. On a temporary failure the BFF retries; sending again invalidates the
  previous link. Each operation is retried with its own same key; after five failures it becomes `rejected` («Necesita
  atención»). An ambiguous failure does not deactivate the person: the mail may have been delivered. A new explicit
  resend has another key and invalidates the previous link and factors.
- `POST /api/admin/invitations/<id>/retry`: 202. Only for a `rejected` one that reached the limit (`retryable`): it goes
  back to the operation that used it up (invite, resend or cancel), with its same key and the counter at zero, audited as
  `retry_requested`. The limit stays. A refusal of IAM («correo ocupado») is not retried: 409.
- Cancelling frees the address in IAM. Inviting the same address again, with another request, creates another account.
  The standalone adapter removes the name, address, password, factors and tokens. It retains a disabled record of the
  original request so a late retry cannot issue a new invitation. An active account, or one that has signed in, still holds the address.
- `GET /api/admin/mfa`: `{schema_version: "oiksys.mfa.v1", required_people: [user_id, ...]}`. `PUT` with
  `{user_id, required}` sets or lifts the individual obligation; lifting it only returns to the policy of the role.
  `mfa.roles` is changed through `oiksys.config.v1`. Whoever administers always needs a factor.
- `POST /api/admin/identities` with `orden: "enlazar"` also accepts the optional `nombre` and `role`. The new link, the
  team identity and the role, if asked for, are saved and audited together. With no role, the one they had is kept. A
  person already known as a guest of Plane is not turned into a team member.

When a factor is imposed by role, person or capability of administration, the BFF first removes the membership of
`oiksys-mfa-opcional`; without that confirmation it does not grant the new condition. When it stops being required, it
saves the change before adding to the group, and retries if IAM fails. The operations are audited with no address or
link. An OIDC session that administers needs `mfa` in `amr`, even if the membership of the group were wrong. Sessions
that still come in through Plane do not have this check of OIDC MFA until the change of login.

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
The standalone adapter supplies `expires_at` on delivery and resend. It reports no progress inside the
enrolment flow. Other providers may omit the timestamp. An unconfirmed response can be
reconciled through the existing operation ID. SMTP acceptance followed by an IAM transaction failure can still
produce a duplicate delivery and needs operator reconciliation if observed.

The BFF records `enrollment_factor_optional_by_role` in the audit
when the role policy permits deferring the factor at creation or when issuing the invitation. The invitation row
then includes `enrollment_factor_optional_by_role: true`. This describes the role policy. The standalone
server still requires TOTP. The field contains no claim about what the invitee did and no factor material.
Historic rows without that evidence omit the field.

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
