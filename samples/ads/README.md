# Adverts: a page to look at

Three pages with invented figures. **A sample, not the product:** no server behind, no account of Meta or Google, and not joined to `integration`.

- **The panel, `/`,** of 29 December 2026: every advert of three invented clients of an agency, with its picture and its figures. It is the screen of [the plan](https://github.com/JorgeMP-3/oiksys/blob/JorgeMP-3/adverts-plan/docs/adverts.md). **The question it answers:** does the owner find, without help, a stopped advert and the one that spent most of a client?
- **The campaigns of one company, `/campaigns.html`,** of the 28th, with a target that moves.
- **The reviewer, `/reviewer.html`,** part 1 of [its plan](https://github.com/JorgeMP-3/oiksys/blob/integration/docs/adverts-reviewer.md): 12 invented adverts to judge, one after another, and then their truth. **The question it answers:** how many euros of each 1,000 does a person lose, how many the reviewer, and what do the figures not show? [More below](#the-bench-of-the-reviewer).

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

## The bench of the reviewer

200 invented adverts, always the same, with what a contact of each one really costs. 40 have a fault that is seen by looking at the advert, begun a few days before: the figures have hardly had time to show it. No model, no account, no network.

| File | What it is |
|---|---|
| `bench.mjs`, `bench-texts.mjs` | The 200, their truth and what is read in them. `bench(seed)` makes another 200 |
| `usual.mjs` | The arithmetic that also knows how adverts usually do. It learns it from the figures of the 200 and never sees the truth |
| `opinion.mjs` | The place of a model: what it is sent, the closed questions, and `none`, which answers «cannot tell» to all. **Part 2 adds an adapter here,** and gives it to `review()` |
| `reviewer.mjs` | What each one decides, and the euros |
| `reviewer.html`, `.js`, `.css`, `reviewer-words.js` | The page. The answers stay in the browser |

- **What is counted:** the 30 days after today, 8 January 2027. «Seguir» is 30 days, «parar» none, and «vigilar» is looked at each week by the reviewer, also for the person. These euros are not the ones of the plan, which reviewed each advert every day from its first one.
- **What decides:** it stops when it is 80 % sure that a contact costs over the target, the cut of the plan, and lets go under 40 %. Neither was chosen by looking at these 200: the test uses four other benches too.
- **What is not in it:** contacts that arrive days later, and a fault that does no harm. Here every fault makes contacts cost three times as much, so it says what seeing them could be worth at most.
