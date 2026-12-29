# Adverts: a page to look at

Two pages with invented figures. **A sample, not the product:** no server behind, no account of Meta or Google, and not joined to `integration`.

- **The panel, `/`,** of 29 December 2026: every advert of three invented clients of an agency, with its picture and its figures. It is the screen of [the plan](https://github.com/JorgeMP-3/oiksys/blob/JorgeMP-3/adverts-plan/docs/adverts.md). **The question it answers:** does the owner find, without help, a stopped advert and the one that spent most of a client?
- **The campaigns of one company, `/campaigns.html`,** of the 28th, with a target that moves.

| File | What it is | In the application |
|---|---|---|
| `verdict.mjs` and its test | The rules that say how a campaign goes | **Stay.** Figures in, verdict out |
| `panel.mjs` and its test | Which adverts are seen, in what order, what they add up to and which card warns | **Stay.** The server can use it as it is |
| `panel.js`, `day-bars.js`, `chart.js`, `pictures.js`, `panel.css`, `page.css` | The page | Stay, inside the frame of the portal |
| `panel-words.js`, `words.js` | What is read on the screen, in Spanish | Stay. `IDEAS` does not: it is written by hand |
| `agency.mjs`, `figures.mjs` | The invented agency, from a fixed seed: 35 days | The invented source. For 30 and 90 days it needs more of them |
| `campaigns.html`, `page.js` | The page of the 28th | No |

What changed from the rules of the earlier product: without a target it says nothing, a campaign only «gets worse» if it was better before, and a campaign with over a tenth of its days unread gets no verdict.

- **See it:** `node samples/ads/serve.mjs 4459` and open <http://127.0.0.1:4459/>.
- **Test the rules:** `node --test samples/ads/*.test.mjs`.
- **On the shared machine** it runs as `oiksys-ads-sample.service`, behind `tailscale serve` on port 8459. To take it away: `sudo systemctl disable --now oiksys-ads-sample`, delete the unit, and `sudo tailscale serve --https=8459 off`.
