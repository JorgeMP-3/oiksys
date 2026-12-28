# How an application is kept apart

Whoever runs a company can install an application made by somebody they do not know. It has what it was given and
nothing else. The barrier is the same for every installed application, so nobody has to decide which one to trust.

**Read [what it does not stop](#what-it-does-not-stop) before you install one.** How to install it is in the
[operator's guide](install.md#install-an-application), and how to make one in [its own](one-file-per-module.md).

## How it is separated

```text
browser   page of the portal at /cortes/…        menu, session, address bar
            └─ closed frame at /_app/<door>/…    the page of the application, with an opaque origin
proxy     /_app/<door>/… ─▶ portal: whose door is it, may they still? ─▶ gateway of this application ─▶ its server
```

**Its page** runs in a closed frame inside a page of the portal. The browser gives it an *opaque origin*: an identity of
its own that matches nobody else's, although the address has the name of the portal. It has no cookies and no storage. It
cannot read the page around it, open windows, show a dialog of the browser, take the tab elsewhere or call another address,
of the portal or of outside. It makes no difference who has it open, also somebody who administers.

**Its door** is the address of that frame. It stands for one session and one application, and opens the page and the API of
that application, and nothing of the portal or of another one. The portal looks at the session and the permission again on
every request, so signing out or losing the permission counts on the next one. Nobody signs in twice. A door is only of use
in that frame: at the top of a tab it leads back to the page of the portal, and a page of the portal cannot use it.

**Its server** has a container, a network and a gateway of its own, without a way out to the internet or to the others, and:

- a disk of its own with a fixed size, 1 GB if nothing else is said, so that filling it only stops this application;
- a user of the system of its own, 256 MB of memory without swap, half a processor and 64 processes. It goes behind the
  portal when there is not enough processor, and first when there is not enough memory;
- a limit to how much it can ask the portal: 100 questions a second, and 300 at once. With more it is told to wait.

**Of what the browser asks, its server gets the address, the content and three headers:** the pass, `Content-Type` and `Accept`.
WebKit, the engine of Safari, sends the cookie of the portal with a style that its page links. It goes to its own door, and the
proxy takes it out.

**Of what it answers, the browser gets the content and little more.** The proxy names the headers that go on and writes the
rest itself, so a cookie, an order to clear the data of the browser, a policy of its own or a redirect to another place never
arrives. Its body goes on as it is.

**What the portal shows of it** is text: its name, its icon, which is one of the portal's, and the rows it gives to Inicio and to
the page of a client. The portal reads those two addresses with the session, only to read them, and always as data.

**What it knows.** Of whoever opens it, an identifier that is always the same, and that they are of the team. Of the clients on
which they have a permission in it, the identifier, and the name if that person sees the client in OikSys. It is not told the
name or the mail of anybody, who administers, or what else they may do.

## What a company prepares

**For each application, nothing:** no domain, DNS record, certificate, port or account. `add-app --data` changes the size of its
disk. An ordinary Linux server has what is needed for it, loop devices and `e2fsprogs`, and the installer says so if one is missing.

**For the portal, what it already needed:** its two names and its server. In a [Tailscale lab](tailnet-lab.md), with one name and
several ports, the page and the server are kept apart in the same way, because the barrier does not depend on names.

## What it does not stop

- **What it is given, it has.** It knows the people who open it and the clients on which they have a permission in it. It can
  keep what is written in it, lose it, change it or show it wrong. Nobody can take that back later.
- **It draws what it likes inside its frame,** a false request for a password too. OikSys never asks for one inside an
  application: the only place for it is the sign-in page, which has no menu around it.
- **It can be asked for more than it needs.** It writes the names of its own actions. Whoever gives a permission decides on
  what that name says, not on what its server does.
- **A file it gives is a file from outside.** The browser downloads it with the name the application chose. Nobody has looked at it.
- **Its page can take out what it has been given** through a video-call connection, or by asking for the name of a server. No
  policy of a page closes the first one in every browser; Chromium closes both with `Connection-Allowlist` where it has it. Not what it has
  not been given: it has no other way to reach that.
- **It can hang the tab it is open in,** take the keyboard into its frame, or take the person back a page. Closing the tab is the way out.
- **It can slow the others down, not stop them.** The machine is one: the disk, the processor and the network are shared.
  **Measured** in a lab, with its server asking the portal without a pause over 200 connections: 95 of every 100 answers of the portal
  took 30 ms or less, instead of 8, and none failed. Its own gateway did fall, and started again by itself.
- **A door in the wrong hands works until the session ends,** and only from that same frame. It is not in the address bar, in the history or in
  the logs of the server. The application can read its own.
- **A fault in the browser, in Docker or in the kernel** is outside this barrier. Keep the three up to date.

What a person should do when one behaves badly: take away its permission, which counts on its next request, or
[retire it](install.md#remove-an-application).

## What was ruled out

| Option | Why not |
|---|---|
| **An address for each application, under the company's name** (`cuts.apps.example.com`), or a port | Pages under one name share its cookies. **Measured:** a page at another port wrote 400 cookies and the portal stopped answering that person: 431 in Chromium 151, a closed connection in WebKit 26.5. It also needs a DNS record, and a certificate that publishes the name of the application |
| **An address for each application, under a second domain** | It does close that hole. The company would have to buy a domain and point it here, and a Tailscale lab, with one name, could not have it |
| **The box of the tools as it is** ([`oiksys-caja.v1`](contracts/oiksys-caja-v1.md)) | A tool has no network and asks the page around it for everything. An application has its own server, forms, several pages and downloads |
| **Review the code and trust it**, as before | It is what this barrier removes. `review-app` is still there: its fingerprint says that what is installed is what was looked at |
| **Watch the disk and stop whoever fills it** | The disk can be taken in less time than it takes to look |
| **A quota of the file system** | It depends on how the disk of each server was made, and nobody can be asked to make it again |
| **The history of the browser, with the frame** | Going back after a reload did nothing in WebKit, in every way that was tried. The page of the portal keeps the history and moves the frame |

## Where it is written, and what tries it

| What | Where | What tries it |
|---|---|---|
| The door, the policy and the frame | [`src/applications.mjs`](../src/applications.mjs), [`src/session-store.mjs`](../src/session-store.mjs) | `tests/application-barrier.test.mjs` |
| Whose door it is and what it may ask | [`src/identity/routes.mjs`](../src/identity/routes.mjs), [`src/permissions.mjs`](../src/permissions.mjs) | The same, with two people and two clients |
| The page around it, and the script its author links | `public/_frame/v1/application.js`, `public/_shell/v1/application.js` | `tests/application-frame.test.mjs`: an honest page and one that attacks, in Chromium and WebKit, on a computer and on a phone |
| The proxy | [`deploy/server/Caddyfile`](../deploy/server/Caddyfile), `Gatewayfile` | `deploy/server/test/applications.mjs`, on a real installation |
| The disk, the user and the limits | `deploy/server/storage.py`, `applications.py`, `application.yaml` | `deploy/server/test/site.py` and the same installation |

The tests of the page do not have the real proxy: `test-support/application-door.mjs` does what it does, and a test compares the policies of
the two. Change one with the other.
