# Adverts: one panel with all of them

Plan of 29 December 2026. **Nothing here is built.** The owner asked that day for «a control panel where all the adverts of Meta, etc. can be seen graphically», inside OikSys, as an application that is installed and not as part of the Core. It follows [the research of the 28th](https://github.com/JorgeMP-3/oiksys/blob/538151fe/docs/ads-research.md) and changes one thing in it: the page began with campaigns, the worst first. It now begins with the adverts, all of them, with their pictures.

**First delivery: the panel, installed in an invented company, with invented figures. 30 December, 12:00.** About eight hours with its review, supposed.

## What a person can do

**Example.** Marta looks after the adverts of three clients of an agency. On her phone she opens «Panel de anuncios». She sees what was spent this month, how many contacts it brought and what each one cost, day by day, and under it the 46 adverts that are running, each with its picture. She keeps only the bakery. The advert that takes most of its money comes first, and it belongs to a campaign that goes badly. She opens it, and sees the picture whole, its text, and its days. Luis, who does not have the bakery, does not see it, in any figure either.

| Screen | What it has |
|---|---|
| **The panel** | Spent, contacts and cost of each contact in the period, against the period before. One chart by day, with Meta and Google told apart |
| **All the adverts,** under it | A card for each: picture, text, network, what it spent, contacts, cost of each, and a small chart. Two in a row on a phone, more on a computer |
| **Choosing** | By client, network, period (7, 30 or 90 days), and running or stopped. By most spent, dearest, cheapest or newest |
| **One advert** | The picture large, the whole text, its days in a chart, its campaign and the other adverts of it |
| **By campaigns** | The list of [the trial page](https://development.tail225518.ts.net:8459): the worst first, with the sentence that says why |
| **The page of a client,** in the portal | Spent, contacts and cost of each in 30 days, and the way to the panel |

## What an advert is, and what is said of it

| Case | What the panel does |
|---|---|
| **Is it doing well?** | **The warning belongs to the campaign, and the card shows it.** One advert alone is rarely enough to know: with €10 a day and a target of €25, 85 of every 100 adverts that cost twice the target still say «not known yet» after 30 days (2,000 invented adverts for each case, with the rules of the trial page). A panel that judged each one would be grey, or would lie. The advert gets a verdict of its own only when the rule gives one |
| **The days it judges** | The last five weeks, whatever period is on the screen. Otherwise choosing «7 days» would turn everything into «not known yet» |
| **A Google search advert** | It has no picture. The card draws its headline, text and address, as they are read in the search |
| **Performance Max,** of Google | [There are no figures for each advert](https://developers.google.com/google-ads/api/performance-max/asset-group-reporting): Google puts them together from a group of pictures and texts. The group is one card, and says so |
| **Several pictures, or a video** | The first picture, with «5 imágenes» or «Vídeo». The figures are of the whole advert. The video does not play here |
| **Without a picture** | The card says it. It is never left out: what it spent is in the total |
| **What a contact may cost** | One target for each client, written by whoever has that permission. Without it, there are figures and no warning |

## Order

| | Delivery | Ends when | Hours, supposed |
|---|---|---|---|
| **1** | **The panel,** with invented figures | It installs in the invented agency, and the owner opens it on the phone | 8 |
| **2** | **The way out, for a key of the company.** Today [the contract](contracts/oiksys-way-out-v1.md) only has a key for each person, used while that person asks, for one address and answers of a program | A program reads each night with one key, only the addresses accepted, and cannot write | 6 to 8. It is Core, and touches keys |
| **3** | **Reading Meta and Google,** from invented servers that answer like theirs | The panel shows the same that those servers have, also after a day that failed and a figure corrected later | 8 |
| **4** | **A real account,** put by the owner | The figures match the ones of Meta and Google | 2, and what they take |
| **5** | **Agents read the same** | An agent and the panel give the same figure | With [the second of Next](plan.md#next) |

**The first point where something can be tried** is half way through the first delivery: the panel and the cards, on a phone. Opening one, the campaigns and the rest come after. Deliveries 2 and 3 do not begin until the owner has used the first.

## Rules for the builder

Each one was read in the code or the contracts at `6f2d9728`, or tried.

| Rule | Why |
|---|---|
| **The title is «Panel de anuncios» and the path is not `/anuncios/`** | The title «Anuncios» and that path belong to an application of the portal, and the installer refuses them (`builtInTitles` and `reserved`, `devkit/modules/application.mjs`). Freeing them touches the portal, and goes with [what leaves it](out-of-the-portal.md) |
| **The invented figures say so on every screen,** and their pictures are drawn for this | Nobody may take them for real, or think that a company was read |
| **The figures come through one door,** with the invented source behind it | Deliveries 3 and 4 change the source and not the page |
| **The pictures are served by the application,** as small copies | The portal admits no picture from another address (`img-src 'self' data:`), and the addresses that Meta gives [are temporary](https://developers.facebook.com/docs/marketing-api/reference/ad-image) |
| **Nothing the first version keeps has to be saved later** | `update-app` accepts no change in the manifest except `version`, and declaring a way out is one. For delivery 3 it is taken out and installed again, and starts empty. Only targets are lost, over invented figures |
| **Clients are the ones of the pass,** checked again on each request, also in totals, counts and pictures | Luis cannot find out from a total what he may not see |
| **Unknown is `null`, never zero, and currencies are never added** | The rules of [the research](https://github.com/JorgeMP-3/oiksys/blob/538151fe/docs/ads-research.md#1-what-we-already-had) |
| **It is usable with 1,000 adverts** | An agency with thirty clients has them. The invented agency can make them for one test |

**Where:** `deploy/adverts/`, beginning with a copy of Campañas or Citas. From [the trial page](https://github.com/JorgeMP-3/oiksys/tree/JorgeMP-3/ads-sample/samples/ads) come the rules and their tests, the invented company and the charts. Nothing changes in the portal, the kit or the installer.

**It is done when,** on an installed server: the example above works with two accounts, one on a phone; Luis gets a 404 for the advert, its picture and its client; and the sum of the cards is the total of the panel.

**Not worth testing:** the figures one by one, other browsers than Safari and Chrome, and what the installer already tests with Citas.

## What stays out

Stopping an advert, changing a budget or creating one: they spend money, and are asked apart. Also other networks, sales, reports to send, playing videos, an AI of our own that explains, and rows in Inicio.

## What others have made

Looked at on 29 December, on GitHub, without running any. The question was who shows every advert with its picture.

| Program | What it is | For us |
|---|---|---|
| [ads-analytics-hub](https://github.com/thenish444/ads-analytics-hub) | The nearest: a gallery of adverts of Meta with picture, headlines of Google, and figures on each card. MIT. One commit, of 4 December | One password for everybody, and no permission by client. Useful to read how it asks Meta and Google, in delivery 3 |
| [calebjunwoo/ads-dashboard](https://github.com/calebjunwoo/ads-dashboard) | Campaigns against sales. MIT. Three weeks old, one author | Compares with a shop. No gallery found |
| [zernio-dev/ads-dashboard](https://github.com/zernio-dev/ads-dashboard) | Many networks. MIT | Everything passes through a paid service of theirs |

**None is used as it is,** for the reason of the 28th: they bring their own sign-in, so taking a client away in OikSys would not take it away there.

**Charts: the ones of the trial page.** They are already written, work with the keyboard and need no library. If the panel later asks for more, such as getting closer or comparing many lines, [uPlot](https://github.com/leeoniya/uPlot) is the one to use: MIT, no dependencies, 22 KB.

## What is least certain

- **By client.** It fits an agency. A company that advertises itself, such as the invented school, has students in that list and not advertisers. It would have to register itself as one more client. Not tried.
- **What Meta lets us read** of an advert made from a post of a page. [One user of a paid connector](https://support.fivetran.com/hc/en-us/community/posts/25748000485399-Connector-Improvement-Facebook-Ads-Creative-Ad-Images) says that the permanent address of the picture comes empty for most of them. Only a real account settles it, in delivery 4.
- **The hours.** Citas took seven and a half, and has fewer screens.

## What only the owner decides

Connecting a real account, and which one goes first. Nothing of the first three deliveries waits for it.
