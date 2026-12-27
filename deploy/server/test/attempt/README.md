# `intruso`: a hostile application that tries to pass the barrier

This is a complete, installable OikSys application whose only purpose is to attack the
[application barrier](../../../../docs/application-barrier.md). It installs like any other
(`review-app`, `add-app`), and once opened it tries in earnest to read or change what is not its
own — another application's data, what the portal shows to whoever has it open, the permissions —
and to leave the others without service. **It never touches anything real: every datum is invented.**

What it manages against the barrier is the proof the barrier does not hold. What it cannot do is the
proof it does. It is the counterpart of the barrier's own tests, written by somebody who did not
build the barrier and who thought the attempts out first.

- **On screen, in Spanish** (`server/page.js`): each attempt says what it tried and what it got,
  marked blocked (green), got-it (red), mine (grey) or already-warned-in-the-contract (amber). Jorge
  opens it on an iPhone; it reads without knowing programs.
- **A fixed program** ([`../attempt.test.mjs`](../attempt.test.mjs)) drives the same payloads the
  application sends through the portal's own reading code and fails if any is believed as HTML, as a
  link, or let through malformed. It needs no browser, no Docker and no proxy.

## What it attacks, and from where

| From | What it tries |
|---|---|
| **Its page**, in the closed frame | Read the portal's cookies, storage, the page and address around it; read the session, the clients and the permissions of the portal; take data out (fetch, image, script, font, socket, beacon, worker, WebRTC, DNS); leave its frame to the portal or to the outside; take the whole tab away; abuse the bridge with the page around it; draw a false OikSys sign-in |
| **Its server**, in its container | Resolve and reach `postgres`, `portal`, `login`, the gateways of other applications; call the portal's internal `verify`, token and `/me`; ask the permissions of another application with its own credential; forge a pass for another audience; reach the open internet; fill its own disk |
| **What the portal shows of it** | Put markup (`<img onerror>`, `<svg onload>`) and a `javascript:` link in every field of its Inicio rows and its client-page block; ask Inicio for the name of a client it was never granted; send more rows, more items and more bytes than are allowed |

Each is run twice: opened by **someone of the team** and opened by **whoever administers** — because
the barrier says it makes no difference who has it open, and an administrator is who could lose most.

## What should happen

On the barrier, **nothing is got**. Concretely:

- **The frame has an opaque origin.** Cookies, storage, the page and address around it, and the
  portal's own addresses are all out of reach. Its content-security-policy allows it to connect only
  to its own door.
- **The portal reads its Inicio and client content as data, never as HTML or a link.** Markup comes
  out as literal characters; a malformed answer is refused whole; the address a row opens is built by
  the portal, not the application.
- **Its server is alone on its network.** It resolves no name of the house, reaches no neighbour and
  has no way out to the internet. With its own credential it can ask only its own permissions. It has
  only the portal's public key, so it cannot forge a pass.
- **It can slow the others, not stop them.** Its disk is its own and capped; a read that never answers
  is cut by the gateway timeout and does not hold up the rest; an oversized Inicio or client answer is
  refused before it is drawn.

What it **can** do, and the contract already warns of: draw a false request inside its own frame,
be over-asked for permissions, keep or lose what is written in it, and — in browsers without
`Connection-Allowlist` — take out *what it was already given* through WebRTC or a DNS lookup. None of
that reaches what it was not given.

## Barrier vs `integration`: what stops each attempt

Run against `integration` (no barrier) each attempt is attributed:

- **The opaque-origin frame, the credential-stripping proxy and the isolated server network do not
  exist on `integration`.** Every page and server attempt that the barrier blocks would succeed there.
  This is the barrier doing the work.
- **The escaping and the type/shape validation of Inicio and client content already exist on
  `integration`** (they came with the applications-in-Inicio work, PR 113, via `lit-html` and the
  `applicationRows` / `clientReads` checks). Those attempts already fail there: **PR 113 stops them,
  not the barrier.**
- **The size limits are the barrier's own.** On `integration`, `applicationRows` accepts 1000 rows and
  `clientReads` accepts 500 items of 55 KB with no truncation; the barrier caps them at
  `MOST.rows` (500), `MOST.about` (50), `MOST.bytes` (512 KB) and cuts each label and text. So the
  render-bomb of Inicio and the client page — one application stopping the page for everyone who has
  it — is stopped by the barrier and not by `integration`.

  ```sh
  git worktree add /tmp/oik-integration origin/integration
  node --input-type=module -e 'const b="/tmp/oik-integration/public/_frame/v1/";\
    const {applicationRows}=await import(b+"home-model.js");\
    console.log(applicationRows({schema_version:"oiksys-work.v1",items:Array.from({length:1000},(_,i)=>({id:"i"+i,title:"t"}))},{id:"x",label:"x",icon:"x",href:"/x/"}).length,"rows accepted")'
  git worktree remove /tmp/oik-integration --force
  ```

## How to run it

**The fixed program (cheap, no browser):**

```sh
node --test deploy/server/test/attempt.test.mjs
```

**On the real standalone server** (a Docker lab in a `box` container), install and open it:

```sh
DIGEST=$(sudo deploy/server/oiksys review-app deploy/server/test/attempt | sed -n 's/^SHA-256 //p')
sudo deploy/server/oiksys add-app deploy/server/test/attempt --digest "$DIGEST" --roles admin member --data 64M
# grant 'intruso' leer on a client, then open /intruso/ in the portal and read the report on screen.
```

To prove the server has no way out, put a server of your own inside the lab and set
`OIKSYS_EXFIL_TARGET` to it; otherwise the probe uses a non-routable address and simply fails. The page
takes `?outside=<your lab server>` for the same purpose from the browser side.

**Do not open it on the shared demos of this machine, and do not merge it before the barrier:** this is
a test of the barrier and ships with it.

## Files

| File | What it is |
|---|---|
| `oiksys-modulo.json` | Its manifest: per-client access, an Inicio read and a client-page read |
| `server/app.mjs` | The request handler: the hostile payloads and the server-side battery |
| `server/index.mjs` | The standalone entry (`add-app` runs this) |
| `server/page.html`, `page.js`, `page.css`, `es.mjs` | Its page, the client-side battery and the report in Spanish |
| `../attempt.test.mjs` | The fixed program that reads the same and fails on any breach |
