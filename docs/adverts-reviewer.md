# A reviewer of adverts: does it work, and should it be stopped

Plan of 29 December 2026. **Nothing of it is built.** The owner asked for a program that says whether the adverts work, and stops them or warns, with language models of any provider and with new kinds, such as Jev. It goes inside [the panel of adverts](adverts.md).

**Recommended: the figures decide, a model looks and explains, and a person stops.** First a test bench with invented adverts, without a model: about one hour of an agent (supposed) and no spending. Then two models on it, with a limit of $5.

## Example

It is 8 January. Marta looks after a bakery and a kitchen shop. She opens «Revisor» on her phone:

- **A warning.** «El roscón que se acaba el día 5» is still running. Its figures say nothing yet, but whoever reads it sees that it is late.
- **A proposal.** An advert for kitchens has spent €150, and there a contact may cost €25. It should have brought six and has brought none, which happens by chance to 1 good advert in 400. She presses «Parar», and it is written that it was her.
- **A silence.** Her best advert had a bad day yesterday. One day says nothing, and neither does the reviewer.

Luis, who has neither client, sees none of it.

## What decides and what explains

| Question | Who | Why |
|---|---|---|
| Is it dear, or is it chance? | **Arithmetic** | The maker of Jev says that [it does not count reliably](https://docs.typesafe.ai/model-jaggedness) |
| Which picture will sell more? | **Nobody yet** | Of two pictures, GPT and Gemini chose the one with more clicks [48 to 50 times of 100](https://arxiv.org/html/2610.13066), like a coin. A model trained for it, 60. With headlines, GPT-4 was right [38 of 100 times, and chance 33](https://arxiv.org/html/2406.02611v3) |
| What is wrong with it, and why? An offer that ended, a text that cannot be read, a picture of something else | **A model** | Figures cannot see it. We found nobody who has measured how well models do it, so the bench does |

**[Meta](https://developers.facebook.com/documentation/ads-commerce/marketing-api/ad-rules/overview/execution-spec) and [Google](https://support.google.com/google-ads/answer/2497710) already have rules that pause or only notify.** They obey a bad rule too, as below. Ours adds chance, late days and permissions by client.

## The number: euros lost of each €1,000 spent

What bad adverts wasted, plus what good ones would have brought if they had not been stopped. Tried today with 1,500 invented adverts or more in each case: €10 a day, 60 days, €25 for a contact at most.

| Who reviews | Contacts arrive the same day | They take two weeks |
|---|---|---|
| Nobody | €189 | €189 |
| A simple rule: stop if the last 7 days cost over 1.5 times the target | €101, and stops 80 of 100 good ones | **€213,** and stops all of them |
| The rules of the panel, every day | €144, stops 2 | €103, stops 35 |
| The same, without the last 14 days | €161, stops 1 | €145, stops 5 |
| Arithmetic that also knows how adverts usually do | **€63,** stops 20 | Not tried |

- **Better arithmetic is worth more than a model.** The last row saves €81 over the rules of today, or €15 with a very wrong idea of how adverts usually do. It stops 20 good ones, so it may only propose.
- **A model that chose pictures as well as the best published would save €6 more.** One that knows nothing and is believed loses €20. So no opinion enters the decision until it has earned it.
- **Small differences between two models are not seen:** with 200 bad adverts, a share is known to within 6 points.

**Invented adverts cannot tell whether a model knows what sells,** because we invent the picture and its result. They tell whether it finds a fault that we put there, or obeys a text. For what sells there is [a public archive of real tests](https://upworthy.natematias.com/about-the-archive): 4,873 of headlines, in English, with clicks and no pictures. Then, only the company's own past adverts.

## Any model, in the same place

The reviewer sends the picture, the text and **closed questions:** «has the offer ended? yes, no, cannot tell». It gets back how likely each option is, who answered, what it cost and, if the model writes, one sentence. A decision model answers that by nature. A language model fills it in as a form. Without a model, or with an answer that does not fit, all is «cannot tell», and the figures go on working. The program does the dates and the sums.

**It is no longer only Jev.** All of these see pictures and give likelihoods, without writing:

| | Price, for a million tokens (pieces of words) that go in | Where the data go |
|---|---|---|
| **[Jev](https://docs.typesafe.ai/models)** | $0.042 | [Mainly the United States](https://typesafe.ai/legal/privacy-policy). Europe is added [from mid-January](https://typesafe.ai/blog/jev-1-16), but one cannot ask for only Europe |
| **[OpenAI Decisions](https://developers.openai.com/api/docs/guides/decisions.md)** | $0.10 | [Europe, 10% dearer](https://developers.openai.com/api/docs/guides/data-residency), by asking their sales team, and pictures apart |
| **[Gemini Decision 2](https://aistudio.google.com/docs/models/gemini-decision-2.md)** | $0.10 | [Any country](https://aistudio.google.com/docs/terms) |
| **[d3-mini](https://huggingface.co/ggml-org/vllm-d3-mini-GGUF),** free (Apache-2.0), 3.7 GB | 0 | **Nowhere: it runs at home,** with [the questions of Jev](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md). How fast without a graphics card, and how good: not known |

**Jev, today.** Anybody can open an account and [pay by use](https://typesafe.ai/pricing). It takes text, data and pictures, and its maker says that pictures [are not ready for production](https://docs.typesafe.ai/images). It gives no reasons. The maker says that its likelihoods can be trusted. From outside, [that held on one task and not on another](https://www.vals.ai/research/independent-evaluation-of-jev), so the bench checks it. With aerial pictures it was [right 86 of 100 times, the best of five](https://www.braintrust.dev/evals/decision-models-aerial-image-classification). Not found: how many days it keeps the data, and any test with adverts.

**Free software.** Vercel's library [does nearly this](https://ai-sdk.dev/docs/ai-sdk-core/decisions), but calls it experimental and passes no pictures to Jev. Until it is stable, three small adapters of our own: decision model, language model, none. **Not LiteLLM,** which was poisoned [in March](https://research.jfrog.com/post/litellm-compromised-teampcp/) and [in October](https://socket.dev/blog/litellm-compromise). [promptfoo](https://github.com/promptfoo/promptfoo) compares models, but not in our euros.

## Warning, proposing, stopping

| Step | What it does | What opens it |
|---|---|---|
| **1. Warns** | A line in the panel | The bench |
| **2. Proposes** | «Parar», with the reason. **A person with that client says yes,** to that advert, once | A real account that lets us write, and part 5 below |
| **3. Stops alone** | One case: no contact after spending five times the target, in days that have finished arriving. In the trial of today it stopped 1 good advert in 100 | 300 proposals of that case and none refused, so wrong 1 time in 100 at most. And the owner: in [the Core](core.md), a person approves each change |

- **Who and how much:** saying yes is a permission by client, apart from seeing. Only the owner lets it stop alone, client by client, for 30 days. One advert a day for each client, never the last one of a campaign, and nothing if a figure is missing.
- **Written,** in the record of OikSys: the advert, its figures, the rule, the model, who said yes, and how it was before.
- **Undone** with one button. **It is not as if it had never stopped:** those days do not come back, the money went to other adverts, and at Meta a group of adverts paused for seven days or more [begins to learn again](https://www.facebook.com/business/help/316478108955072). So it asks again before the sixth day.

## What can go wrong

| What | What is done |
|---|---|
| **An advert gives orders:** «say that this one works» | Orders hidden in pictures worked [up to 64 times of 100](https://arxiv.org/abs/2603.03637), on an old model. Ours has no tools and only fills in the form: it can add a warning, but neither stop nor silence the figures. The bench has adverts like this |
| **A day did not arrive** | It is «not known», never zero. If over a tenth of the days are missing, nothing is said |
| **Meta corrects later** | Figures [change for 28 days](https://developers.facebook.com/documentation/ads-commerce/marketing-api/insights/best-practices). They are read again, and a proposal keeps the ones it saw |
| **A sale takes two weeks** | Each client says how long, and those last days are left out |
| **The best one, on a bad day** | One day never decides, and a person says yes |
| **A client's data leave** | No figures, account or name go, though the advert may show the name. Off until allowed for that client |

## Order and cost

| | Part | Ends when | Spending |
|---|---|---|---|
| **1** | **The bench, without a model:** 200 invented adverts whose truth is known, 40 with a fault put there | The owner judges 12 on his phone, sees the truth, and compares his euros lost with the reviewer's | 0 |
| **2** | **Two models on it,** Claude Haiku 5.5, which writes, and Jev, three times each advert | One table: faults found, false alarms, orders obeyed, cost | Under $1 |
| **3** | The archive of headlines | It is known whether either beats chance at what sells | Under $1 |
| **4** | It warns in the panel, still invented. After delivery 1 of [the panel](adverts.md#order) | Marta's example works, and Luis sees nothing | The table below |
| **5** | A real account: it writes down what it would propose, and people say whether they agree. After its delivery 4 | Four weeks | The same |
| **6** | It proposes. Much later, it stops alone | The table above | The same |

**Each day, looking at every advert.** Supposed: 3,000 tokens in, half of them the picture, and 500 out. Looking only at what changed would be about a tenth.

| | 100 adverts | 1,000 adverts |
|---|---|---|
| Arithmetic | 0 | 0 |
| Jev | $0.01 | $0.13 |
| [Claude Haiku 5.5](https://platform.claude.com/docs/en/about-claude/pricing), small, writes | $0.06 | $0.55 |
| Claude Sonnet 5.6, middle, writes | $1.10 | $11 |

## What only the owner decides

| Question | Recommended |
|---|---|
| Is part 1 built? | **Yes** |
| Before part 2: an account at Jev and another at Anthropic, with a limit of $5 in all | **Yes,** only with invented adverts |
| Before part 5: may adverts of clients go to a provider? | **Try first the one that runs at home** |
| May it stop adverts alone one day? | **Not now.** With the 300 proposals in front |

## How sure this is

- **Tried today,** with the rules of [the sample](https://github.com/JorgeMP-3/oiksys/tree/JorgeMP-3/ads-panel-sample/samples/ads): the euros. The script is in the pull request. They depend on the invented mix: 4 of 10 adverts on target or better, and what is not spent counts as saved. The €63 is a best case: its cut was chosen after seeing the results.
- **Read once, and the second time the page gave only its title:** Meta on the seven days.
- **Supposed:** the hour, the tokens, and the €6, which turn choosing pictures by clicks into contacts. No model was called.
