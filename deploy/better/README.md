# The sample «antes y después»

Changes for the interface, each one behind its own switch, so that the owner can touch how it is and how it would be and say what goes in. It is a sample: it is not joined.

- `proposals.mjs`: what each one is. `ORDER` says which ones are asked one by one, and in what order; `FIXES`, the ones with nothing to choose in, asked together in one box; `FAULTS`, the ones that are being corrected anyway, which are shown and not asked; `LEFT`, what was tried and is in no side, with its reason. The id of a change is what `better("id")` asks for in `public/_frame/v1/`, and `better.css` in `[data-ok-better~="id"]`.
- `gate.mjs`: the door. One per company, before two servers that run at the same time, the version of today and this branch. It writes the switches that are on in `<html data-ok-better="…">`, puts the bar on top, and passes the rest as it comes. The page that «Tu empresa» shows inside has the same switches, without the bar. Whoever comes from the guide finds the data of the beginning, the same on both sides.
- `guide.mjs`, `guide.js`, `guide.css`: `/muestra/`, the list, one change open at a time, and the marks of the owner. The small ones are answered with one mark, and any of them can be left out of it. The marks stay in the browser. Its pictures are named by the id of the change, so that moving one breaks nothing.
- `bar.js`, `bar.css`: «‹ Guía», «Antes | Después» and «Qué cambia», always in sight.

To take a change out, or to move it to another group, its id is taken out of its list or moved to another one. It goes out of the guide and of «Qué cambia», and on the new side that part is again as it is today. A change with `only: "phone"` is not named by the bar on a computer, where it changes nothing.

With every switch off, this branch behaves as `dd993082`. The clinic of the example reads the switches too, in the header `x-better` that the door sends, because what stays in Inicio after an arrival is said by the server. When a proposal goes in, its `better("id")` goes away with it, its styles move to `work.css` and it gets its tests.

```
OIKSYS_INSTALLATION_DIR=deploy/example PORT=4511 node deploy/example/server.mjs   # in a copy of dd993082
OIKSYS_INSTALLATION_DIR=deploy/example PORT=4521 node deploy/example/server.mjs   # in this branch, after `pnpm build`
PORT=8101 COMPANY=example BEFORE=http://127.0.0.1:4511 AFTER=http://127.0.0.1:4521 node deploy/better/gate.mjs
```

Two things that the door changes in what the servers answer, on both sides, and only when asked: a menu in another order (`better-menu`), to see what happens to what is half written, and two platforms and a period with days missing (`better-odd`), to see the figures that mislead.
