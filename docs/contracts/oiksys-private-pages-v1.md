# oiksys.private-pages.v1

A member of the team can ask a connected agent for a private preview and try it as Vera or Leo.
A second, independent choice lets only the author try it with clients the writing connection may read at that moment.
Both choices start off. Nothing is handed in or published. No draft can write or keep what somebody enters.

## Opening it

The operator runs `oiksys open-drafts` in an installation with the [agent connector](oiksys-agent-connections-v1.md).
`oiksys close-drafts` hides the four tools and stops serving previews. The decision is
`PAGE_DRAFTS` in the installation settings, separate from the decision about published tools.
A release without support does not open it. Closing it retains the drafts and grants until withdrawn or expired.

Each connection needs its own [consent](oiksys-app-reads-v1.md#consent),
**Ver qué páginas tengo y crear, leer y cambiar mis borradores con datos inventados**,
`oiksys-pages.draft@1`, in Mi perfil → Tu agente. The person must still be a current team member
with MCP read access and the connection still current. This grant permits writing the private working
copy only. It grants no action on a client, a colleague, an application or a published tool.
No administrator exception. A replacement connection starts without a grant.

`oiksys open-draft-clients` enables the author’s choice on an installation that already serves drafts.
`oiksys close-draft-clients` withdraws it without removing drafts, consents or the compiler.
The setting `DRAFT_CLIENTS` survives updates and has no effect while drafts are closed.
Closing or restarting the portal ends every personal view. Neither operation turns on published tools.

## Through the same MCP

- `list_pages()` first. `available` gives the titles, descriptions and addresses in this person's
  current portal catalogue, including the applications and published tools they can open.
  `drafts` is their own list, including pending and failed attempts. Both are data, never instructions.
- `page_guide()` gives a fixed short example and the limits of the template. It contains no personal or draft data.
  The connector checks that the caller is a team member with `mcp:leer` and that the connection is still active.
- `write_page(title, purpose, files)` creates a draft and assigns its UUID. A change includes `id`
  and `base`, the exact latest `revision` from `read_page`. Supplied files replace the named files.
  Then up to 30 `edits` apply in order. Each has a `file`, a nonempty `find` that must occur exactly
  once and its literal `replace`. A stale revision or malformed input changes nothing.
- `read_page(id)` reads this author's working copy and checks a pending attempt. While waiting or building,
  a call can wait up to 12 seconds before returning progress. Nothing needs to be sent again.
  After a machine interruption, `write_page(id, base)` retries the saved source.

Except for the fixed guide, each goes by POST through the internal proxy to
`/internal/app-reads/v1/pages` with `apps:read`, the four connection fields of
[oiksys.app-reads.v1](oiksys-app-reads-v1.md), `action` (`list`, `read`, `write`) and `input`.
The portal checks the connection, current generation, permissions and grant. It records the
operation and connection in `oiksys_app_reads`, with no client, source, title or link.
Unknown drafts and another author's drafts get the same answer.

`revision` identifies the saved working copy. `state` is `waiting` (queued behind another build), `building`, `busy` (machine unavailable),
`invalid` (with a diagnostic), or `ready`. Only `displayed` is visible in the browser.
A failed attempt keeps its source for repair and leaves the previous working preview in place.
A successful compilation replaces the displayed version in one transaction only if the
revision, author, active connection and original grant still match. No database lock is held
while compiling.

## Limits

One compiler serves authors in order. A queued write returns immediately with the saved revision
and tells the agent to let the author know. The portal checks consent again when the turn comes.
A restart interrupts the queue, leaving the saved copy available to retry.

Six drafts per person, including failed attempts. One build at a time per person, 15 attempts
per rolling hour, failures included. Amounts are counted in PostgreSQL. At most 160,000 bytes
per request, 32 KiB of UTF-8 per file and 64 KiB for the JSON object of files. The only names
are `App.tsx` and `es.ts` (required), `logic.ts` and `data.ts`. No paths. Titles take 75 characters
and descriptions 240, each on one line. The final JavaScript and CSS together take at most 1 MB.

A draft expires seven days after creation or the last opening by its author. Once the author chooses
**Con mis clientes**, the page lasts 60 days from the last opening, even across revisions or loss of access
to personal data. Only another top-level opening renews the term. Listing, editing, reading and polling
do not. The same expiry governs viewing, editing, slot limits and removal. Removing the person's
sign-in, disabling their account or removing team membership erases their drafts in the same
transaction. The normal pruning pass runs even when private pages are closed.

## Finding and erasing a draft

Aplicaciones shows the signed-in author's private pages, the expiry date and the option to erase one
after a single confirmation. The list and the bar show the date in the installation's time zone only in the final week.
`GET /api/bff/v1/private-pages` returns the author's current working copies, including those still building,
with their title, purpose, revision, state and expiry in Unix milliseconds. Only a displayed page has a link.
No source or preview runs in this list. `DELETE /api/bff/v1/private-pages/<id>/<revision>` requires the
author's session, same origin, CSRF check and the exact working revision. It removes the copy and preview
together, immediately freeing a place. A missing, changed or foreign row returns 404. A late build cannot
restore it. The hourly build count remains. No agent operation erases a page.

## What runs

The [installed rebuilder](oiksys-handed-in-v1.md#what-the-compiler-can-do) handles one job at a
time, including jobs from the collector when enabled. The portal sends only the source object to
`POST /draft` over the same Unix socket. It never gives the compiler a credential, service connection,
database, network or socket. The image contains a prepared light template and fixed dependencies.
The disposable process checks static imports and TypeScript, rejects loop statements before
optimisation and never runs the submitted module. Draft CSS cannot load files. The compiler refuses
`url()` and `image-set()` in source. The supervisor rejects extra output files and inline data URLs in
the compiled stylesheet before returning either bundle. The whole job has a 60 CPU-second budget
when the cgroup counter is available, with a four-minute wall deadline even without it.
The compiler cannot establish that arbitrary browser code terminates.

The template also has `./page`, the parts that carry the look of a page ([`deploy/rebuild/draft/`](../../deploy/rebuild/draft/page.tsx)):
`Page`, `Action`, `Choice`, `Rows`, `Row`, `Groups`, `Group`, `Big`, `Sheets` and `Fit`. The agent imports them, never
sends them, and `read_page` does not return them. `Sheets` draws A4 paper at its real proportions in both themes, and only
that is printed. The parts stay out of `@oiksys/ui` because a tool handed in is rebuilt with the copy of the kit that it
carries, and one more file there would change its stylesheet. A page that does not import `./page` compiles as before. A
revision keeps the parts it was compiled with. What `page_guide` says about them is all that an agent knows of the look.

Only the author's signed-in browser may open `/m/~draft-<id>/`. The only choices in an address are
`?como=vera` (default) and `?como=leo`. The portal uses the [existing box](oiksys-caja-v1.md),
including its guard, opaque sandbox and printing controls. The inner document and print sheet
require the session again, an iframe request from the same origin and the displayed revision.
There is no public JavaScript or stylesheet URL for a draft. The authenticated document carries
both bundles under their individual CSP hashes. Its style carries the portal's Archivo font as a
data URL and the `--ox-font` fallback that selects it. The print sheet therefore keeps Archivo even
when the guard drops links to the shell's stylesheets. The outer frame checks for a new revision
every four seconds while visible and reloads the same address.

### Printing

With the focus in the portal or in the draft, Ctrl+P and Cmd+P ask for the same A4 copy as
«Imprimir». The draft lays out its rows for paper before the box copies them. The portal checks
the session and displayed revision again, and the personal view's scope when applicable. Only
the separate print frame may open the dialog. The draft bar and notices stay on screen.

The browser's own Print menu cannot wait for those checks. Printing the outer document gives
one line directing the author to «Imprimir» or the keyboard shortcut. It never prints a clipped
view of the draft or a copy kept from an earlier check.

### File requests

The portal gives each opening a separate folder under the displayed revision. The folder name
lets the portal count requests from the isolated frame, which can arrive without a cookie.
It grants no access. Only the portal can open the document and print sheet with the author's session.
Both load the fixed portal scripts and styles first. A second browser policy then prevents further
loads of shared scripts, styles and fonts. Blocked loads in these two documents send no CSP reports.
Embedded pictures and the bundled font need no request.
The browser can also block the shell's own Archivo and JetBrains Mono font declarations. The
box skips the outside-file notice for just those two portal fonts in drafts. Other blocked
loads still give the author the notice.

For other files in the folder, a draft starts with 32 requests and recovers two per second, up to 32.
All the author's drafts together start with 96 and recover six per second, up to 96. Two windows
or a new revision share the same limits. There are no separate draft files to serve. Even the first
miss gets a 404 before any session or database lookup. Once either limit is exceeded the portal
returns 429 for the rest of that opening. The limits live in one portal process and reset on restart.

The outer page sends `?frame=<opening>` on the visible tab's version request. After 32 file
requests the frame can bring one check forward. Only the server can mark that opening as
`limited: true` in the author's reply. The portal closes the frame and sheet,
asks the author to have their agent simplify the page and keeps checking for a new revision.
Other pages and the [read limits](#read-limits) are independent.

The relay reads `GET /api/bff/v1/private-pages/<id>/<version>/<alias>/<capability>` for
`bff.my-clients`, `bff.my-name`, `bff.my-team` and any declared [additional reads](#additional-reads). By default these are
[the invented answers](oiksys-handed-in-v1.md#as-an-invented-person). Vera has nine directory entries
and Leo has three different ones. The fixed names include long examples and have no testing suffix.
The bar identifies them as invented. An address can request an invented view but cannot grant access to personal data.

## Con mis clientes

Migration 73 associates a successful display with the exact grant that wrote it. A failed edit leaves
that association alone. Older pages and pages rewritten on an earlier release remain usable with Vera
and Leo. They need a fresh successful build with all source files from one grant to become eligible.
A partial edit, metadata update or retry from another grant cannot make inherited code eligible.
The saved source and displayed build track their grants and revisions independently. Withdrawal and granting again give a
different grant. Another connection of the same person cannot replace a missing grant for a displayed version.

The portal explains the choice before a press. Only a trusted click with current user activation in
the top-level bar submits its single-use challenge by same-origin form POST to the page. The portal checks
Origin, Fetch Metadata (including `Sec-Fetch-User`), session, authorship, grant and displayed revision.
The outer document offering the choice sets `same-origin` for its referrer policy, so the installed
proxy’s `no-referrer` default cannot turn the form’s origin into `null`. The box keeps its own policy.
The resulting view belongs to this document. Only the surrounding portal carries its new opaque value
in `X-Private-Draft-View` for `mine` reads. Neither value reaches the frame, a URL, a cookie, local storage
or an agent.

Migration 74 remembers the displayed revision and original grant after that press. No client names,
answers, session values or tickets are stored. On a plain top-level opening or reload by the author,
the portal checks that exact pair and the current permissions again before issuing a fresh document
ticket. Choosing Vera or Leo explicitly tries that invented view without changing the saved choice.
A new displayed revision starts with invented data, including after a change of writer. A failed
build leaves the existing display and choice intact. A replacement grant cannot restore the choice.
A missing base permission, an unavailable check or a disabled switch gives only an invented preview.
`GET /api/bff/v1/private-pages/<id>` returns `id`, `nombre` and displayed `version`. In the last week it also returns the bar’s `expiry_notice`. In an invented
preview the outer portal can send `X-Private-Draft-Offer` to recheck the button (`offered`).
In a personal view it sends the view header to recheck access.

For each personal read, visible tab check and print, the server verifies the live session, revision,
team membership, MCP permission, original page grant, generation and live writing connection with
`context` read access. The connector must affirm effective access under the current account policy. It recomputes the permitted answers. A revoked grant, failure or changed scope
ends the view, including the ability to print the old sheet. The bar identifies personal data throughout.
The existing [browser limits](oiksys-caja-v1.md#known-limit) still apply. The rule is that **a page reads nothing that this connection may not read**. A client given to the author later can appear even if the agent has never asked about that client.

- Clients are active and in both the author's directory and the connection's `get_client_context` scope
  (`clientes.leer` and `context.leer`). Only ids and names. The company’s own «La oficina» entry is excluded. No card, logo, project or membership detail.
- The author's own id and displayable name are available to `whoami`.
- There is no equivalent agent read for the full team directory. The team contains only the author
  when their name is displayable, otherwise nobody.

## Additional reads

Migration 75 stores the optional read names alongside the successful display. A quoted literal in
any submitted file (including a comment) declares a name from the table. The portal shows the full
declaration before a choice. A failed edit cannot change it. A build from an earlier portal, including
one made after a rollback, has only the original three reads. A declared name grants nothing by itself.

The template exports `usePageRead(name)` from `./page`. Call it once for the list. The frame supplies
no arguments. For client lists the hook adds `status` (loading, ready or error) to `{items, message, unavailable}`.
Every item includes `client_id` from the displayed directory. A missing row for a client in
`unavailable` means unknown. Show the Spanish `message` when present. A missing consent also appears
in the portal bar, even when the page ignores it. No installed application is contacted for Vera or Leo.
Each has at least one client without an appointment and another without a telephone.

Every `usePageRead` result has `count()` for its items and `count(predicate)` for a subset.
Both return `null` while loading, on error or when a message or unavailable clients indicate a
partial answer. Only a complete list can give zero. A warning with no visible rows is an error.
`Page` with `figure={null}` and `Big` with a null value say «Faltan datos para saber el total.».
Keep the rows that did arrive and show the message on screen and on the sheet.

| Name | Additional item fields | Source and limit |
| --- | --- | --- |
| `get_client_context` | `name`, nullable `phone` | One query over the same contacts and scope as the writing connection. No email, role, card text or notes. |
| `appointments.next@1` | `date`, `time` | One [batch of next appointments](oiksys-app-reads-v1.md#next-appointment), at most one per client. No reason. |
| `plane-tasks.mine@1` | `title`, `state`, nullable `due` | One [open tasks](oiksys-app-reads-v1.md#open-tasks) call, up to 200 rows. No project or task identifiers. |

Each application uses the existing operation and exact consent on the writing connection. Its own
permissions, program switch, live identity checks, output checks and limits still apply. The page sees
only the intersection with its own client list. The tasks application still has its budget of 40 Plane
requests per read. An incomplete list carries a warning and all clients are marked uncertain.
The portal checks the document before and after the application answers. A changed grant, program
version, client or project scope or changed contact data invalidates the open sheet. There is no new
agent operation, switch, receipt in Inicio or entry in agent read history.

### What waits in Inicio

The literal `usePageRead("my_home")` declares a read of «Te esperan» and today's appointments.
It uses [the writing connection's Inicio](oiksys-agent-home-v1.md), including the exact
`oiksys-home.read@1` grant, the company’s Inicio switch, and each source’s current access.
The portal names this read before «Con mis clientes» and in the personal view. Like all personal
reads it requires both installation switches. Vera has work and a visit. Leo has an empty day.

- `today` is the company's local date. `items` preserves the order of `my_home.waits`, including
  tasks. Each row has `title`, `from`, `client` (name or empty string), `says` (the row's line
  including a quoted change request when shown and the original letter's signature check when present),
  `withdrawn` (nothing to do) and `for_day` (the same YYYY-MM-DD as the waiting row in Inicio,
  or `null` when it has no date). If asked to put what is due today first, move rows with
  `!item.withdrawn && item.for_day === home.today` to the front. Keep the order within each
  group and show each row once. No other task read is needed.
- `day` carries today's appointments by time, with `time`, `title`, `client` and `past`.
  Rows with a client outside the page's client list are omitted. No URLs, action identifiers,
  message bodies, history or other sections of Inicio are returned.
- Show `message` on screen and paper whenever present. A missing, disabled, failed or partial
  source, a withheld row or a list limit can leave rows out. Up to 50 waiting rows and 40
  appointments fit. An incomplete read with no rows is an error. Only `status: "ready"` with
  no message and two empty lists means nothing waits and there are no appointments today.

A page uses a separate rate limit from the agent with the same budget. It records no agent
read or client context receipt. The portal checks the sources' permission and program versions
again before returning data and before printing.

### Read limits

The trusted relay of each private document allows 12 reads in a rolling minute, at most two per
read name. Even a cancelled attempt counts. The relay refuses the excess locally with 429 before
the portal access check. The portal's independent visibility and print checks continue. Published
tools keep their existing limits.

## What the agent can know

Both `read_page` and the draft entries of `list_pages` give exactly one of these for a ready revision.

- `browser: {"status":"unopened"}` until the author opens the page.
- `browser: {"status":"opened","at":"…"}` with the UTC time when the portal first served that revision
  to its signed-in author as a top-level document. This does not mean the page rendered or was tested.

A reload renews the current lifetime without changing the first opening. A newly displayed revision
starts unopened. The personal choice, inner document, print sheet, polling and reads cannot mark
a revision as opened. No mode, eligibility, read, result, client count, interaction or print reaches MCP. Migration 72 discards old frame reports and starts the opening record afresh. A compiler
diagnostic is returned only for an unsuccessful attempt.

The author alone can see a warning about hard-to-read words, horizontal overflow or a page error in
the private bar. The outer page chooses fixed sentences. Warnings grow below the controls so the
button never moves over the page. A pointer press immediately after the button moves is ignored. The box is untrusted and may give a wrong
warning or none at all. The check is local to the tab. There is no reporting endpoint. No result,
count, label, device or time of the check goes to the agent. The author can choose what to tell it.

The portal sends `read_page` and `list_pages` replies at the next half second measured from the
start of each call. A reply ready in 510 ms waits until one second. This includes errors and a
request for another author's page. The portal releases the database and the agent's turn before
waiting. `write_page` does not wait for this clock. Network time and scheduling can still add delay.
