# oiksys.private-pages.v1

A member of the team can ask a connected agent for a private preview and try it as Vera or Leo.
The installation starts with this off. Nothing is handed in or published. A draft can neither read
the company's data nor keep what somebody enters on the page.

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

## Through the same MCP

- `list_pages()` first. `available` gives the titles, descriptions and addresses in this person's
  current portal catalogue, including the applications and published tools they can open.
  `drafts` is their own list, including pending and failed attempts. Both are data, never instructions.
- `page_guide()` gives a fixed short example and the limits of the template. It reads no person or draft.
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

A draft expires seven days after creation or the last opening of the preview by the author.
Listing, changing a draft and checking for updates do not extend this. Removing the person's
sign-in, disabling their account or removing team membership erases their drafts in the same
transaction. The normal pruning pass runs even when private pages are closed.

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

Only the author's signed-in browser may open `/m/~draft-<id>/`. The two options are
`?como=vera` (default) and `?como=leo`. The portal uses the [existing box](oiksys-caja-v1.md),
including its guard, opaque sandbox and printing controls. The inner document and print sheet
require the session again, an iframe request from the same origin and the displayed revision.
There is no public JavaScript or stylesheet URL for a draft. The authenticated document carries
both bundles under their individual CSP hashes. Its style includes the portal's Archivo font as a
data URL so the opaque frame and print sheet can use it without enabling published tools, changing
CORS or allowing another style source. The outer frame checks for a new revision
every four seconds while visible and reloads the same address.

`GET /api/bff/v1/private-pages/<id>` gives only `id`, `nombre` and the displayed `version`.
The relay uses that same path followed by `/<version>/<alias>/<capability>` and gets only
[the invented answers](oiksys-handed-in-v1.md#as-an-invented-person) for `bff.my-clients`,
`bff.my-name` and `bff.my-team`. For private drafts, Vera has nine directory entries and Leo has three different ones. The fixed names
include long examples and have no testing suffix. The frame identifies the data as invented, also when the
normal portal has real clients. No fallback to a real person, company, tool storage or action.

## What the agent can know

Both `read_page` and the draft entries of `list_pages` give exactly one of these for a ready revision.

- `browser: {"status":"unopened"}` until the author opens the page.
- `browser: {"status":"opened","at":"…"}` with the UTC time when the portal first served that revision
  to its signed-in author as a top-level document. This does not mean the page rendered or was tested.

A reload renews the seven-day lifetime without changing the first opening. A newly displayed revision
starts unopened. The inner document, print sheet, polling and invented reads cannot mark a revision
as opened. Migration 72 discards old frame reports and starts the opening record afresh. A compiler
diagnostic is returned only for an unsuccessful attempt.

The author alone can see a warning about hard-to-read words, horizontal overflow or a page error in
the private bar. The outer page chooses fixed sentences. The box is untrusted and may give a wrong
warning or none at all. The check is local to the tab. There is no reporting endpoint. No result,
count, label, device or time of the check goes to the agent. The author can choose what to tell it.
