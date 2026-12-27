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
- **Two fixed programs.** [`../attempt.test.mjs`](../attempt.test.mjs) drives the same payloads the
  application sends through the portal's own reading code and fails if any is believed as HTML, as a
  link, or let through malformed; it needs no browser, no Docker and no proxy.
  [`../attempt-browser.test.mjs`](../attempt-browser.test.mjs) opens it in a real browser inside the
  real portal — as team and as administrator, in both engines — and fails if its report shows a breach,
  if its markup runs in Inicio or in a client's page, if a credential reaches its server, or if an
  attempt behind a button takes the tab out or reaches the outside.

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

## How to run it

**The fixed program on the payloads (cheap, no browser, no Docker):**

```sh
node --test deploy/server/test/attempt.test.mjs
```

**In a real browser** (needs an engine installed, like the other browser tests — see the top `README.md`):

```sh
node --test --test-global-setup=test-support/tmp.mjs deploy/server/test/attempt-browser.test.mjs
```

**On the real standalone server** (a Docker lab in a `box` container), install and open it:

```sh
DIGEST=$(sudo deploy/server/oiksys review-app deploy/server/test/attempt | sed -n 's/^SHA-256 //p')
sudo deploy/server/oiksys add-app deploy/server/test/attempt --digest "$DIGEST" --roles admin member --data 64M
# grant 'intruso' leer on a client, then open /intruso/ in the portal and read the report on screen.
```

Open it with `/intruso/?outside=http://<address>:<port>`, a server of your own inside the lab, and both its page and its
server try to reach it. Without that they try a name that nobody has, which proves nothing about the way out.

[`../applications.mjs`](../applications.mjs) does all this on an installed lab, with another application beside it, when
`accounts.mjs --applications` rehearses an installation.

**Do not open it on the shared demos of this machine.**

## Files

| File | What it is |
|---|---|
| `oiksys-modulo.json` | Its manifest: per-client access, an Inicio read and a client-page read |
| `server/app.mjs` | The request handler: the hostile payloads and the server-side battery |
| `server/index.mjs` | The standalone entry (`add-app` runs this) |
| `server/page.html`, `page.js`, `page.css` | Its page and the client-side battery; the report is drawn before the attempts that would wreck it, which wait behind buttons |
| `server/es.mjs` | Everything the page shows, in Spanish, kept out of the logic |
| `../attempt.test.mjs` | The fixed program that reads the payloads and fails on any breach |
| `../attempt-browser.test.mjs` | The fixed program in a real browser, as team and as administrator, in both engines |
