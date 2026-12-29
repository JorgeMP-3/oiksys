# Which project to start from? 29 December 2026

**From none, whole. Ours goes on, and takes parts of others.** The best that was found, [Ad Studio, of theLeadRouter](https://github.com/jasonakatiff/theleadrouter-ad-studio), was missed in the first search and [tried on the 29th against an invented Meta](adverts-ad-studio.md).

- **It works:** it starts without a key of anybody, reads each advert by day, publishes and pauses, and does not repeat an order whose answer was cut.
- **It does not save us work:** what its reader and its store would save, about 4 to 6 hours, goes in joining it to OikSys. It is one more service to keep, with some 1 GB of memory and changes every day.
- **Two faults that matter here.** A person saw the adverts of a client who was not theirs. And a day that Meta did not send disappeared without a word.

**What we take:** [its calls to Meta](https://github.com/jasonakatiff/theleadrouter-ad-studio/blob/9ab2cc6/backend/app/delivery/provider.py) and [how it retries](https://github.com/jasonakatiff/theleadrouter-ad-studio/blob/9ab2cc6/backend/app/delivery/queue.py), under MIT, and from LangChain [how a person says yes](https://github.com/langchain-ai/paid-media-agent/blob/main/docs/architecture/writes-and-approvals.md). The [invented Meta](../samples/ads/invented-meta/) of the trial is the one of deliveries 2 and 3.

## Ad Studio, what was read before the trial

Read in its code at [`9ab2cc6`](https://github.com/jasonakatiff/theleadrouter-ad-studio/tree/9ab2cc6), of 28 December 2026: 39,000 lines of Python, 125 files of tests, four people since January.

| What we need | Has it? |
|---|---|
| **Meta: create, publish, pause, resume and budget of one advert** | Yes, with a queue that survives a restart and does not repeat an order whose result is not known |
| **The figures of each advert, by day, stored** | Yes: spent, views, clicks, results and their value. An advert that was not made in it has to be added one by one, and brings 35 days |
| **Google** | Half. It reads campaigns and adverts and stores nothing. It creates, pauses and enables campaigns, and **creates no adverts** |
| **Each person, their accounts** | For Meta: workspaces, and a permission by account and person. For Google and TikTok, not found |
| **Agents** | A key for each, for reading or for writing, that expires and can be taken away. It can do what its person can |
| **A person says yes before it is published** | **No.** With a writing key an agent publishes alone: the «confirm» is sent by the same agent. This is what OikSys has to put in front |
| **What it brings** | Four programs, PostgreSQL among them. It calls itself a release candidate and changes every day. Its writing of texts and pictures wants a key of Gemini |

## The others that people follow

By stars in GitHub. Many stars here do not mean a program that one can install.

| Project | What it is | For us |
|---|---|---|
| [claude-ads](https://github.com/AgriciDaniel/claude-ads) · 12,169 · MIT | Instructions and sums for an agent that judges adverts from an exported file | To read for [the reviewer](https://github.com/JorgeMP-3/oiksys/issues/189) |
| [google-ads-meta-ads-mcp](https://github.com/irinabuht12-oss/google-ads-meta-ads-mcp) · 9,885 · MIT | **No program inside,** only the door to a service of $89 a month | No |
| [NotFair](https://github.com/nowork-studio/notfair-plugin) · 4,461 · MIT | Good instructions for agents. The connection passes through their service | No |
| [paid-media-agent, of LangChain](https://github.com/langchain-ai/paid-media-agent) · 156 · Apache-2.0 | An analyst in Slack. The adverts pass through Pipeboard, and it lives in LangSmith | Copy [how a person says yes](https://github.com/langchain-ai/paid-media-agent/blob/main/docs/architecture/writes-and-approvals.md): to that exact change, once, with an end, and read again afterwards. The best that was found |
| [meta-ads-mcp, of mikusnuz](https://github.com/mikusnuz/meta-ads-mcp) · 106 · MIT | 134 actions of Meta in small TypeScript, with no service in between. Creates paused. Nobody approves | **The nearest to our language:** its calls, inside ours, beside the ones of Ad Studio |
| [mureo](https://github.com/logly/mureo) · 67 · Apache-2.0 | Runs at home, for one person: Meta and Google, asks before each change, writes it down and can undo it. One author. The edition for agencies is paid | The second way for Google, with AdLoop below |

## What the first search compared

GitHub columns give licence, non-bot contributor count since repository creation, latest GitHub release and test directory. Counts indicate participation, not current staffing. For [AGPL-3.0](https://www.gnu.org/licenses/agpl-3.0.html#section10) distribution I would accept MIT and Apache-2.0 with notices and AGPL-3.0 under its terms. Exclude both restricted licences below. MCP means Model Context Protocol, the interface agents use to call tools.

| Project | What works and what would need replacing |
|---|---|
| [Agentic Ads Studio](https://github.com/masgant99/nalarin-agentic-ads-studio) · [MIT](https://github.com/masgant99/nalarin-agentic-ads-studio/blob/main/LICENSE) · [1 since Sep 2026](https://github.com/masgant99/nalarin-agentic-ads-studio/graphs/contributors) · [none](https://github.com/masgant99/nalarin-agentic-ads-studio/releases) · [tests](https://github.com/masgant99/nalarin-agentic-ads-studio/tree/main/backend/tests) | Both networks. [Meta creation](https://github.com/masgant99/nalarin-agentic-ads-studio/blob/main/backend/app/api/v1/facebook.py#L309-L318) checks its own role. [Google](https://github.com/masgant99/nalarin-agentic-ads-studio/blob/main/backend/app/api/v1/google_ads.py#L337-L466) reads ads, pauses campaigns and accepts a caller’s confirmation flag to enable them. [Creation](https://github.com/masgant99/nalarin-agentic-ads-studio/blob/main/backend/app/services/google_ads_service.py#L226-L293) stops at paused campaign and optional group. Replace local users, active connection selection and direct calls. Adds Python and PostgreSQL. |
| [Ads Analytics Hub](https://github.com/thenish444/ads-analytics-hub) · [MIT](https://github.com/thenish444/ads-analytics-hub/blob/main/LICENSE) · [1 since Nov 2026](https://github.com/thenish444/ads-analytics-hub/graphs/contributors) · [none](https://github.com/thenish444/ads-analytics-hub/releases) · [tests](https://github.com/thenish444/ads-analytics-hub/tree/main/tests) | [Meta gallery and Google text](adverts.md#what-others-have-made), reporting only. Replace shared password and in-memory cache with client checks and history. No database. |
| [Braidscope](https://github.com/BraidScope/braidscope-agency-reporting) · [AGPL-3.0](https://github.com/BraidScope/braidscope-agency-reporting/blob/main/LICENSE) · [3 since Oct 2026](https://github.com/BraidScope/braidscope-agency-reporting/graphs/contributors) · [none](https://github.com/BraidScope/braidscope-agency-reporting/releases) · [tests](https://github.com/BraidScope/braidscope-agency-reporting/tree/main/py/tests) | [Agency reporting only](https://github.com/BraidScope/braidscope-agency-reporting/blob/main/docs/security-model.md). Map portal users and revocations into Supabase/PostgreSQL row policies. Still needs a writer. |
| [Meta Node SDK](https://github.com/facebook/facebook-nodejs-business-sdk) · [restricted](https://github.com/facebook/facebook-nodejs-business-sdk/blob/main/LICENSE) · [35 since 2017](https://github.com/facebook/facebook-nodejs-business-sdk/graphs/contributors) · [27.0.1](https://github.com/facebook/facebook-nodejs-business-sdk/releases) · [tests](https://github.com/facebook/facebook-nodejs-business-sdk/tree/main/test) | [ad-account.js](https://github.com/facebook/facebook-nodejs-business-sdk/blob/main/src/objects/ad-account.js#L521-L539) lists and creates ads, [ad.js](https://github.com/facebook/facebook-nodejs-business-sdk/blob/main/src/objects/ad.js#L275-L290) forwards updates including status. No approval gate. Use restricted to Facebook services. |
| [Google Python SDK](https://github.com/googleads/google-ads-python) · [Apache-2.0](https://github.com/googleads/google-ads-python/blob/main/LICENSE) · [48 since 2018](https://github.com/googleads/google-ads-python/graphs/contributors) · [35.2.0](https://github.com/googleads/google-ads-python/releases) · [tests](https://github.com/googleads/google-ads-python/tree/main/tests) | [Read](https://github.com/googleads/google-ads-python/blob/main/examples/basic_operations/get_responsive_search_ads.py), [create](https://github.com/googleads/google-ads-python/blob/main/examples/advanced_operations/add_responsive_search_ad_full.py#L483) and [pause](https://github.com/googleads/google-ads-python/blob/main/examples/basic_operations/pause_ad.py#L53-L65). Example enables the ad under a paused campaign. Caller controls spending. Prefer [REST](https://developers.google.com/google-ads/api/rest/overview) to another runtime. |
| [Meta MCP](https://developers.facebook.com/documentation/ads-commerce/ads-ai-connectors/ads-mcp-server/ads-mcp-server-overview) · hosted, source and tests unavailable | Reports, [creates paused, edits and activates](https://developers.facebook.com/documentation/ads-commerce/ads-ai-connectors/ads-mcp-server/ads-mcp-server-tools-ad-creation-and-management). Client asks for approval. No explicit pause tool listed. Meta account access alone cannot enforce portal revocation. |
| [Google MCP](https://github.com/googleads/google-ads-mcp) · [Apache-2.0](https://github.com/googleads/google-ads-mcp/blob/main/LICENSE) · [17 since 2025](https://github.com/googleads/google-ads-mcp/graphs/contributors) · [0.0.7](https://github.com/googleads/google-ads-mcp/releases) · [tests](https://github.com/googleads/google-ads-mcp/tree/main/tests) | [Search and six confirmed writes](https://github.com/googleads/google-ads-mcp#readme) for assets, video, labels and exclusions. No ad creation or status change. Python, optional file storage. |
| [AdLoop](https://github.com/kLOsk/adloop) · [MIT](https://github.com/kLOsk/adloop/blob/main/LICENSE) · [16 since Mar 2026](https://github.com/kLOsk/adloop/graphs/contributors) · [0.70.0](https://github.com/kLOsk/adloop/releases) · [tests](https://github.com/kLOsk/adloop/tree/main/tests) | Google reports, paused drafts, pause and enable. [approval.py](https://github.com/kLOsk/adloop/blob/main/src/adloop/safety/approval.py) uses a card or dialog but falls back to chat. [Plans](https://github.com/kLOsk/adloop/blob/main/src/adloop/safety/preview.py) default to process memory. Needs Python and portal approval. |
| [Pipeboard Meta MCP](https://github.com/pipeboard-co/meta-ads-mcp) · [BSL 1.1](https://github.com/pipeboard-co/meta-ads-mcp/blob/main/LICENSE) · [7 since 2025](https://github.com/pipeboard-co/meta-ads-mcp/graphs/contributors) · [1.0.128](https://github.com/pipeboard-co/meta-ads-mcp/releases) · [tests](https://github.com/pipeboard-co/meta-ads-mcp/tree/main/tests) | [Reports, creation, pause and resume](https://github.com/pipeboard-co/meta-ads-mcp#readme). Advertises confirmation. Embedded competing services restricted until 2029. Local storage requirements unverified. |

Neither SDK needs a database or user sign-in of its own. All live integrations need outbound access. A local connector would need a separate service, scoped credentials, an account allowlist and a fresh [portal check](contracts/oiksys-modulo-v1.md) per call. No verified memory figures for the 256 MiB limit.

## Changes to [the plan](adverts.md#order)

1. **Deliveries 1 to 4, no change.** 2 and 3 read the invented Meta that the trial left.
2. **At 5,** a [Google test manager and child](https://developers.google.com/google-ads/api/docs/best-practices/test-accounts): adverts can be created, enabled and paused there without spending, and there are no figures. It needs a Google login apart from the one of production.
3. **For Meta,** [creating an advert](https://developers.facebook.com/docs/marketing-api/reference/ad-account/ads) admits `validate_only`, which checks and saves nothing. No account for tests could be confirmed.
4. **After 6,** pausing, creating paused and publishing are three permissions. Publishing needs the yes of a person to that account, that exact advert and that budget, once and with an end. Afterwards it is read again, and an order whose result is not known is never repeated.

**Not checked.** Only Ad Studio was run, and no account was used. The six of the second table were read by their page, and the code only of Ad Studio and meta-ads-mcp.
