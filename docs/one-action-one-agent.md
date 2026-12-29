# One action and one agent of the company

Proposal for [Core steps 4 and 5](core.md#the-order) · 29 December 2026 · [#91](https://github.com/JorgeMP-3/oiksys/issues/91)

**4. Move one appointment.** Marta asks her agent to move tomorrow’s piano lesson for Coral del Puerto. «Te toca» shows the agent, client, lesson, date and change from 10:00 to 11:00, school time. Marta approves on her phone, checks Citas and can undo. No clash check or message to the client.

Rescheduling changes one field. [Plane](contracts/oiksys-plane-tasks-v1.md#what-is-said-of-a-change-and-what-is-recorded) can finish a reassigned task up to nine seconds after checking. Leave its [agent step](plane-plan.md) pending. In an isolated [Citas](../deploy/appointments/server/book.mjs) trial on `f594b09d`, two identical moves returned revision 1, reversing gave 2 and a late repeat got 409. Neither call proved who moved it.

Adapt [team actions](contracts/oiksys-caja-v1.md#team-actions). Offer lookup and proposal only with Citas installed and [new consent](contracts/oiksys-mcp-connect-v1.md#areas). Bind the app’s five-minute preview to Marta, connection, app version, client, appointment, revision and exact times. Only Marta’s portal session accepts or rejects by ID, once. Check connection, consent, client, `mcp · editar` and Citas read/edit at proposal and again before execution.

Citas rechecks access and commits the move and unique receipt together only if the revision still matches. After interruption consult by the same ID until settled. A matching time alone proves nothing. Undo needs fresh approval, unchanged resulting revision, both times still ahead and no arrival.

## What to build and try

Twelve parts, about 48 hours including contracts, tests and review. One agent per four-hour part. Use invented data and a runnable example until the page is ready.

| Part | Work | What the owner can try |
|---|---|---|
| 4A | Proposal store and signed calls to a sample app | Alter or expire a preview. Nothing moves |
| 4B | Citas preview, move, receipt and reverse | Lose the reply. Find one receipt. Edit to block undo |
| 4C | Connector consent, lookup and proposal | Old connections see nothing. Agents cannot approve |
| 4D | Portal approval, recovery and record | Submit twice. See one result and both identities |
| 4E | «Te toca» and installed phone trial | Try Marta’s story, then disconnect before approving |
| 5A | [Only owners grant agents access](https://github.com/JorgeMP-3/oiksys/issues/91#issuecomment-8172889399) | An administrator cannot grant a hidden client by page or API |
| 5B | Person responsible, schedule, budget and run control | Start twice. Pause midway. Restore and try the old run |
| 5C | Connector and context grants | Confirm one text, edit another. Only the edit appears |
| 5D | External worker, timer and alarm | Stop it overnight. Get the warning and recover |
| 5E | List in «Te toca» | Remove a client. Even its count disappears |
| 5F | Company author and version in requests | Change a text. Luis cannot confirm the old version |
| 5G | Separate grant to ask and installed trial | Luis gets one question over two mornings and confirms |

In order, except **4B–D** in parallel (app, connector, portal server respectively) and **5C–E** (connector and server, deployment, page). Agree examples in 4A and 5B. Block all company runs until 5A.

## 5. The morning without Marta

At 07:00 local time a [systemd timer](../deploy/server/weekly.py) starts an isolated worker outside the Core. Its only route is the connector (MCP). It finds [current versions](contracts/oiksys-context-v1.md) with `confirmed: null`, even if an earlier version was confirmed. It posts references only for Marta, the person responsible. Every view rechecks the agent’s explicit client and context grants, Marta’s own read access and the unconfirmed version. Exclude private drafts.

Extend the disabled [agent checks](contracts/oiksys-agents-v2.md) beyond Plane. A private bridge signs each call under the agent’s own identity. The Core checks schedule and budget, authorises one two-minute run at a time and rechecks grants and run at commit. One agent, one list per local day. Record IDs, versions, outcomes and cost without words. Marta or an owner can pause in the portal. This invalidates the run and stops the worker. Restore leaves it off.

Retry a missed or failed run at 07:05 with fresh authority. At 07:15 a missing success signal triggers an [outside alarm](../deploy/server/watch.py) to the owner even if the host is down. Show failure, last success and manual retry. Never report zero on failure.

With permission, ask about the oldest unasked item each morning. Send «¿Sigue siendo correcto?» to the eligible area Marta assigned to that client. Extend [requests](contracts/oiksys-requests-v1.md) with a company agent as author and a version alongside `about`. Recheck before sending and confirming. Enforce one question per client, text and version across retries and days. Missing recipient, changed version or disagreement goes to Marta. No follow-up. Text never gives orders.

## Accounts and monthly cost

**$0 extra** on existing capacity and monitoring. Filtering and routing by rule need no model. If routing needs judgement, only the worker changes. Terms and standard prices checked 29 December 2026. USD per million input/output tokens, before tax. One call a day for 30 days, 4,000 in and 500 out each.

| Provider | Subscription terms for this unattended company service | USD in / out → month |
|---|---|---|
| OpenAI | [No shared login](https://openai.com/policies/services-agreement/). [Eligible apps](https://developers.openai.com/siwc/token-sharing-open-source) use an individual’s plan. Use a [service account key](https://developers.openai.com/api/docs/guides/api-keys) | [GPT-6 Luna](https://developers.openai.com/api/docs/pricing) 0.10 / 0.50 → 0.0195 |
| Anthropic | [Personal use of the Agent SDK](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan) can draw on a plan. [Automation needs permission or a key](https://www.anthropic.com/legal/consumer-terms). Use a [Console key](https://code.claude.com/docs/en/legal-and-compliance) | [Haiku 5.5](https://platform.claude.com/docs/en/about-claude/pricing) 0.10 / 0.50 → 0.0195 |
| Google | [Paid API for European Economic Area users](https://ai.google.dev/gemini-api/terms). Use a billed project key. [Eligible Google One Cloud credits](https://developers.google.com/profile/help/benefits) can offset usage | [Gemini 3.5 Flash-Lite](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.5-flash-lite) 0.30 / 2.50 → 0.0735 |

**Owner decisions.** Choose Citas. Name one responsible person and start list-only. Authorise the fixed internal question separately. Keep spending and external data off. If needed later, try Luna with invented data, a dedicated expiring key and $1/month. The Core reserves maximum cost before each call, keeps unknown charges reserved and refuses over-budget calls. [Provider enforcement can lag](https://developers.openai.com/api/docs/guides/spend-limits).

**Cheapest check before building.** Ask the three trial users when they last rescheduled, then route ten invented unconfirmed answers on paper. Reconsider if nobody reschedules or the responsible area is unclear.

**Assumptions for the other plans.** Skills grant nothing. Launch supplies spare capacity and monitoring. Citas stays outside the portal. No live use, third-party apps or agent-to-agent negotiation.
