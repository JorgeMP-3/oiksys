# Second round of the review of pull request 4

Disposable probes, not for merging. They look at `6b850d8` and use only invented data.

`author/` is a copy of the author's own follow-up probes, which were only on the development machine. Follow its README first
(steps 1 to 5, in a container of 2 GiB and one browser at a time). All its scores and sizes were repeated and are equal.

Then, from this folder inside the container, with the example on port 5393 and `node proxy.mjs` running:

| Script | What it answers | Result on 25 December 2026 |
|---|---|---|
| `logical-focus.mjs` | The eleven checks when a menu that points at its option with `aria-activedescendant` counts as being on it | By hand, kit with the focus fix, and Basecoat with either style sheet: 11/11 in Chromium and WebKit at 1440 and 390 px. One miss of the kit in WebKit, under load |
| `repeat.mjs` | Whether that miss is real | No. 72 of 72 right, 12 for each of the three variants in each browser |
| `sheet-scope.mjs`, `pixels.mjs` | What the ready-made sheet of Basecoat changes outside the list | Some computed property of all 213 elements, smooth scrolling and no overscroll. Not one pixel of the page at rest |
| `own.css` with port 5404 | Basecoat without its ready-made sheet | 11/11. Its three style files are 496 bytes gzip together |
| `start-cost.mjs` | From the first byte of the page to the first row, cached files, median | Below |
| `shots.mjs` | The picture `controls.png` | Without design. «Hecho» is cut in the kit's because the probe has no row layout for it |

| Milliseconds | By hand | Kit | Basecoat, ready-made sheet | Basecoat, own CSS |
|---|---:|---:|---:|---:|
| Chromium, 21 visits | 188 | 243 | 221 | 206 |
| Chromium, processor four times slower, 21 visits | 580 | 779 | 917 | 667 |
| WebKit, 15 visits | 262 | 375 | 318 | 247 |

The machine was shared and very busy, so only the order and the rough distance count, not the figures.
