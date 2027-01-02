# Invitations and the second factor: `oiksys.invitaciones.v1`

Whoever administers invites a person with a name, an address and a role. The portal keeps the invitation; the accounts
service creates the account and sends the mail. The portal never sees the link of the mail, and does not give it in any
answer or log.

The addresses of invitations exist only if the installation has an [accounts gateway](#the-accounts-gateway); otherwise
they are 404. Everything here needs `can_manage_roles` and a sign-in with the second factor. Changes need `Origin` and
`X-CSRF-Token`, and look at the role and the session again when saving.

## Invitations

`GET /api/admin/invitations`:

```json
{"schema_version": "oiksys.invitaciones.v1",
 "invitations": [{"id": "<uuid>", "user_id": "<uuid>", "name": "Ana", "email": "ana@empresa.example", "role": "paid",
   "state": "sent", "retryable": false, "created": 1766600000000, "updated": 1766600000000, "sent_at": 1766600000000}]}
```

| `state` | Meaning |
|---|---|
| `prepared` | The person is there, with their role and clients, and nobody has written to them. Only [a list](oiksys-lists-v1.md) leaves one like this. Until they are invited nobody is offered them to answer a question, and an agent that names somebody to write to does not find them |
| `pending` | Saved. The accounts service has not confirmed it yet |
| `sent` | The accounts service has sent it |
| `resend_pending`, `cancel_pending` | A resend or a cancellation is waiting for the accounts service |
| `completed` | The person has signed in |
| `cancelled` | Cancelled. The person is deactivated, and the address can be invited again |
| `rejected` | The accounts service refused it, or it failed five times. It needs somebody. If what was refused is the invitation itself, the person is deactivated |

| Optional field | Meaning |
|---|---|
| `sent_at` | When the last mail was confirmed |
| `expires_at` | When its link expires, if the accounts service says so |
| `reason` | Of a `rejected` one: `rejected`, the service refused it, or `unavailable`, it did not answer |
| `plane: {"state": "pending"}` | Whoever invited also asked for a place in Plane. **The portal does not give it:** it is given in Plane |
| `enrollment_factor_optional_by_role: true` | When it was created, or passed to the accounts service, the portal did not ask for the second factor from the start. It does not say that a mail went out, nor what the accounts service asks for: it may ask everybody |

Dates are milliseconds. `retryable` says whether `retry` would be accepted.

| Request | What it does |
|---|---|
| `POST /api/admin/invitations` with `{"nombre", "correo", "role", "plane"?, "office"?, "agent"?}` | 202 `{"id", "user_id"}`. The person is already active, with that role, before the mail goes out |
| `POST /api/admin/invitations/<id>/resend` | 202. Another mail, and the earlier link stops working. Only for a `sent` one whose person is active. For a `prepared` one it is the first mail |
| `POST /api/admin/invitations/<id>/cancel` | 202. The person is deactivated when the accounts service confirms it, and it refuses if they have already completed the sign-up. A `prepared` one ends at once, here, because that service does not know it |
| `POST /api/admin/invitations/<id>/retry` | 202. Repeats what failed five times: the invitation, the resend or the cancellation. Not for one that was refused |

- `nombre` has 1 to 150 characters. `correo` is in lower case. `role` is one of the installation. `plane` is only `{}`,
  and only in an installation with Plane.
- **A guest** is invited with `role: "client"`, only without Plane. They get no role of the team and cannot be given `agent` or `office`, even with `read: false`.
- **«Dar acceso a La oficina»** starts checked in the form for a team role the inviter may give, only when there is one active «La oficina» and they can read its entry and its texts. The form sends the choice as `office: {"id": "cl_…", "read": true, "version": 7, "revision": 3}`. `version` is that of [permissions](oiksys-permisos-v1.md), `revision` that of the client registry. Without `office` the client lists follow the role. Neither a resend, an invitation prepared from a list nor an existing account gets a new grant.
- The server checks who can give the role and manage the new person, both reads of the inviter, the unique active entry and both versions while saving. With `read: true` it adds that entry to `clientes.leer` and `context.leer` where needed. With `false` it removes it from `clientes.leer` if inherited, closing access to the texts too. Each changed list is a personal exception with the other entries of the role. Removing an entry from `*` keeps the other active clients of today, as the form warns. The invitation, person, permissions and their audit records are saved together before any mail goes out.
- **Preparing changes** is unchecked. Where personal agents are available, the form offers it to an administrator who can give the team role and manage the new person, as in Personas. It sends `agent: {"prepare": true, "version": 7}` only when checked. Without it, the role decides. A role that already grants writing needs no exception. A role without `mcp.leer` cannot be opened this way.
- The server checks both choices against the same permissions version under the invitation lock. A closed or unreadable agent grant conflicts. Only the new person gets `mcp.editar: "*"` if needed, in the same audited transaction. In Personas, «Su agente» → «Cambiar» → «Proponerle cambios» can remove it. This is the existing [permission to write](oiksys-requests-v1.md#the-consent), including in other applications where allowed. It gives no consent, client access or approval of a proposal. It is unavailable for lists and resends.
- Only an owner can invite someone into a role that administers. For resend, retry and cancellation the server checks
  both the invitation role and today's assignment, including the person currently linked to the account. The same
  owner check applies to resending an adopted administrator's enrolment. Existing invitations remain valid.
- **202 says that it was saved, not that it was sent:** look at `state`. If the service does not answer, the portal tries
  again by itself with the same operation, up to five times. If the answer to a `POST` is lost, read the list before
  repeating it.
- If the service sent the mail and failed afterwards, the person may get two.

| Answer | When |
|---|---|
| 400 `{"error": {"code": "invalid_invitation", "field"?}}` | `field` is `nombre`, `correo`, `role`, `office` or `agent` (also for a guest or a list that would exceed its limit) |
| 403 `{"error": "forbidden"}` | They do not administer |
| 403 `{"error": {"code": "mfa_required"}}` | They administer, and signed in without the second factor |
| 403 `{"error": {"code": "forbidden"}}` | They no longer administer when it is saved, the operation requires an owner, or they cannot give that access |
| 409 `{"error": {"code": "version_conflict"}}` | The office, registry or permissions no longer match the choice on the screen. Read them again |
| 409 `{"error": {"code": "email_taken"}}` | That address has an invitation that was neither cancelled nor refused, or belongs to somebody who signed in |
| 409 `{"error": {"code": "invalid_state"}}` | The invitation is not in a state that allows it |
| 409 `{"error": {"code": "plane_unavailable"}}` | `plane` with something inside, or without Plane |
| 503 `{"error": {"code": "membership_unavailable"}}` | Without Plane, and the classification of people is not in force |

## Accounts that existed before and nobody has used

`OIKSYS_BFF_ALTAS_RESEND=1` lets an administrator send the link again to an account that was brought from Plane and whose
person has never signed in. Without it, 404. The conditions are those of the invitations. **It needs more of the gateway
than the invitations do:** do not turn it on before reading [what](#for-the-accounts-that-existed-before).

- `GET /api/admin/adopted-enrollments` gives `{"schema_version": "oiksys.adopted-enrollments.v1", "people":
  [{"user_id", "state", "request_id"}]}`. `state` is `ready`, `pending`, `sent` or `rejected`, of the last request;
  `request_id` is `null` only in `ready`.
- `POST /api/admin/adopted-enrollments/<user_id>/resend` with exactly `{"request_id": "<uuid>"}` gives 202 `{"ok": true}`.
  It is only saved: the portal looks every 30 seconds for what is waiting and passes it to the gateway, up to five times.
  When the mail arrives is not promised. **The same UUID is the same request:** a page keeps it before asking, and repeats
  it if the answer is lost. Another resend needs another UUID, and the earlier link stops working.
- 400 `invalid_request`. 409 `not_eligible`, if the person is not active, or no longer linked, or has signed in;
  `resend_in_progress`, if another is waiting; `request_conflict`, if that UUID is of another person.

## Linking an account by hand

An account of the accounts service signs in only if it is linked to a person. An invitation makes the link; without a
gateway, an administrator makes it with `POST /api/admin/identities`. Never from an address: `issuer` and `subject` are
the ones verified with the accounts service.

| `orden` | Fields | What it does |
|---|---|---|
| `crear` | `issuer`, `subject` | A new person with that account. They are [not classified](oiksys-identity-v1.md#team-or-guest) yet |
| `enlazar` | `issuer`, `subject`, `plane_user_id`, `nombre`?, `role`? | The person who is that user of Plane, with that account. Not for a guest |
| `enlazar-plane` | `user_id`, `plane_user_id` | Which user of Plane an existing person is |
| `retirar` | `issuer`, `subject`, `user_id`?, `generation`? | Removes the link. With the last two, only if it is still that one |
| `desactivar`, `activar` | `user_id` | The person can no longer go in, or can again |
| `adoptar`, `deshacer-adopcion` | `issuer`, `subject`, `plane_user_id`, `ejecucion` | For the kit that brings the people of Plane |

- 200 `{"orden", "resultado"}`, and `plane` if the link was also sent to Plane, with what failed there. 400 or 403
  `{"error": {"code"}}`; `identity_taken` and `plane_user_taken` say that it already belongs to somebody else. Nothing is
  taken from one person to give it to another: it is removed first. The identifier that somebody else has in OikSys is
  theirs too, with or without Plane: linked to another person, their photo and their private views would go with that person.
- `enlazar`, `enlazar-plane` and the last two need Plane, and otherwise are 404.
- **Only an owner manages an administrator's account.** A non-owner gets 403 `forbidden` for linking, unlinking,
  adopting, undoing an adoption, disabling or reactivating an owner or somebody assigned an administering role.
  The rule covers both identifiers of a link and the optional role in `enlazar`. The check comes before calling the
  accounts service.
- Disabling, unlinking or undoing adoption of a configured owner or of the caller is 403 `forbidden`.
  The server resolves the target from the stored link for `retirar`, even when `user_id` is absent.
  `crear` cannot claim the standalone owner's original account if its link is missing.
- Disabling ends existing portal sessions and invalidates unused emergency links. Reactivation never restores them.
  Without Plane, a configured gateway must also confirm suspension before the person can be reactivated.
  The gateway is asked to suspend the original invitation even when the subject has been linked to a new portal ID.
  The server protects both the original person and whoever uses that login now.
  A pending initial invitation without a confirmed subject is cancelled by its original request ID.
- If the person needs the second factor and the accounts service does not confirm it, nothing is saved: 503.
- `GET` of the same address gives `{"schema_version": "oiksys.identidades.v1", "identities"}`: each person with their
  links, their `status` and their `last_seen`. This is `null` until the link is first used, then a timestamp in
  milliseconds updated at most once a minute. Every request still checks the link and the active person.

## The second factor

Who needs it to sign in: whoever administers, whoever has `agente · administrar`, the roles of the setting `mfa.roles` of
[`oiksys.config.v1`](oiksys-config-v1.md), and each person it is asked of here.

- `GET /api/admin/mfa` gives `{"schema_version": "oiksys.mfa.v1", "required_people": ["<user_id>"]}`.
- `PUT /api/admin/mfa` with `{"user_id", "required"}` gives 200 with both. With `false` only this requirement goes: the
  others stay. 400 `invalid_request`, or `invalid_person` if they are not active and of the team. 503 `iam_unavailable`.
  The errors are `{"error": "<code>"}`.

**To require it, the accounts service has to confirm it first;** if it does not, nothing is saved. When it is no longer
required, it is saved first and the service is told afterwards, as many times as needed. `agente · administrar` is told
afterwards too, and until then the agents' pages already ask for it.

For somebody who administers, the portal does not trust that alone: it looks for `mfa` in the `amr` of each sign-in. An
accounts service that lets people enter with a passkey, without a password, has to put it there too, and only if the device
said that it had checked the person.

## The accounts gateway

What an installation puts between the portal and its accounts service. `OIKSYS_BFF_IAM_ORIGIN` is its origin, and
`OIKSYS_BFF_IAM_TOKEN_FILE` the private file with its key, of 32 to 256 characters of `A-Za-z0-9_-`. The portal sends
`POST <origin>/<order>`, in JSON, with `Authorization: Bearer <key>`:

| Order | Body | A good answer |
|---|---|---|
| `invitar` | `{"solicitud", "correo", "nombre", "admin", "invita"?}`. `admin: true` if the person needs the second factor from the start | `{"subject": "<uuid>", "expires_at"?}` |
| `reenviar` | `{"subject", "solicitud", "invita"?}` | `{"ok": true, "expires_at"?}` |
| `anular` | `{"solicitud"}`, that of the invitation | `{"ok": true}` |
| `grupo-mfa` | `{"subject", "opcional"}`. `opcional: false` requires the second factor. With `true` the portal no longer needs it; the gateway may still ask everybody for it | `{"ok": true}` |
| `logout` | `{"subject", "sid"}`. Only without Plane, each time somebody signs out, and when an account that is nobody's tries to come in. `sid` is the one of their sign-in, or `null` if the portal does not have it | `{"ok": true}` |
| `suspend` | `{"solicitud"}`, the original invitation ID. Without Plane, sign out all sessions and invalidate any unfinished enrolment, including an open browser flow. Preserve completed credentials | `{"ok": true}` |
| `company` | `{"name"}`, that of the company, of 1 to 60 characters | `{"ok": true}` |
| `notice` | `{"subject", "email"}`, only with `OIKSYS_BFF_IAM_NOTICES=1`. The current account must match both | [Work mail](oiksys-work-notices-v1.md), `{"retry": boolean}` |

- `subject` is the account, the `sub` of its sign-ins. `expires_at` is in milliseconds.
- **`invita` is the name of who sends it,** of 1 to 150 characters, for the mail to say it. It goes only with
  `OIKSYS_BFF_IAM_INVITER=1`, because a gateway that refuses fields it does not know would refuse the invitation: without
  that setting nothing changes for it. It is also absent when the portal has no name for that person. An invitation sent
  again carries the name of who sends it again.
- **`company` says what the company is called now,** for the sign-in page and the mails. It goes only with
  `OIKSYS_BFF_IAM_COMPANY=1`: each time the portal starts and each time the name [changes](oiksys-company-v1.md). An answer
  of 4xx is a no to that name and is not asked again. Anything else is tried again, after 3 seconds and then
  twice as long each time, up to a minute. No order goes while the one before has no answer.
- **The same order with the same `solicitud` is the same operation:** the gateway repeats its answer and does not send
  again. Both count: `anular` carries the `solicitud` of `invitar`, and is another operation.
- Two mails are still possible: if the mail server took the first and the gateway failed before noting it.
- Except for `notice`, it has 15 seconds, and must not redirect. 401, 403, 404, 429, 5xx or an answer that is not understood is «try later».
  Any other error is a refusal, and is not repeated.
- `logout` ends that session of the accounts service, or all those of the person when `sid` is `null`. **The portal does
  not say that somebody has signed out until the gateway confirms it:** any other answer is 503 `iam_unavailable`, and the
  person can press again. Whoever is refused for having no link reads the same whether the gateway answers or not: ending
  that session lets somebody else sign in from the same browser.
- The portal commits the local disable and queues `suspend` together. It retries until confirmed, including before
  reactivation. Repeating `suspend` clears current sessions and enrolment again. It sends no mail.

### For the accounts that existed before

`OIKSYS_BFF_ALTAS_RESEND=1` sends `reenviar` also for accounts that no invitation created. A gateway made only for
invitations is not enough. This one also:

- knows an account brought from Plane by its `subject`, though it has no invitation;
- **refuses by itself, with 409,** an account that is not active, was not brought from Plane, has signed in or has a
  confirmed second factor. The portal cannot see that factor.

The portal does not keep the `expires_at` of these.

### The one of the standalone server

The [standalone server](../install.md) brings its own gateway, for its Authentik. Besides the above:

- **It asks everybody for the second factor**, whatever the role or the person has. `grupo-mfa` is answered and changes
  nothing. A passkey counts as both, because it is a device and the face, the fingerprint or the PIN that opens it. The `amr`
  in this release of Authentik is `["user", "mfa"]` for a passkey and `["pwd", "mfa"]` for a password and a code.
- **The browser remembers only which page to open first.** After a successful passkey sign-in the portal sets
  `__Host-nexo-face=1` for a year (Secure, HttpOnly, SameSite=Lax, Path=/). It survives sign-out. The next successful
  sign-in with a password or an unrecognised method removes it. No identity or credential is stored in this cookie.
  The portal still starts at the provider's authorization endpoint. When `oiksys_face=1` is present the proxy changes
  only its redirect to the sign-in form, selecting the existing passkey page. An open session, explicit reauthentication,
  checks, lifetime and attempt limits work as before. The password alternative returns directly to the form.
- **An enrolment starts with a passkey, and offers a password and codes** on its first page and on the one that asks for the
  face. Each account has one of the two. The passkey is the whole enrolment: it signs the person in.
- **A device that has not checked the person does not count.** Authentik saves a passkey without looking at that, so the flow
  looks first: it does not save it and goes on with a password and codes. At the sign-in both refuse it.
- **Only the passkey of the last enrolment signs in.** The account keeps a note of it, which each recovery makes void, also one
  run on a release that does not know passkeys. One saved late, or left there by that release, opens nothing.
- **While a link waits, the account enters only by it.** A sign-in that was under way during `recover`, which sends its mail
  before it lets go of the account, does not reach the portal, does not spend the link and ends when the person finishes.
- A passkey belongs to the name of the sign-in, without its port. Several companies on one name share what the phone offers,
  and each one only takes its own.
- It takes `company` and keeps the name, so a restart of the service does not bring back the one of the site folder.
- It takes `invita`. The plain text and HTML invitation greet the recipient by their first name if known, say who
  invited them, to which company and what the device will ask. The button is followed by the single-use deadline
  in the installation's time zone and who can confirm the invitation. No external resources load. The name of
  the last inviter and the company form the display name of the sender. The SMTP address never changes.
  The gateway keeps that name and the issue time beside this invitation's expiry. A resend replaces them.
  With no inviter, including the first owner, it attributes the invitation to nobody. A recovery keeps its own
  warning and never names a previous inviter. For somebody who never entered, recovery sends a first invitation.
- Its links work once and last 24 hours, and are only in the mail: no log or event keeps them. Opening one spends nothing.
  The first prompt shows the pending account and, when known, who invited them and when. Switching to
  the instructions for a code app or back takes no time off the 15 minutes. Both show the account and explain
  that an open session will close. Submitting that prompt (**Abrir mi cuenta** or **Ya la tengo**) spends the
  link, and only one browser can. Every step looks again at whether the enrolment comes from the last
  link, so the earlier one stops working when another goes out.
- **What somebody leaves halfway is of no use to whoever sits down next.** After confirmation the enrolment goes on only
  in that browser, for 15 minutes, also after a reload or an answer that was lost. If what is lost is the answer that closes
  the session, the link is still good and the person starts again from the first page. It ends before that if somebody goes
  on with another link there, signs in, or leaves by «¿No eres tú?» or «Volver al portal». From then on the link, the history
  and the open tab say that the link no longer works and to ask whoever sent it for another. Nothing of a password or a
  second factor left halfway remains valid. An invitation that ends this way is still `sent`, so it can be sent again. The
  same holds for a link of `recover`.
- **Whoever loads that page again is not in with what the person chose.** The page of the code, loaded again or opened from
  the mail, asks for a password before anything else: the same or another, and the one typed last counts. The key of the
  code app stays the same. If the answer to the last code or to the face is lost, a reload within a minute ends the enrolment, and
  a later one starts it again from the first page. So during those 15 minutes, and if nobody does any of the above, whoever
  uses that browser can still finish with a face, a password or codes of their own, and then what the person had chosen does not open
  the account. A page of the code that is still open on the screen takes a code without a password: nothing tells the
  person from whoever sat down after them.
- Behind [Tailscale Serve](../install.md#private-access-through-tailscale-serve), invitation and recovery links and
  the issuer use the HTTPS sign-in port. The return address uses the HTTPS portal port on the same host.
  Delivery requires STARTTLS with certificate verification and SMTP authentication. Only the
  [lab](../tailnet-lab.md) keeps mail in its own inbox.
- The first owner is linked once, in an empty database. No account is linked by its address.
- `anular` deletes the name, the address, the password, the passkey and the second factor, and keeps a disabled account with the
  `solicitud`, so that a late retry invites nobody.
- Opening an invitation or recovery link leaves existing sessions alone and names its account. Confirming signs this
  browser out of Authentik and of [the portal](#leaving-the-portal-before-an-enrolment) before it asks for a face or a password.
  Whoever stops at any later step and opens the portal reaches the sign-in. The other devices of whoever was signed in
  stay as they were.
- **The face, or the last code, of an enrolment signs that person in,** in that browser, with the second factor in the `amr`, and takes
  them to the portal. It is one request with the end of the link. If the answer to that one is lost, the link no longer works and they
  sign in with what they have just chosen.
- **What somebody types goes to the account of the link in their own tab, or to none.** A browser holds one enrolment or
  sign-in at a time, whatever the tab, so opening another link or the sign-in page replaces the one that was halfway.
  Each step checks, before it shows or saves anything, that the enrolment in progress is the one of the link in that tab
  and that nobody has signed in since. If not, it saves nothing. The tab goes back to its first page, says why and can
  finish from there, unless its link was already spent and the enrolment has ended as above.

#### Leaving the portal before an enrolment

The portal's session is a cookie of its own address, and only that address can remove it. After confirmation, Authentik
sends the browser to `GET /auth/oidc/leave?state=<state>&proof=<proof>` of the portal.

- `state` is `<expiry>.<random>`: ten digits, the second when it expires, five minutes later, and 43 characters of
  `A-Za-z0-9_-`. `proof` is the HMAC-SHA256 of `leave:<state>` in hexadecimal, with the secret of the OIDC client that both
  already share, so nobody without that secret can make one. It is not tied to a browser: whoever confirmed has
  one that, until it expires, closes the portal's session wherever it is opened. It does nothing else.
- The portal ends the session of that browser, also an emergency one, and any sign-in left halfway, removes both cookies
  and answers 303 to `/if/flow/company-activate/?state=<state>` of the accounts service. With no session it answers the same.
- An absent, altered or expired proof is 400 `invalid_request` and changes nothing.
- The portal receives neither the link nor whose account it is. The address exists only without Plane.
- Without Plane, a sign-in that cannot finish because another tab replaced it, this address ended it, five minutes passed
  or the accounts service did not answer gets 303 to `/?aviso=entrada-sin-acabar`, which says to press «Entrar» again. If
  that browser has a session open, it still gets 400, 401 or 503, so nobody is sent to the home page of another person.

#### Recovery by the operator

It takes one more order, `recover`, with `{"subject", "email", "solicitud"}`. The portal never sends it: the server's
operator does, with `oiksys recover <address>`, for somebody who lost their phone or their password.

- It needs an active, linked person and the address of their invitation. The original owner may also be disabled or
  unlinked. Only the original installation address and the subject from the first owner link qualify. A conflict stops recovery.
- It closes their sessions, deletes their password, their passkey, their second factor and their earlier links, and sends another link.
  The portal first commits session closure and a pending request. If delivery fails, the gateway rolls back its changes.
  `oiksys status` reports pending requests. Each explicit retry keeps the pending recovery but assigns a fresh
  delivery ID, replacing any earlier link even if it expired, was consumed or lost its flow during a restart.
  Confirmation closes any intervening sessions, repairs the owner's status and link if needed and clears the pending
  record in one transaction. Disabling a person cancels their pending recovery.
- The record of identities keeps `recovery_requested` and `recovery_sent`, with `host` as the author, and neither the link
  nor the address.
