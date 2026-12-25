# Probes of the review of PR 14

Not for merging. They ran inside a container, with this revision in `/srv/new` and `integration` before the change (`71bf09b`) in `/srv/base`. All data is invented.

| File | What it does |
|---|---|
| `crawl.mjs` | Follows every visible link as each person, on a computer and a phone viewport, and lists failed reads, dead links and words that should not appear |
| `matrix.mjs`, `cmpjson.mjs` | Ask every route as each person, and compare the answers of two servers |
| `shots.mjs`, `pix.mjs`, `look.mjs`, `sheet.mjs` | Captures, their comparison pixel by pixel, and the three pictures |
| `lock.mjs` | The owner classifies herself as a guest on the screen. Needs a workshop of its own: it leaves her out |
| `oust.mjs` | The same from a second administrator, and grants to a guest and to somebody unclassified |
| `basecls.mjs` | The same change in the agency, before and after |
| `real.sh`, `idp.mjs`, `realwalk.mjs` | The steps of `docs/without-plane.md` with a real PostgreSQL and an invented accounts service |
| `emg.mjs`, `emglink.mjs` | The emergency command with and without the local membership, and what each front page does with its link |
