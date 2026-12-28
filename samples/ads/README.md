# Adverts: a page to look at

Step 1 of the [research on adverts](https://github.com/JorgeMP-3/oiksys/blob/JorgeMP-3/ads-research/docs/ads-research.md), asked for on 28 December 2026. **A sample, not the product:** an invented company, no server behind and no account of Meta or Google. It is not joined to `integration`.

**The question it answers:** does the owner understand, on the phone and without help, which campaign goes badly and why?

| File | What it is | If the owner says yes |
|---|---|---|
| `verdict.mjs`, `verdict.test.mjs` | The rules that say how a campaign goes, and their tests | **Stay.** Pure: figures in, verdict out |
| `words.js` | What is read on the screen, in Spanish. Each sentence is made from the figures. Only `IDEAS` is written by hand | A start |
| `figures.mjs` | The invented company, from a fixed seed | Stays as test data |
| `page.js`, `chart.js`, `drawings.js`, `page.css` | The page. The look is the one of the portal, from `public/_frame/v1` | To be looked at |

What changed from the rules of the earlier product: without a target it says nothing, a campaign only «gets worse» if it was better before, and a campaign with over a tenth of its days unread gets no verdict.

- **See it:** `node samples/ads/serve.mjs 4459` and open <http://127.0.0.1:4459/>.
- **Test the rules:** `node --test samples/ads/verdict.test.mjs`.
- **On the shared machine** it runs as `oiksys-ads-sample.service`, behind `tailscale serve` on port 8459. To take it away: `sudo systemctl disable --now oiksys-ads-sample`, delete the unit, and `sudo tailscale serve --https=8459 off`.
