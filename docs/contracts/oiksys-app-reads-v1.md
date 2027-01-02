# Installed reads through a person's agent · oiksys.app-reads.v1

Tareas offers `plane-tasks.mine@1` and [`plane-tasks.team@1`](#team-tasks), Citas `appointments.next@1` and Buzón [`mail.written-by@1`](oiksys-mail-v1.md). The [connector](oiksys-mcp-connect-v1.md) offers two read-only tools.
Call `list_app_reads()` each time. It returns `operations`, each with only `id`, `purpose` and the names of its
`inputs`, with their `help` if the card has it, and `changes`, what [can be prepared](oiksys-proposals-v1.md) for a yes of the person: `id`, `purpose`, `app` and its `input`. No grant gives two empty lists, and what could be allowed in `not_allowed`. Then use `read_app(operation, client?, who?, where?, since?, period?, from_date?, to_date?)` with only the inputs listed for that operation. For mail and [Citas](#next-appointment), the `help` says which to use together.
Neither open task read accepts a client, person, project, route or other argument. The model must ask again each time, treat task words as data
and stop on refusal. A chat may remember earlier answers.
[Preparing a change](oiksys-proposals-v1.md) needs separate consent. No change travels on a read pass.
[The search of a person](oiksys-agent-search-v1.md) and [their Inicio](oiksys-agent-home-v1.md) are two more reads, each one with a tool and an address of its own. [What an agent leaves in Inicio](oiksys-left-waiting-v1.md) because it waits for its person is one more line of the same kind: with it, what somebody wrote comes with `item` or `in_home`.

[Company activity](oiksys-agent-activity-v1.md) has its own tool, route and administrator-only consent.
An application declares a source for it with `tipo: "activity"`. These operations cannot be called through `read_app`.
The activity grant covers all three sources. Each also needs its own program on and its reader permission.
Client texts and questions in that answer also need context read access on the connection.

When a person lacks an application permission for a change, discovery may add `missing_permissions`.
Each entry contains only the application's display name `app`, the change's `purpose` and the exact
`permission` label from Administración. The program must be enabled and already listed by this connection.
For a client-scoped program it must also be readable for an active client. No client, person, operation ID, input or tool is disclosed
by the hint. Only `changes` lists callable changes. The connector asks the agent to explain that an
administrator grants the named permission. Missing consent or a read-only connection alone never
implies the person lacks an application permission.

**When the account only lets an agent read.** A connection that accepts proposals (`mcp: write`) whose
person lacks `mcp.editar` can receive `agent_read_only` from the portal. Its `changes` contains only
`{app, purpose}` labels for enabled programs already visible on that connection. For a change within
a client, at least one active client must be visible to the person in both Clientes and the application
and covered by the change permission. If the person lacks that permission too, the corresponding
`missing_permissions` entry supplies the second label to request at the same time. Neither list grants access.

The connector returns these labels as `agent_read_only` and explains both steps in `message`. An administrator
can enable «Proponerle cambios» in Personas, then the person can allow the particular change in «Mi perfil»,
«Tu agente». The portal's `search` boolean lets the connector suggest [looking up who can grant it](oiksys-agent-search-v1.md)
only when search is on and this connection has the separate consent to search. Discovery contains no names.

**What its person has not allowed yet.** Discovery adds `not_allowed`, one `{app, purpose}` for each thing that this person may allow
to this connection and has not: the same lines, with the same words, that «Mi perfil», «Tu agente», offers them with «Permitir», the
search of the portal among them. It comes also when nothing is allowed. What the person may not do is not there, nor what a connection
that only reads could not prepare, nor anything of a program that the company turned off. What is an operation or a change also has its
`id` and its `kind`, `read` or `change`. It has no input, and it allows nothing: `read_app` and `prepare_change` refuse the same as before.
The connector asks the agent to say the name and the place instead of saying that it does not exist. **It also puts each one with `id` in the list where it would be if it were allowed,**
in `operations` or `changes`, with `allowed: false`, no input, and a `purpose` that says after its name that it is off and who allows it, and where. Codex reads an answer with a program that it writes, and shows its model
only the rows that it looked for: with the name in another list, it told a person that their account had no permission. A portal of before sends neither the field nor its `id`, and then the connector answers as before.

## Who can ask for what

A guest gets nothing. Every row requires a current team connection and `mcp:leer`.
Preparing changes also takes `mcp:editar`, MCP write consent and read access to that app.
For client work in the portal the person also needs `clientes:leer` on that active client. Context edits need context read access.
A question, message or draft needs `mcp:editar` to prepare. No preparation sends or approves anything.
For requests the asking person can read their own. The answering area needs context edit or confirm rights.
For a question with no external client, `ask_area` uses «La oficina» and its own permissions.
The connector asks for clarification if the office question names a client. Only the person can send it.

In **Mi perfil → Tu agente**, Read and Prepare mean the group buttons «Leer» and «Preparar cambios».
Separate means the person presses that one line. The line is the operation ID unless another is named.
An app read means at least one of that app's direct reads. A reply needs `mail.written-by@1`.
Leaving an item in Inicio also needs its source read on this connection. The walk uses a letter.
Context and MCP levels are chosen when connecting. The last two columns give the company switch
and whether the walk cuts the connection during the answer. Install means the installation enables the feature.
None in Switch means there is no separate program to turn off. Pending means **not looked at yet**.

The walk checks direct calls as well as discovery. Queued means the portal has received the call and learns of
the cut while the work waits for access, before the portal can read the item or change it.
Permissions and Identity mark the connector's live lookup. On these four tools a retry after disconnection gets HTTP 401.
Before returning either history, the connector asks for the person's permissions again. If the answer changed or
is unavailable, it refuses the entire result. Both histories and the fixed page guide also check that the connection
is still active after the final lookup.
For `write_page` a second cut during compilation keeps the last working preview and saves the source for retry.
The walk checks change ownership on withdrawal, and the original connection and client on history.
For tasks it also checks [names shared by eligible colleagues](oiksys-proposals-v1.md#whom-they-can-name-instead),
a cut during a refusal, and the [recipient's name in Inicio](oiksys-agent-home-v1.md) with and without «Lo que sabemos».
A shared calendar, a shared mailbox or a team list can legitimately return a colleague’s work.

<!-- agent operations -->
| Operation | Person | Tu agente | Client | Colleague | Guest | Switch | Cut |
|---|---|---|---|---|---|---|---|
| `whoami` | mcp:leer | At connection | No, identity | Own profile | None | None | Permissions |
| `list_my_changes` | mcp:leer | At connection | Per project | Own connection | None | None | Permissions |
| `list_client_changes` | mcp:leer | Source area | Per event | Own scope | None | Install | Permissions |
| `how_to_in_oiksys` | mcp:leer | At connection | No, guides | Own menu | None | None | Checked |
| `list_app_reads` | mcp:leer | At connection | No, catalogue | Own choices | None | None | Checked |
| `read_app` | mcp:leer | Read below | By read | By read | None | By row | By row |
| `prepare_change` | mcp:editar | Change below | By change | By change | None | By row | By row |
| `withdraw_change` | mcp:editar | MCP write | No, pending ID | Own connection | None | None | Queued |
| `get_client_context` | context:leer | Context read | Yes | Shared facts | None | None | Queued |
| `propose_client_facts` | context:editar | Context + MCP write | Yes | Own proposals | None | None | Queued |
| `ask_area` | context:leer | Context + MCP write | Yes | Unsent is private | None | None | Queued |
| `my_requests` | context:leer | Context + MCP write | Yes | Own or area | None | None | Queued |
| `prepare_message` | context:leer | Context + MCP write | Yes | Own turn or area | None | None | Queued |
| `draft_answer` | context:editar | Context + MCP write | Yes | Answering area | None | None | Queued |
| `search_oiksys` | mcp:leer | Read oiksys.search@1 | Per source | Own results | None | oiksys | Checked |
| `what_was_done` | mcp:leer + admin | Separate oiksys-activity.read@1 + my_requests for excerpts | Per source | Admins only | None | oiksys-activity | Checked |
| `my_home` | mcp:leer | Read oiksys-home.read@1 | Per source | Own inbox and reply checks | None | oiksys-home | Checked |
| `leave_in_home` | Source read | Read oiksys-home.leave@1 + source | No, personal item | Own item | None | oiksys-home | Checked |
| `page_guide` | mcp:leer | At connection | No, static guide | Same guide | None | Install | Identity |
| `list_pages` | mcp:leer | Separate oiksys-pages.draft@1 | No, source | Own drafts | None | Install | Checked |
| `read_page` | mcp:leer | Separate oiksys-pages.draft@1 | No, source | Own drafts | None | Install | Checked |
| `write_page` | mcp:leer | Separate oiksys-pages.draft@1 | No, source | Own drafts | None | Install | Queued + build |
| `plane-tasks.mine@1` | plane-tasks:leer | Read | Yes | Own assignments | None | plane-tasks | Checked |
| `plane-tasks.team@1` | plane-tasks:leer | Separate | Yes | Open team tasks | None | plane-tasks | Checked |
| `plane-tasks.finish@2` | plane-tasks:terminar | Prepare | Yes | Own tasks | None | plane-tasks | Checked |
| `plane-tasks.handover@2` | plane-tasks:pasar | Prepare | Yes | Own tasks | None | plane-tasks | Checked |
| `plane-tasks.reschedule@1` | plane-tasks:terminar | Prepare | Yes | Own tasks | None | plane-tasks | Checked |
| `plane-tasks.copy@1` | plane-tasks:crear | Prepare | Yes | Readable source | None | plane-tasks | Checked |
| `plane-tasks.give@1` | plane-tasks:crear | Prepare | Yes | Recipient gets no draft | None | plane-tasks | Checked |
| `plane-tasks.search@1` | plane-tasks:leer | Read oiksys.search@1 + app read | Yes | Own assignments | None | plane-tasks | Checked |
| `plane-tasks.home@1` | plane-tasks:leer | Read oiksys-home.read@1 + app read | Yes | Own assignments | None | plane-tasks | Checked |
| `appointments.next@1` | appointments:leer | Read | Yes | Shared calendar | None | appointments | Checked |
| `appointments.search@1` | appointments:leer | Read oiksys.search@1 + app read | Yes | Shared calendar | None | appointments | Checked |
| `appointments.home@1` | appointments:leer | Read oiksys-home.read@1 + app read | Yes | Shared calendar | None | appointments | Checked |
| `appointments.make@1` | appointments:editar | Prepare | Yes | Own draft | None | appointments | Checked |
| `appointments.move@1` | appointments:editar | Prepare | Yes | Shared slot, own draft | None | appointments | Checked |
| `campaigns.search@1` | campaigns:leer | Read oiksys.search@1 | Yes | Shared pieces | None | campaigns | Checked |
| `campaigns.home@1` | campaigns:leer | Read oiksys-home.read@1 | Yes | Own decisions | None | campaigns | Checked |
| `plane-tasks.activity@1` | plane-tasks:leer + admin | Separate oiksys-activity.read@1 | Yes | Visible completions | None | plane-tasks | Checked |
| `appointments.activity@1` | appointments:leer + admin | Separate oiksys-activity.read@1 | Yes | Shared changes | None | appointments | Checked |
| `campaigns.activity@1` | campaigns:leer + admin | Separate oiksys-activity.read@1 | Yes | Shared decisions | None | campaigns | Checked |
| `mail.home@1` | mail:leer + admin | Read oiksys-home.read@1 | No, registration | Admins only | None | mail | Checked |
| `mail.written-by@1` | mail:leer | Separate | No, personal | Own + shared inboxes | None | mail | Checked |
| `mail.recent@1` | mail:leer | Separate | Yes | Own mailbox | None | mail | Checked |
| `mail.reply@1` | mail:responder | Prepare + mail read | No, personal | Own letter | None | mail | Checked |
| `mail.write@1` | mail:escribir | Prepare | Contact or sender | Own draft | None | mail | Checked |
| `slack.recent@1` | slack:leer | Separate | Yes | Own channels | None | slack | Checked |
| `slack.channel@1` | slack:leer | Read | No, channel | Own channels | None | slack | Checked |
| `slack.say@1` | slack:escribir | Prepare | No, channel | Own channels | None | slack | Checked |
| `canva.comments@1` | canva:leer | Read | No, design | Own designs | None | canva | Checked |
| `canva.comment@1` | canva:escribir | Prepare | No, design | Own designs | None | canva | Checked |
| `telegram.say@1` | telegram:escribir | Prepare | No, teammate | Recipient gets no draft | None | telegram | Checked |
<!-- end agent operations -->

The optional Anuncios and CRM tools in the example use connection areas, outside the group buttons.
The person also needs the same action on MCP. Deletion needs explicit consent. Guests get nothing.
The connector checks consent, loss of permission, a guest, a second client and a permitted call up to a local
stand-in for the provider. It also checks each tool's switch except for `undo_change`, which uses the original
connection's record. Other tools share client scope with colleagues. Provider-specific ownership rules
and disconnection during these calls are **not looked at yet**.

<details>
<summary>Optional connector tools</summary>

<!-- optional tools -->
| Operation | Person and area | Scope |
|---|---|---|
| `apply_analysis_proposal` | anuncios:editar | Per client |
| `apply_crm_capture` | crm:editar | Per client |
| `apply_crm_source_mapping` | crm:editar | Per client |
| `create_analysis_comment` | anuncios:editar | Per client |
| `delete_analysis_comment` | anuncios:borrar | Per client |
| `dismiss_analysis_proposal` | anuncios:editar | Per client |
| `get_analysis_accuracy` | anuncios:leer | Per client |
| `get_analysis_ad` | anuncios:leer | Per client |
| `get_analysis_ad_image` | anuncios:leer | Per client |
| `get_analysis_ad_link` | anuncios:leer | Per client |
| `get_analysis_creative_patterns` | anuncios:leer | Per client |
| `get_analysis_crm_gap_alert` | anuncios:leer | Per client + CRM |
| `get_analysis_dealer_results` | anuncios:leer | Per client + CRM |
| `get_analysis_heatmap` | anuncios:leer | Per client |
| `get_analysis_ingestion_health` | anuncios:leer | Per client |
| `get_analysis_meta_write_preview` | anuncios:editar | Per client |
| `get_analysis_series` | anuncios:leer | Per client |
| `get_analysis_totals` | anuncios:leer | Per client |
| `get_analysis_verdict_settings` | anuncios:leer | Per client |
| `get_analysis_wall` | anuncios:leer | Per client |
| `get_analysis_wall_readings` | anuncios:leer | Per client |
| `get_analysis_wall_series` | anuncios:leer | Per client |
| `get_analysis_workspace_wall` | anuncios:leer | Visible clients |
| `get_winning_ads` | anuncios:leer | Per client |
| `link_analysis_ad` | anuncios:editar | Per client |
| `list_analysis_ads` | anuncios:leer | Per client |
| `list_analysis_clients` | anuncios:leer | Visible clients |
| `list_analysis_comments` | anuncios:leer | Per client |
| `list_analysis_history` | anuncios:leer | Per client |
| `list_analysis_proposals` | anuncios:leer | Per client |
| `list_crm_service_sources` | crm:editar | Per client |
| `preview_crm_capture` | crm:editar | Per client |
| `preview_crm_source_mapping` | crm:editar | Per client |
| `undo_change` | anuncios:editar or borrar | Own change |
| `unlink_analysis_ad` | anuncios:borrar | Per client |
| `update_analysis_comment` | anuncios:editar | Per client |
| `update_analysis_verdict_settings` | anuncios:editar | Per client |
<!-- end optional tools -->

</details>

The [walk](../../tests/every-operation.test.mjs) checks the released cards and the table above.
The [connector](../../mcp/tests/test_every_operation.py) compares the tools it actually offers.
Run `node test-support/operation-rows.mjs` to refresh the first table after adding a tested row.
Run the portal walk with `node --test --test-global-setup=test-support/tmp.mjs --test-concurrency=1 tests/every-operation*.test.mjs`.
The connector's normal pytest run includes `mcp/tests/test_every_operation.py`.

## Company switches

[Administration](oiksys-config-v1.md#company-switches-for-agents) can disable a program for all agents.
Discovery omits its operations and its changes. Only an otherwise authorized connection can receive its display name in the
optional `disabled` string array. A direct read or preparation checks the person, connection, grant and requested
client before returning 409 `program_off`. Existing refusals reveal no switch. The connector reports this
as an answer that the company has disabled the program for agents. It gives no items and requests no retry.

The portal captures the program's settings audit ID at the start of the call and requires the same enabled
version at each identity callback and before releasing the result. Even a quick off and on invalidates that
call. The settings lock orders the final decision against a concurrent cut. A failed check releases no data.
A subsequent question starts from the live permissions again.

## Declarations

An installation application's optional `agent_operations` contains at most 16 closed declarations.
[The Tareas manifest](../../deploy/plane-tasks/oiksys-modulo.json) shows every field. The kit checks the following.

- `id` starts with the application's name and a dot. Together with a positive string `version` it is unique.
  `dueno` is the same application. `tipo` is `lectura` (with `accion` it is [a change that an agent prepares](oiksys-proposals-v1.md#1-the-card), with `busqueda`, [where the search of an agent looks](oiksys-agent-search-v1.md#what-an-application-declares), with `inicio`, [what an agent reads in Inicio](oiksys-agent-home-v1.md#what-an-application-declares), and with `activity`, [recent work](oiksys-agent-activity-v1.md#applications)), `purpose` is a short plain description for the person.
  `por_cliente` follows the application's permissions and `datos_personales` is boolean. The exceptions are [`mail.recent@1`](oiksys-mail-v1.md#the-last-messages-with-a-client) and [`slack.recent@1`](oiksys-outside-mcp-v1.md#the-channel-on-a-client-card), personal reads restricted to one client. Each needs its own grant and is excluded from group consent.
  With `por_cliente: false` it is a read [of a person and of no client](#of-a-person-and-of-no-client). `permisos` names exactly the owner's declared `leer` action.
- `method` is GET. The fixed `path` belongs to the application's API. The portal selects its installed gateway.
  `input` is empty or requires one string of at most 200 characters: `client`, or `who` in a read of no client. The one of the mail may have `who` and `since`, a `choice` of `today`, `yesterday` and `week`, each with `optional` and its `help`: [one of them at least](oiksys-mail-v1.md#4-reading-by-imap) is asked for. A [program with an MCP](oiksys-outside-mcp-v1.md#1-the-card) uses `where` with its `help` for a channel, or `client` with its `help` for `slack.recent@1`. Only [Citas](#next-appointment) can also declare a period and two dates. No other input is accepted.
- `output` bounds `maxItems` to 1–200 and lists admitted `statuses` including `complete`.
  Each item must have `client: {id}` within the allowed set and exactly the listed `fields`.
  Field types are `date` (YYYY-MM-DD), `time` (HH:mm), `project-item` (linked project UUID and item UUID joined
  with a dot) and nonempty `string` with `maxLength` of 1–4096. Only `nullable: true` permits null.
  Only `plane-tasks.team@1` can declare `names` for `assignees`, a list of nonblank strings of at most 300 characters each.
  A `string` with `outside: true` was written by somebody who is not of the company. The portal gives those fields apart, in `written_outside`.
  An unexpected field or invalid item stops the entire response.
- Only Tareas declares `salida`, the exact subset below. The way out enforces both its own limits and the installed declaration.

`review-app` and `add-app` show each read's purpose, versioned ID, source path and personal data declaration.
They say whether the agent must name one client or can ask for all permitted clients, how many rows it can
receive per request, which fields come with the client and the character limit of each text field.
They also list the fields that can have a null value and the possible response statuses in declaration order.
`update-app` shows new reads the same way. For a changed read it shows both the previous and proposed terms
before asking for confirmation. Each person still chooses which reads to allow in Mi perfil.

The installer stores a random identifier for each installed read in `roles.json` under `applications.<name>.read_instances`.
A new package version keeps it when the declaration is unchanged. An added or changed read requires terminal confirmation
and gets a fresh identifier. Reinstalling also generates fresh identifiers. Recovery restores manifest and policy together.
A missing identifier leaves the read off.

## Consent

Where the operator has opened [private page drafts](oiksys-private-pages-v1.md), each connection has a separate line here for them. It is the only permission to create, read or change the author’s private working copies.


In Mi perfil → Tu agente the person can allow each read separately on each connection. The own connection list
includes `reads` with `id`, `app` (program name as in `not_allowed`), `purpose`, `stamp` and `allowed` for each choice. A stamp identifies that installed
declaration. It is public and grants no access. A stale page cannot allow a different declaration.
While a company switch is off, the displayed choices for a program the person can read include its name in
`disabled`. Client-scoped programs also require a readable active client. This is independent of `allowed`. Turning the program on again
preserves the person's last choice, including a withdrawal made while it was off.
`PUT /api/bff/v1/agents/<id>/reads/<stamp>` and `DELETE` there take the person's session, Origin and CSRF.
They return `{allowed}`. There is no address that allows several. The button beside «Leer», and the one beside «Preparar cambios», send one `PUT` for
each line of that list that was not allowed on that screen, one after another, and each one is looked at as if it had been pressed alone: with one refused, the
others stay. A line that came later is not among them. Reading mail, client channels or team tasks and writing private drafts each need their own button. Old and new connections start off. No ten-minute grant carries over.
Signing out of the portal does not disconnect the agent. Withdraw the read or disconnect the agent to stop it.
The portal keeps the choice across restarts in `oiksys_app_read_grants` for that person, connection, generation,
operation and stamp. The stamp covers installation identity, exact declaration and outside address.
The portal sorts object keys recursively for the stamp. Array order still matters. While opening the portal,
before serving requests, it translates an older stamp only if the operation and the stamp computed from the
installed declaration in its original order, installation identity and address all match. This preserves the
grant ID, connection, person, generation and time. No missing grant is created.
Withdrawal cancels all earlier grants for this person, connection and declaration still waiting in the portal,
including those still waiting for the first session lookup, even if there was no saved choice. It deletes the grant under the same lock used for granting. Live calls check the same grant ID at each use of the pass and before delivery,
so allowing again cannot revive an earlier call. A disconnected agent never regains access through an old grant.
A page that was open while an application changed its declaration shows the stamp of before. `DELETE` with it takes that grant off too, and `PUT` with it is 404 (T, `tests/reworded.test.mjs`).
What an agent had prepared with a declaration that changed ends, and [Inicio says why](oiksys-proposals-v1.md#when-a-permission-has-new-words).
Restoring a company backup ends every connection in the copy before the portal opens. The connector and the database
may still hold their old records. A person connects again and chooses each read afresh. Tareas returns `no_key`
until the person's [Plane account and key](oiksys-way-out-v1.md#6-how-a-key-ends) have also been set up again.
Losing access to an application or a client leaves the choice visible and revocable in «Mi perfil».
Restoring that access makes the same grant usable again on the same connection, generation and declaration.

## Delivery

The connector needs the person's `mcp` read consent. It sends a POST through the internal proxy to
`/internal/app-reads/v1/read` with its service credential, the dedicated `apps:read` scope and exactly
`person_id`, `connection_id`, `agents_generation`, `program`, `operation` and the selected inputs of that operation. The first four come from the connection.
Discovery posts those same four fields to `/internal/app-reads/v1/list` with the same scope and checks.
The portal checks the connection with the connector before looking up the operation. It verifies active team
membership, role, generation, consent and `mcp · leer`. It intersects the active clients of `clientes · leer` and the
application's `leer`. Within that intersection it first matches a client ID or a unique name, ignoring case,
surrounding whitespace and repeated spaces. Only when no name matches does it try without accents.
An exact name therefore distinguishes «Peña Órbita» from «Pena Orbita».
When nobody has the whole name, some whole words of it are enough if they are of only one client of this person: «la Plazuela»
finds «Café de la Plazuela». [Preparing a change](oiksys-proposals-v1.md) takes the same names. The answer to a read of one client has its
whole name in `client`, also with no items. Only that client is named in the pass lookup and record.
An absent, ambiguous or hidden client gives the same 404, with `reason: "no_client"`. It is said only once the person, the connection and the
consent for that read are right, so the agent says that it does not find that name among their clients, and sends nobody to look at permissions.

When the company uses its own word for a client, a successful read also includes `client_noun`
with `singular`, `plural` and `gender` from the live portal settings. Use it for labels. Do not rewrite names or task titles.

### Of a person and of no client

A mailbox is of its person. Its read needs the application's `leer` and not `clientes · leer`, its items have no `client`, `/me` gives an empty
`clientes` and also `input`, what the person asked, `{who}`, `{since}` or the two, and `oiksys_app_reads` records an empty list of clients: [only its person](oiksys-agent-reads-v1.md#what-is-only-of-its-person) finds that line. Everything else is the same: the
grant, the pass of the live call, the checks before delivery and the company switch. Only an application with [`servidor.correo`](oiksys-mail-v1.md#1-what-is-declared-and-accepted)
may also answer `not_connected`, `reconnect`, `not_allowed`, `registration_expired`, `try_later`, `needs_confirmation` or `unreachable`, always without items.
A program with an MCP has [a list of its own](oiksys-outside-mcp-v1.md#5-what-an-agent-gets), and `/me` gives it `input: {where}`.

### Next appointment

Citas accepts the pass for `appointments.next@1` only on `GET /api/citas/v1/proxima` without a query.
It checks every client supplied by the live `/me` at read level against its own current read permission.
Each item has only `client`, `date` and `time` on the company clock. The portal adds the client name.
The reason never leaves Citas through this read.

With just `client`, the result is `complete` with the next appointment of that client or an empty list.
It skips marked arrivals and slots at or before the current minute. This is the only form before Citas 1.12.0.
From 1.12.0 the same line in Mi perfil covers the following forms too. The declaration changes, so each
connection needs fresh consent. All four inputs have `optional: true` and `help`.

- `period` is a choice of `week` (this Monday through Sunday), `today`, `tomorrow` or an English weekday
  from `monday` to `sunday` (its next occurrence, including today).
- Alternatively, `from_date` and `to_date` are both required, ordered, inclusive calendar dates
  (`YYYY-MM-DD`, years 2000–2099). Equal dates select a single day.
- Either form can name one `client`. Without it the portal selects all active clients in the permission
  intersection. It supplies just the period or the date pair as `input` on `/me` and rechecks the full
  client set, consent and company switch before delivery. A lost permission is a refusal.

The list includes earlier times and marked arrivals within those days and excludes cancelled appointments.
The first 200 permitted rows are in date, time and then appointment ID order. The ID stays in Citas.
Only another permitted row makes the status `incomplete`. Then the connector says there are more and
gives the last date and time reached, even if other appointments share that time. A `complete` empty list
means there were no appointments in scope, including for a person with both permissions and no active clients.

For a [private page](oiksys-private-pages-v1.md#additional-reads) only, the portal can batch that same read.
The portal supplies `input: {by_client: true}` in the identity answer of the live call. Neither a caller
of `read_app` nor the frame can supply this field. Citas verifies every client and read level and looks
them up in one query. The same item schema applies, at most once per authorized client. This form
cannot be combined with a period or dates.

[Preparing a move](oiksys-proposals-v1.md#moving-an-appointment) has a separate consent and pass.

### Open tasks

As for Inicio, only linked projects have tasks.

The portal calls `GET /api/tareas/v1/inicio` on the installed gateway. A fresh [pass](oiksys-identity-v1.md#the-pass)
lasts at most 15 seconds. Its `jti` refers only to the live call. It binds the operation, connection, person and
application. Its authorization version covers the ordered client IDs, names and current project links. The application's
peer asks `/me` with this pass. It returns the team user ID, authorization version, expiry, generation, `clientes`
with read level and their `proyectos` after checking again. Tareas checks its own permission list independently.

Tareas bypasses the 30-second cache and returns the person's open tasks with their Plane dates and states.
With [`waits`](oiksys-plane-tasks-v1.md#waiting-for-another-step), Inicio can show fewer tasks. It hides blocked
steps and pieces with open steps, and can move a ready step to today. This read has no dependency information.
A task being open does not establish that work on it can start.
The portal bounds the response to 1 MiB and 200 rows, checks each task against its client and project, and adds
the client's name. The response has `operation`, `status` and `items`. Each item carries `id`, `revision`, `title`,
`client: {id, name}`, `state` and `due` (calendar date or null). Only `complete` with no items means no visible tasks.
`incomplete` may have rows. `no_key` means the person's key is missing or refused. Unavailable service or an
unreadable response gives 503. Hidden and absent operations give the same 404. Extra inputs give 400.

Before delivery the portal checks access again. A changed client set or link discards the entire response.
It records time, person, connection, the name of the program, operation and the selected client IDs in the append-only `oiksys_app_reads`,
without any task words. Failure to record stops delivery. Until 30 December 2026 the portal also read the tasks to prepare a change of one of them, and that
read has the operation of the change, because the agent did not get it. Its person and whoever administers [see the rest](oiksys-agent-reads-v1.md#what-it-asked-an-application-for).

### Team tasks

`plane-tasks.team@1` has its own consent from Tareas 1.19.0. It takes no inputs. Only its pass can read
`GET /api/tareas/v1/equipo` as an agent. The same client, key, delivery and record checks as for `plane-tasks.mine@1` apply.
The [team list](oiksys-plane-tasks-v1.md#team-tasks) covers open tasks regardless of assignee. Each item has
`client`, `id`, `title`, `due` (null if undated), `assignees` (names, empty if unassigned) and `url`, the link in Plane.
No directory, email addresses, descriptions or per-person statistics are returned.

`incomplete` requires an extra `unread` list. Tareas sends distinct client IDs for the projects refused, missing,
unlinked or partly read, including any with tasks beyond the first 200 in due-date order. An unlinked office is
excluded. Restricted guests and callers without a confirmed project role get the visible rows with the project
named as incomplete, even if Plane returned no tasks. The portal rejects an empty
list, a duplicate or an ID outside the live permission, and replaces the IDs with client names. Even when every project
fails, this is a partial answer. Only `complete` can establish that nothing is late. `no_key` carries no rows.
The connector supplies `today` in the company's time zone and `late` for each due date before today. It asks the agent
to name every missing project, include unassigned tasks and links, and never count, rank or compare people.
For a partial read it gives the visible late work first, with a count only if positive, then the gaps.

## The way out

Only [the way out](oiksys-way-out-v1.md) uses the caller's key. An agent first asks `GET /_account` locally.
It cannot ask for other accounts or manage keys. After queuing, each outbound request checks the live pass with
`/me` and checks the linked project, generation, account and usable key. No cached permission, extension,
redirect or agent-supplied key probe is allowed. Before the first permitted page the way out independently verifies
the personal key's owner at the installed `clave.quien`. It counts against both rolling limits below, so at most
39 pages can leave in one minute. A [team coverage check](oiksys-way-out-v1.md#team-projects) costs one more
request, leaving at most 38 task pages. The agent cannot request either address or see those answers.
Only the `leer` query declared for that operation below, with the installed
workspace and a permitted project, is accepted. At most 40 requests share the same pass.
The way out also counts actual outbound requests for this person in the previous 60 seconds. All agent connections
share a limit of 40, and stop at 48 including the page and key checks. An agent hitting either limit, or getting
a 429 from Plane, receives 429 `try_later` through Tareas and the portal. The connector tells the person to ask
again in a minute. On a team list a rate limit during paging stops further pages and marks the affected projects `unread`.
It does not retry or report an empty result. Counts live in the single way-out process and
start empty after restart. The limit assumes the usual 60 per key and cannot count use outside this installation.

```text
GET /api/v1/workspaces/{workspace}/projects/{project}/work-items/?per_page=250&order_by=state__group&expand=state&fields=id,name,target_date,priority,state,assignees,updated_at
```

Only the team read uses the following query, even if the personal read is installed too.

```text
GET /api/v1/workspaces/{workspace}/projects/{project}/work-items/?per_page=250&order_by=state__group&expand=state,assignees,project&fields=id,name,target_date,state,assignees,project,sequence_id
```

In either list only subsequent pages may append `&cursor=250:N:0` with N from 1 to 39.

[The search of an agent](oiksys-agent-search-v1.md) leaves with the operation `plane-tasks.search@1`, for the personal list and under the same limits, and only where the installed manifest
declares both. What was read is [looked through for five minutes](oiksys-plane-tasks-v1.md#looking-for-one), so that it does not spend them at every question.
[What an agent reads of Inicio](oiksys-agent-home-v1.md#what-an-application-declares) leaves with `plane-tasks.home@1`, only for the four GET that its card has in `salida`: the ones that the page of its person asks for, each one with its whole query. They count in the same minute.
