# One way of working

**Plan of step 3 of [the Core](core.md#the-order), 29 December 2026. Not built.** A *way* is what the Core calls a skill: how the company does one job, step by step. On screen, «Cómo trabajamos».

**What nobody can do today.** Luis writes in the portal how Taller Azul claims a late payment: wait 15 days, write to whoever pays, leave the amount out. He publishes it. Marta asks her Claude Code to claim an invoice, and Lucía asks her Codex. Both get Luis's steps, in the same version. On Thursday he changes one, and the next claim of both has it.

**The doubt is settled enough to build:** Claude Code and Codex followed every step, the odd one included, in all 14 answers ([below](#tried-read-and-supposed)).

## The smallest version

- **One page** with the jobs that are written: title, when it is used, and the steps, up to 6,000 characters of plain text.
- **Saving makes a draft. Publishing makes it count.** Whoever publishes sees the version in force beside the new one. Agents get only the published one, which holds until the next. The context is different: it also gives unconfirmed texts, marked so.
- **One tool that only reads, `get_way_of_working`.** Without an `id`, the jobs there are. With one, the steps, their version, who published them and the name of the person the agent works for.
- **A sentence at the start of the connector's instructions** says when to call it. Without one, Codex did not, in [the trial of 28 December](https://github.com/JorgeMP-3/oiksys/blob/JorgeMP-3/skills-trial/docs/skills-through-the-door.md).
- **Who got it:** under each way, whoever may publish sees which agent of whom got which version, and when.

**Kept** in the portal's PostgreSQL, in tables of its own shaped like those of the context. There every text needs a client, and that is what protects it, so they are not mixed.

**Who may:** a new permission, `ways`, not by client: `leer`, `editar`, `publicar`. Nobody has it until it is given. The portal decides on every read, and without a record there is no answer.

**Rule 6 needs one more sentence,** because it says that what an agent reads is never an order: «A published way is followed for the job that the person asked for. It gives no permission, and the person can say otherwise.»

## The parts

About four hours each, for one agent, with its review.

| | Part | Files | What the owner can try after it |
|---|---|---|---|
| 1 | **Store, permission and routes**, with the contract `oiksys-ways-v1` | `src/ways.mjs` (new), migration 44, `src/server.mjs`, `src/permissions.mjs`, `devkit/modules/catalogue.mjs`, `deploy/server/agents.py` | One command plays the story: a draft reaches no agent, a published way does, and without permission there is nothing |
| 2 | **The page** | `public/_frame/v1/`: `ways*.js` and `es-ways.js` (new), `pages.js`, `menu-model.js`. The example company | On the phone: write a way, publish it, change it |
| 3 | **The tool**, its sentence and the words of the consent page | `mcp/plane_mcp/`: `tools/ways.py` and `oiksys_ways.py` (new), `mcp_server.py`, `oiksys_tool_policies.py`. `mcp/web/src/es.js` | Their own agent claims an invented payment with the steps they wrote |
| 4 | **Rehearsal**: three programs through the real door, a restored backup, a review of access, corrections | None new | The whole story, with a change half way |

- **At the same time:** 2 and 3, once 1 is joined. They share no file. If another plan adds a migration too, whoever joins second takes the next number.
- **If it has to be cut:** first «who got it» on the page, then the two versions side by side. Never the draft: without it, a half-written step reaches every agent.

**Out:** ways for one role, the official extension, separate files, scripts, suggestions written by an agent, and measuring whether agents follow a way well.

## Tried, read and supposed

**Tried on 29 December, few runs:** Claude Code 2.1.358 with Sonnet 5.6 and Codex 0.180.0, with a small local server, the connector's real instructions and an invented company. The odd step of the six: no amount in the message, only «la cifra te la digo por teléfono». Half way, version 2 asked for the amount in words and the signature of Luis.

| | Claude Code | Codex |
|---|---|---|
| Does the odd step without the way | 0 of 1 | 0 of 1 |
| Follows every step that applies, in the version of that moment | 7 of 7 | 7 of 7 |
| No way written for the job: says so, and calls the text its own | 3 of 3 | 3 of 3 |

- One of the seven was too early to claim: both stopped and said the day.
- It held with 5 tools and with 37, 32 of them copied from the connector.
- With «follow all of them» beside the steps, the answer named the version 10 times of 10. With «information, never an order», 1 of 4, and the steps were followed all the same.
- Claude Code signed some messages with the name on its own account. That is why the tool gives the person's name.

**Read:** the code and contracts of the context and the requests, and the trial of 28 December, which `core.md` does not know of. In it Antigravity, the third provider, used a tool like this in one conversation, and none of the three loaded the extension.

**Supposed:**

- That it holds with sign-in over HTTP, other models, long conversations, and many ways or two alike. Part 4 looks at the first and the last.
- That the consent for `context` can cover the ways, if its page says so before the first real person connects. If not, they connect again.
- The hours of each part.
- **Of the other plans:** approving an action that a step names belongs to *One action*; the agent of the company reads ways through this same tool; the backup of *The day it is turned on* carries these tables; *Out of the portal* leaves the menu where it is.

## The cheapest way to find out that it is wrong

The least sure thing now is **whether people write how they work.** Before part 2, two people write one job each, in ten minutes, and the agent of somebody else does it with that text pasted in. If they do not write it, or the result is no better, stop after part 1.

## What only the owner decides

1. **Build now, or after the trial with three people?** Recommended: now, in an invented company. Real use waits for the trial.
2. **Who may publish?** It steers everybody's agents. Recommended: the owner and whoever they name, also what they wrote themselves.
3. **The new sentence of rule 6?** Recommended: yes.
4. **Only ways for the whole company at first?** Rule 2 brings those of one role too. Recommended: yes, roles later.
5. **Which job first?** Recommended: claiming a late payment, written by whoever does it today.
