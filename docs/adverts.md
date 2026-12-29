# Adverts: one panel with all of them

Plan of 29 December 2026, corrected the same day after another agent tried to prove it wrong. **Delivery 1 is in [`deploy/adverts`](../deploy/adverts), with invented figures** ([how it is installed](install.md#panel-de-anuncios-with-invented-figures)); the rest is not. The owner asked for «a control panel where all the adverts of Meta, etc. can be seen graphically», inside OikSys, as an application that is installed and not as part of the Core. [The research of the 28th](https://github.com/JorgeMP-3/oiksys/blob/538151fe/docs/ads-research.md) began with campaigns, the worst first. This begins with the adverts, all of them, with their pictures.

**First delivery: that panel installed in an invented agency, with invented figures. 30 December, 12:00 at the latest.** About four hours, supposed. **No real advert is seen until delivery 4.**

## What a person can do

**Example.** Marta looks after three clients of an agency. On her phone she opens «Panel de anuncios». She sees what was spent in the last 30 days, how many contacts it brought and what each one cost, day by day, and under it every advert with its picture. She keeps only the bakery. The advert that takes most of its money comes first, and its card says that its campaign goes badly. She opens it, and sees the picture whole, its text and its days. Luis, who does not have the bakery, finds it nowhere, and not in a total either.

| Screen | What it has |
|---|---|
| **The panel** | Spent, contacts and cost of each, against the days before. Two charts by day, money and contacts, with Meta and Google told apart |
| **All the adverts,** under it | A card for each: picture, text, network, client, what it spent, its contacts and what each cost. Two in a row on a phone |
| **Choosing** | By client, network, period (7, 30 or 90 days), and running or stopped. By most spent, dearest, cheapest or newest |
| **One advert** | The picture large, the whole text, its days in a chart, its campaign and the other adverts of it |
| **Campaigns** | The worst first, with the sentence that says why |

**The totals are always the sum of the cards that are seen,** also the stopped ones that spent something. The adverts that spent nothing in those days are counted under the list, so that none is lost.

## What an advert is, and what is said of it

| Case | What the panel does |
|---|---|
| **Is it doing well?** | **The warning is of the campaign, and the card shows it as such:** «Su campaña va mal». One advert alone is rarely enough to know: with €10 a day and a target of €25, 85 of every 100 adverts that cost twice the target still say «not known yet» after 30 days (2,000 invented ones for each case, with the rules of the trial page). The advert gets a warning of its own only when its own figures allow it |
| **Which days it judges** | The last five weeks, always, and the sentence says so. With the seven days on the screen nearly everything would be «not known yet». A campaign that goes badly in five weeks and well in the last one does not warn on the cards: it has been put right |
| **A Google search advert** | It has no picture. The card draws its headline, text and address, as they are read in the search |
| **Performance Max,** of Google | [There are no figures for each advert](https://developers.google.com/google-ads/api/performance-max/asset-group-reporting): Google makes them from a group of pictures and texts. The group is one card, and says so |
| **Several pictures, or a video** | The first picture, and what it is. The figures are of the whole advert. The video does not play here |
| **A picture or a day that could not be read** | The card says it. It is never left out, and is never a zero |

## Order

| | Delivery | Ends when | Hours, supposed |
|---|---|---|---|
| **0** | **The screen,** as a page with invented figures | The owner finds in it, without help, a stopped advert and the one that spent most of a client | Done today |
| **1** | **The panel, installed.** It only reads and stores nothing: the figures and the targets come with it | In an invented agency, with two accounts, the example above works. **Done on 29 December:** installed in an invented company, and tried there with two accounts at the size of a phone | 4 |
| **2** | **One advert of an invented Meta,** with its picture, read at night with nobody there. The contract is written with it: which account is of which client, who may ask, where the key is, and from where the pictures come | It is in the panel for whoever has that client, and for nobody else | 5. It touches the Core and keys |
| **3** | **All of that invented Meta,** with its history | The panel shows the same as it has, also after a night that failed and a figure corrected later | 6 to 8 |
| **4** | **One real account of Meta,** put by the owner | Its figures match the ones of Meta | 2, and what Meta takes |
| **5** | **Google** | The same | 6 |
| **6** | **Writing a target, the three figures on the page of a client, and agents that read the same** | – | With [the second of Next](plan.md#next) |

**2, 3 and 4 are made by us.** [Ad Studio](adverts-ad-studio.md), the best free program that was found, was tried on 29 December and saves nothing once it has to follow the clients of OikSys. Its calls to Meta are copied, and [the invented Meta](../samples/ads/invented-meta/) of that trial is the one that 2 and 3 read. **A day that Meta does not send is written down as not known:** there it disappeared.

**2 began on 29 December, for the 30th at 18:00.** It does not wait for the word of the owner on the panel: whose each account is, who may ask, where the key is and where the pictures come from do not change with how the panel looks. **3 does wait for it.** Nothing waits for a review. Each of 1 and 2 has one after it is joined, only of who sees what and of the key, and before real figures arrive.

**Why reading Meta is not only «a key of the company».** [The way out](contracts/oiksys-way-out-v1.md) that exists was made for the tasks of Plane. In it every request is of a person who is there, on a project of a client, to one address, with their own key. Here nobody is there at night, the account is of the company, and the pictures come from other addresses. For Google there is more: it is read with a POST to an address with a colon, and `devkit/modules/application.mjs` refuses the colon and takes a POST as a change.

## Rules for the builder

Each one was read in the code or the contracts at `6f2d9728`, or tried.

| Rule | Why |
|---|---|
| **The title is «Panel de anuncios», and neither the name nor the path is `anuncios` or `ads`** | They belong to an application of the portal, and the installer refuses them (`devkit/modules/application.mjs`). «Panel de anuncios», `adverts` and `/panel-de-anuncios/` were tried and are accepted |
| **Who sees what is asked as Citas asks it** (`whoAsks` and `waitsFor`, `deploy/appointments/server/application.mjs`): the pass, and the clients of now for `leer`, on each request, also for a total, a count and a picture | The clients inside the pass may be some seconds old. A client that is not theirs is a 404, no permission is a 403 and «Sin acceso», no client yet has its own page, and what cannot be asked is a 503 |
| **The figures come through one door,** with the invented source behind it | Deliveries 3 to 5 change the source and not the page |
| **The figures are invented and say so on every screen** | Nobody may take them for real |
| **The pictures are served by the application** | The portal admits none from another address (`img-src 'self' data:`), and the ones that Meta gives [are temporary](https://developers.facebook.com/docs/marketing-api/reference/ad-image) |
| **This sample has no storage** | [`update-app`](install.md#update-an-application) can add a way out and actions while keeping earlier permissions. Adding storage or changing the description «Todo es inventado» still needs a separate plan before real figures arrive |
| **Unknown is `null`, never zero. Each currency has its own total** | [The rules of the research](https://github.com/JorgeMP-3/oiksys/blob/538151fe/docs/ads-research.md#1-what-we-already-had) |
| **It can be used with 1,000 adverts** | An agency with thirty clients has them |

**Where:** [`deploy/adverts`](../deploy/adverts). What the server answers is at the top of `server/application.mjs`; the one door to the figures is `server/source.mjs`. The sample it comes from stays in [its branch](https://github.com/JorgeMP-3/oiksys/tree/JorgeMP-3/ads-panel-sample/samples/ads). `node test-support/company-with-adverts.mjs` opens an invented agency that already has it, as Marta and as Luis. Nothing changed in the portal, the kit or the installer.

**It is done when,** on an installed server: the example works with two accounts, one on a phone; Luis gets a 404 for the advert, its picture and its client; and taking the bakery away from Marta takes it away here on the next request.

**Not worth testing:** the figures one by one, the installer, which Citas already tests, and other browsers than Safari and Chrome.

## Afterwards: agents that do everything

The owner, 29 December: in future «los propios agentes puedan parar anuncios, crear anuncios, publicar anuncios, es decir, todo». None of it is in deliveries 1 to 6, and all of it begins with invented adverts.

| | What an agent does | Who says yes |
|---|---|---|
| **7** | It warns, and then proposes to stop: [the reviewer](adverts-reviewer.md) | A person with that client, to that advert |
| **8** | Prepares a new advert, and leaves it paused in the network | Nobody: it does not spend |
| **9** | Publishes it, or changes what it may spend | A person, to that exact advert and that amount, once. What is not approved in its time expires |
| **10** | Does some of it alone | Only the owner opens it, for one client, one kind of change and an amount, with an end |

**What is prepared now because it is cheap, and would be dear later:**

- **The networks come from the data,** and are not two that the page knows. TikTok or another is one more.
- **Each advert keeps its network, its account, its campaign and the identifier that the network gives it.** Without it nobody can order it to stop.
- **More is stored than is shown,** from the first real night: views, clicks, and what the sales were worth. The past cannot always be asked for again.
- **What counts as a contact has a name for each client.** For a shop it is a sale.
- **Seeing, pausing, preparing and publishing are four permissions,** by client.
- **Whoever installs accepts the new requests.** The first way out needs an address. Further routes use that same address. Whoever administers grants each new action afterwards. **A change in how data are stored is still refused,** so delivery 2 declares its storage as 3 will need it, and is installed again once, while there is nothing to lose.

**What still stays out:** reports to send, playing videos, and rows in Inicio.

## What others have made

Looked at on 29 December, on GitHub, without running any. The question was who shows every advert with its picture. Who creates and stops them is in [another document](adverts-projects.md).

| Program | What it is | For us |
|---|---|---|
| [Creative Lab](https://github.com/miguelcruz-cmyk/creative-lab) | The nearest on the screen: a card for each advert, with its picture and the figures that one chooses. Only Meta works. Apache-2.0. One commit, of June | One password for everybody. Its idea of the cards is the one we follow |
| [ads-analytics-hub](https://github.com/thenish444/ads-analytics-hub) | A gallery of Meta, and the headlines of Google. MIT. One commit, of 4 December | One password for everybody. Useful to read how it asks both, in deliveries 3 and 5 |
| [ads-dashboard, of calebjunwoo](https://github.com/calebjunwoo/ads-dashboard) | Campaigns against sales. MIT. Three weeks old | No gallery found |
| [ads-dashboard, of Zernio](https://github.com/zernio-dev/ads-dashboard) | Many networks. MIT | Everything passes through a paid service of theirs |

**None is used as it is:** with one password for everybody, taking a client away in OikSys would not take it away there.

**Charts: our own,** the ones of the page. They are written, work with the keyboard and need no library. If the panel later asks for more, such as getting closer, [uPlot](https://github.com/leeoniya/uPlot) is the one to use: MIT, no dependencies, 22 KB.

## What is least certain

- **By client.** It fits an agency. A company that advertises itself, such as the invented school, has students in that list and not advertisers. It would have to register itself as one more client. Not tried.
- **What Meta lets us read** of an advert made from a post of a page. [One user of a paid connector](https://support.fivetran.com/hc/en-us/community/posts/25748000485399-Connector-Improvement-Facebook-Ads-Creative-Ad-Images) says that the permanent address of the picture comes empty for most of them. Only a real account settles it, and that is why delivery 4 is one account, before Google.
- **The hours,** all of them.

## What only the owner decides

Connecting a real account, and which one goes first. Deliveries 1 to 3 do not wait for it. Later, who may publish, and how much may be spent.
