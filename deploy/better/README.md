# The sample «antes y después»

Fifteen proposals for the interface, each one behind its own switch, so that the owner can touch how it is and how it would be and say what goes in. It is a sample: it is not joined.

- `proposals.mjs`: what each one is, in the order they are read. Its `id` is what `better("id")` asks for in `public/_frame/v1/`, and `better.css` in `[data-ok-better~="id"]`.
- `gate.mjs`: the door. One per company, before two servers that run at the same time, the version of today and this branch. It writes the switches that are on in `<html data-ok-better="…">`, puts the bar on top, and passes the rest as it comes.
- `guide.mjs`, `guide.js`, `guide.css`: `/muestra/`, the list with its pictures and the marks of the owner. The marks stay in the browser.
- `bar.js`, `bar.css`: «Antes | Después» and «Qué cambia».

With every switch off, this branch behaves as `dd993082`. When a proposal goes in, its `better("id")` goes away with it, its styles move to `work.css` and it gets its tests.

```
OIKSYS_INSTALLATION_DIR=deploy/example PORT=4511 node deploy/example/server.mjs   # in a copy of dd993082
OIKSYS_INSTALLATION_DIR=deploy/example PORT=4521 node deploy/example/server.mjs   # in this branch, after `pnpm build`
PORT=8101 COMPANY=example BEFORE=http://127.0.0.1:4511 AFTER=http://127.0.0.1:4521 node deploy/better/gate.mjs
```

Two things that the door changes in what the servers answer, on both sides, and only when asked: a menu in another order (`better-menu`), to see what happens to what is half written, and two platforms and a period with days missing (`better-odd`), to see the figures that mislead.
