# Adverts: what exists, and what we would do

Research of 28 December 2026. **Nothing here is built.** The owner decides at the end of section 5.

**Recommendation: join both.** Build a small new application outside the portal. Bring back our rule that says when an advert goes badly, and read Meta and Google through their official interfaces. Leave the rest of the earlier application in the archive. First step: one assignment, with invented data, to look at on the phone.

Each claim links to what was read. «Supposed» marks what was not checked. Earlier code is quoted at [`545391e`](https://github.com/JorgeMP-3/oiksys-app/tree/545391e03937bc64eb822f751509a314e9862642), the last version of the archive.

## 1. What we already had

`modulos/anuncios`: 1,027 files, about 51,000 lines of Python, 44,000 of screens and 55,000 of tests. It has a wall of adverts with charts, verdicts, advice from AI models, emails, reports and proposals.

**It only knew Meta.** It [refuses any other provider](https://github.com/JorgeMP-3/oiksys-app/blob/545391e03937bc64eb822f751509a314e9862642/modulos/anuncios/anuncios/ingesta.py#L161), and it never called Meta itself: another program, the gateway, [sent it the figures](https://github.com/JorgeMP-3/oiksys-app/blob/545391e03937bc64eb822f751509a314e9862642/docs/contracts/oiksys-ads-ingesta-v1.md). OikSys no longer has that program. For Google there is nothing to bring back.

| Part | Bring back? | Why |
|---|---|---|
| **The verdict**, [`veredictos.py`](https://github.com/JorgeMP-3/oiksys-app/blob/545391e03937bc64eb822f751509a314e9862642/modulos/anuncios/anuncios/veredictos.py), first 270 lines | **Yes, rewritten** | Plain arithmetic, no AI, no database, with tests. An installed application [runs on Node](contracts/oiksys-modulo-v1.md#package-for-the-standalone-server), so it has to move from Python to JavaScript |
| **The rules about figures:** unknown is `null` and never zero, currencies are never added, a day that failed to load is said | **Yes** | [Written](https://github.com/JorgeMP-3/oiksys-app/blob/545391e03937bc64eb822f751509a314e9862642/docs/contracts/oiksys-ads-v1.md#convenciones) and already thought through |
| **The screens** | No | Most are [copied from our modified Plane](https://github.com/JorgeMP-3/oiksys-app/blob/545391e03937bc64eb822f751509a314e9862642/modulos/anuncios/web-react/README.md), with a layer of adapters. The new design is another |
| **AI readers, emails, sales-program reports, writing in Meta** | No | They hang from the gateway, from timers of the old server or from the needs of car dealers. Writing in Meta was [only a document](https://github.com/JorgeMP-3/oiksys-app/blob/545391e03937bc64eb822f751509a314e9862642/docs/contracts/oiksys-ads-escritura-v1.md) |

Bringing all of it back would cost several times the recommendation (supposed, from its size and those ties), and would still lack Google.

## 2. What others have made

Repositories, releases and source opened on 28 December. Meta's connector has no public source, so there it is what Meta says.

| Tool | Licence, last release | Only reads? | For us |
|---|---|---|---|
| **[Google's connector for agents](https://github.com/googleads/google-ads-mcp)** | Apache-2.0. v0.0.7, 14 Dec. By Google | No: 3 tools read and 6 write. The writing ones [can be turned off](https://github.com/googleads/google-ads-mcp/blob/main/ads_mcp/tools_config.yaml) | Runs on our server. Tells Google that it is used. Young |
| **[Meta's connector for agents](https://developers.facebook.com/documentation/ads-commerce/ads-ai-connectors/ads-mcp-server/ads-mcp-server-overview)** | Not open: Meta runs it. [Open to any application](https://developers.facebook.com/blog/post/2026/07/16/meta-ads-mcp-server/) since July | No, but it [accepts a read permission](https://developers.facebook.com/documentation/ads-commerce/ads-ai-connectors/ads-mcp-server/ads-mcp-server-get-started) | Also [points out odd results and compares with similar advertisers](https://developers.facebook.com/documentation/ads-commerce/ads-ai-connectors/ads-mcp-server/ads-mcp-server-tools-comprehensive-reporting) |
| **[Braidscope](https://github.com/BraidScope/braidscope-agency-reporting)** | AGPL-3.0. v0.3.0, 23 Dec. Two months old, few authors | Yes | The nearest: Meta and Google on our own server, for agencies. Brings its own accounts and permissions. Warnings are «not built». Its default Meta version, v20, is long behind the current v27 |
| **[OpenADS](https://github.com/RapidWombat-com/OpenADS)** | AGPL-3.0. 0.3.0. One month old, one author | Yes for Meta and Google | Clean and honest with figures. Only installs on Cloudflare, and keeps no history |
| **[dlt](https://github.com/dlt-hub/verified-sources)**, copies data | Apache-2.0. 1.34, 22 Dec | Yes | Its Meta and Google parts say «tested only once» |

**None can be used as it is.** The two dashboards, Braidscope and OpenADS, bring their own sign-in, so taking a client away in OikSys would not take it away there. Neither says that a campaign goes badly. Google's connector and OpenADS are good examples to read while building.

**The official connectors do not replace the application either.** An agent connected straight to Meta does not pass through the permissions or the record of OikSys.

Left out: [Madison](https://github.com/zernio-dev/madison), whose data passes through a third company. [Airbyte](https://github.com/airbytehq/airbyte), whose two connectors are not free software. [Metabase](https://github.com/metabase/metabase), good for charts, but one more program with its own accounts. [Pipeboard](https://github.com/pipeboard-co/meta-ads-mcp), the best known unofficial connector for Meta, archived since its last change on 1 December. Paid, for comparison: [Supermetrics](https://supermetrics.com/pricing) from €39 a month and [Funnel](https://funnel.io/pricing) from $300 a month, both paid by the year.

## 3. What Meta and Google ask

| | Meta | Google |
|---|---|---|
| **To read your own figures** | An application of the «Business» type with the permission [`ads_read`](https://developers.facebook.com/documentation/ads-commerce/marketing-api/get-started/authorization). No review | A Google Cloud project with [«Explorer» access](https://developers.google.com/google-ads/api/docs/api-policy/access-levels). **Since 9 September the developer token is [no longer needed](https://developers.google.com/google-ads/api/docs/get-started/dev-token)**, and older guides are wrong |
| **How long** | Not stated. Supposed: one sitting | Reviewed by a machine «in most cases». The next level, «typically within minutes» |
| **To read the accounts of others** | Review of the application and [verification of the company](https://developers.facebook.com/documentation/development/graph-api/overview/access-levels). No time is given | The same project, if they give it access (supposed). The «Standard» level, for unlimited use, takes 10 working days |
| **Key for the server** | A system user. The key [lasts 60 days or does not expire](https://developers.facebook.com/docs/marketing-api/businessmanager/systemuser/install-apps-and-generate-tokens) | A [service account](https://developers.google.com/google-ads/api/docs/oauth/service-accounts), up to 20 advertising accounts. The only permission they document also allows writing, so our code must only read |
| **Limit** | [A quota of 600 an hour per account, plus 400 for each active advert](https://developers.facebook.com/docs/marketing-api/overview/rate-limiting), at the first level | 2,880 operations a day |
| **Upkeep** | Versions last [about a year](https://developers.facebook.com/documentation/ads-commerce/marketing-api/marketing-api-changelog) | [About a year](https://developers.google.com/google-ads/api/docs/sunset-dates), two updates a year at most |
| **Price** | None mentioned in the pages read | None mentioned in the pages read |

**If many companies install OikSys,** each should create its own application at Meta and its own project at Google. This is our reading: the pages say nothing of a product that others install. Then each reads only its own accounts, no key is shared, and OikSys needs no approval. The cost is a guided setup for each. One shared application would make OikSys responsible for the review and for everybody's data. **An agency that reads its clients' accounts is in the harder case at Meta.**

## 4. How to tell that a campaign goes badly

**Plain rules are enough to start,** and the earlier engine has them. A target, what one result may cost, is the most important figure. Without it, the engine compares with the company's own average, and then a company where everything goes badly sees nothing wrong.

| What it says | When |
|---|---|
| **Spending without results** | No results, and it has spent what three should cost |
| **Expensive** | 20 results or more, and each costs over 1.5 times the target. With fewer, only if chance does not explain it (under 5%) |
| **Getting worse** | The last full week is worse than chance explains |
| **Not known yet** | Three days or less with little spent, too few results, no target and no average, or no figures. We would add: days that did not load |

**How much data.** The earlier engine was run here on 4,000 invented adverts for each case, with a target of €20:

| Real cost | After spending €400 | After spending €800 | After spending €1,600 |
|---|---|---|---|
| On target | wrongly «bad» 0% | 0.8% | 0.1% |
| Twice the target | found 22% | 76% | 98% |
| Three times | found 66% | 93% | 100% |

So with little money the honest answer is often «not known yet». Judging the whole campaign gives an answer sooner than each advert. The test is kind to the engine: it uses the same idea of chance. Of the adverts on target, 5% are called «spending without results» when they reach three times the target.

**What has to change:** it judges adverts, not campaigns. It only counts contacts («leads»), in Meta's words. Its three business lines are those of car dealers. The old gateway [read again the last 7 days](https://github.com/JorgeMP-3/oiksys-app/blob/545391e03937bc64eb822f751509a314e9862642/docs/plan/anuncios-inventario.md), but Meta [corrects figures for 28](https://developers.facebook.com/documentation/ads-commerce/marketing-api/insights/best-practices). Google asks to wait [two weeks or two cycles of conversion](https://support.google.com/google-ads/answer/13020501), whichever is longer, after changing how it bids.

**What needs an AI:** why it goes badly, looking at the picture and the text, and what to try. It should explain the verdict and never change it. The agent each person already has can do it, at no cost to OikSys.

## 5. What we would do

**A small application, like [Citas](../deploy/appointments):** one page for the phone with the worst first, one sentence with the reason, a chart per campaign, and the same answer for agents. It only reads.

**One obstacle, in the Core.** Today an installed application has [no way out to the Internet](contracts/oiksys-modulo-v1.md#package-for-the-standalone-server), and the contract offers no place for a key of Meta or Google. That protects the company and should stay as the normal case. This needs an exception: only to the addresses that an application declares, with a key the owner puts in the server.

| Step | Assignments of about 4 hours | Ends when |
|---|---|---|
| **1. Trial with invented data** | 1 | The owner opens it on the phone and understands which campaign goes badly and why |
| **2. The application:** permission per client, targets, history, package | 1 to 2 | It installs in an invented company |
| **3. Core: the way out and the key** | 1 to 2 | It reaches Meta and Google and nothing else |
| **4. Reading Meta** | 1 | Its figures match those of Meta's own page |
| **5. Reading Google** | 1 | The same, for Google |
| **6. Agents** | 1 | An agent and the page give the same answer |

**Six to eight in total,** supposed. Only step 1 is needed to decide on the rest. Steps 3 and 6 touch the Core, and [the connector does not see installed applications yet](core.md#the-nine-pieces), so they wait for it.

**Running cost:** no fee found at Meta or Google. It fits in the server OikSys already has (supposed). No AI is paid for. Somebody updates the versions once or twice a year.

**What stays out:** stopping adverts or changing budgets, creating them, other networks, emails, sales figures, and AI of our own.

**What only the owner can do or decide:**

1. Whether step 1 is done now or after the Core. Recommended: step 1 now, the rest after [step 0](core.md#the-order).
2. What counts as a result (a contact, a sale, a call), and what one may cost.
3. Whose accounts are read first: the company's own, or those of clients. Recommended: its own.
4. Later, create the application at Meta and the project at Google, and put the keys.

## What is least certain

- **Meta's first level.** The [same page](https://developers.facebook.com/documentation/ads-commerce/marketing-api/get-started/authorization) says that it is enough for your own accounts and that it is «for development only». OpenADS [uses it that way](https://github.com/RapidWombat-com/OpenADS/blob/main/docs/SELF_HOSTING_META_ADS.md). Only a real account settles it.
- **Whether 1.5 times, 20 results and three days suit another kind of company.** They come from the earlier product, whose clients were car dealers.
- **The assignments.** Nobody has built an application here that goes out to the Internet.
- **Not tried:** no account, key or real figure was used, and no tool of section 2 was run.
