# How an application is kept apart

Whoever runs a company can install an application made by somebody they do not know. It has what it was given and
nothing else. The barrier is the same for every installed application, so nobody has to decide which one to trust.

> **Design, being built.** [Issue 85](https://github.com/JorgeMP-3/oiksys/issues/85), «Keep an outside application away
> from the others». What was measured says so. The rest is what the finished change has to prove.

## How it is separated

```text
browser   page of the portal at /cortes/…        menu, session, address bar
            └─ closed frame at /_app/<key>/…     the page of the application, with an opaque origin
proxy     /_app/<key>/… ─▶ portal: whose key is it, may they still? ─▶ gateway of this application ─▶ its server
```

**Its page** runs in a closed frame inside a page of the portal. The browser gives it an *opaque origin*: an identity of
its own that matches nobody else's, although the address has the name of the portal. It has no cookies, no storage, no
way into the page around it, and it cannot open windows or take the tab elsewhere.

**Its key** is in the address of the frame. It stands for one session and one application. It opens the page and the API
of that application, and nothing of the portal or of another one. The portal looks at the session and the permission
again on every request, so signing out or losing the permission counts on the next one. Nobody signs in twice.

**Its server** keeps its own container, network and gateway without a way out to the internet, and gains:

- a disk of its own with a fixed size, so that filling it only stops this application;
- a system user of its own, less priority than the portal for the processor, and no swap;
- a limit to how much it can ask the portal.

**What the portal shows of it** is text. Of the addresses the application declares for Inicio and for a client, the portal
reads data of a limited size and nothing is run. The proxy only lets through the response headers in a short list. A cookie,
an order to clear the browser's data or a redirect to another place never arrives.

## What was ruled out

| Option | Why not |
|---|---|
| **An address for each application, under the company's name** (`cuts.apps.example.com`), or a port | Pages under one name share its cookies. **Measured:** a page at another port wrote 400 cookies and the portal stopped answering that person: 431 in Chromium 151, a closed connection in WebKit 26.5. It also needs a DNS record, and a certificate that publishes the name of the application |
| **An address for each application, under a second domain** | It does close that hole. The company would have to buy a domain and point it here, and a Tailscale lab, with one name, could not have it |
| **The box of the tools as it is** ([`oiksys-caja.v1`](contracts/oiksys-caja-v1.md)) | A tool has no network and asks the page around it for everything. An application has its own server, forms, several pages and downloads |
| **Review the code and trust it**, as now | It is what this change removes |
| **Watch the disk and stop whoever fills it** | The disk can be taken in less time than it takes to look |

## What a company prepares

**For each application, nothing:** no domain, DNS record, certificate, port or account. The disk has a default size that
`add-app` can change. The server needs loop devices, as an ordinary Linux server has.

Whoever makes an application uses relative addresses in its page, keeps what matters in its server and not in the browser,
and links one script of the portal, which gives the look and lets the address follow the page.

## What it does not stop

- **What it is given, it has.** It knows an identifier of whoever opens it, and the clients on which they have a permission in
  it. It can lose, alter or misuse its own data.
- **It draws what it likes inside its frame,** a false request for a password too. OikSys never asks for one there.
- **Its page can take out what it has been given** through a video-call connection or the name of a server, in browsers that
  ignore `Connection-Allowlist`. Not what it has not been given.
- **It can hang its own tab.** Closing the tab is the way out.
- **It shares the machine.** The limits keep it from stopping the others, not from slowing them. A fault in the browser, Docker
  or the kernel is outside this barrier.

**The same in a Tailscale lab.** The page barrier does not depend on names, so it protects the same there, with one name and
several ports, as with real domains.

## Measured before building

Chromium 151 on a computer and WebKit 26.5 as an iPhone, both from Playwright, against a server that imitates the portal:

- The page of the application worked: modules, styles, reading, writing, forms, `eval` and workers.
- It could not read or write cookies, use storage, register a service worker, read the page around it, move the tab or open a
  window. None of its requests reached an address of the portal outside its key.
- Opening from a link, following links, back, forward and reload kept the address right. **One failure:** in WebKit, going back
  *after* a reload did nothing. The page of the portal has to move the frame itself, and that is still to be proven.
- A disk of its own was created and mounted in the lab container, by a program (`fuse2fs`) because it has no loop
  devices. The way a real server does it has not been tried yet.
