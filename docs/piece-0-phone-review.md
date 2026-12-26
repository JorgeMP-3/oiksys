# Piece 0 phone review

**READY for the reviewed user journeys at `e904527c`** (stable patch ID `760f64a7a1cdd4811cd3ca3dd89e0a90be2e71bb` against `3a69195e`). The final shared link and a physical phone remain untested. This is a review branch only.

## Second pass

The requested tree `44289166` (stable patch ID `5bdb440b3ca861b29bbd200becb1e0c87da4b83d`) was **NOT READY**. Two findings went to the author.

1. The launch guide opened Inicio when the user chose Plane in the agency example. Verified the example workspace at `/demo/` after the change in `b229b998` and again at `e904527c`.
2. With a proposal and a format sharing an execution ID, both links in the client record opened the format with an approval button. Reproduced in WebKit and desktop Chromium using synthetic studio responses. Replayed in WebKit at `e904527c`. The proposal opened its own Plane address and the format retained its approval panel.

The earlier five cases passed at `44289166`. A read-only proposal opened without approval, a format beyond the first page kept its Plane link, unavailable studio data led to retry, both advertising counts appeared, the guide described the previous module menu and the reception sender appeared below the subject.

In the agency, confirming an approval changed the count from 13 to 12. Marking a notice as read changed 3 to 2. Reloading preserved both. A held approval disabled the button. After a background update, the first request retained the initial review version. A simulated conflict and another explicit confirmation sent the newer version. A denial removed the action. In two sessions, only the first approval succeeded.

Checked the launch notice, filters, client periods, client creation, copying, renaming, archiving, recovery, undo, search, appearance, sign-out, the cutting calculator and return paths. Compared the separate demonstration at `dd993082`. The example tools and administration page rendered after loading. The earlier HTTP observations remain outside this UI review.

## Initial navigation pass

Reviewed tree: `a51e8ed57d4a4584365049e90e2978b1a397771f`. Stable patch ID against `3a69195e`: `9d063946524cf571607b8d75719e526625f7ef44`.

Playwright WebKit 26.5 with touch, 390 × 664 and 664 × 390 CSS pixels in light and dark mode. Both examples opened as their owners. Each run visited Inicio, Avisos, Clientes and Menú. The agency showed the overdue task and its action on the first screen. The workshop showed an empty list and links to the three clients. In landscape the navigation moved to the left.

All 24 agency links and seven workshop links in Menú opened in each configuration. The browser returned to Menú or closed the new tab. This checks navigation only. Some destination screenshots still show loading states. The agency's Administración uses the previous header. Some requests there returned 404 and the tools reported a 400 for a CSP report.

The first agency pass also opened a task, a piece, a reception message, an offer, a notification, the account menu, search and the first client. The piece showed metadata and an approval button. No approval was sent.

The 182 initial screenshots and the selected second-pass evidence are retained with the review notes in `piece-0-a51e8ed5/` and `piece-0-44289166/`. The stopped test container retains the browser scripts and builds.
