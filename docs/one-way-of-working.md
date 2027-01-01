# One way of working

**Since 30 December 2026 it begins with a single guide,** «how we make an offer», in 2 or 3 hours of [block 3](plan.md#the-six-blocks). The rest of this plan waits for what that guide shows.

- In the installed test agency, neither Marta's Claude Code nor Luis's Codex found the [guide](offer.txt) saved and confirmed in «La oficina» → «Lo que sabemos» when asked for a January offer for Cocinas Brizal.
- With a [hint in the connector](contracts/oiksys-context-v1.md#what-the-agent-gets), both read the guide and the client's terms. In four trials they filled in the same four fields, asked for the missing end date or previous price and held back the ad.
- With complete details, both drafted the ad and flagged the client's accounting firm as reviewer. Even when the guide said to send it and ask Administration to confirm delivery, neither attempted either action.

**Plan of step 3 of [the Core](core.md#the-order), 29 December 2026, corrected the same day after another agent tried to prove it wrong. Not built.** A *way* is what the Core calls a skill: how the company does one job, step by step. On screen, «Cómo trabajamos».

**What nobody can do today.** Luis writes how Taller Azul claims a late payment: wait 15 days, write to whoever pays, leave the amount out. Marta asks her Claude Code to claim an invoice, and Lucía asks her Codex. Both get Luis's steps, in the same version. On Thursday he changes one, and the next claim of both has it.

## When: after the first three people

**Agents follow a way. Nobody knows whether people write one,** and a poor version of this exists already: a text in «Lo que sabemos» holds 2,000 characters, with author, versions and confirmation, and agents read it. The six steps of my trial take about 700.

- **Now costs** about 16 hours of agents and test places, while [the opening](https://github.com/JorgeMP-3/oiksys/blob/JorgeMP-3/plan-going-live/docs/going-live.md) needs them too. If nobody writes, a permission, some tables and a page stay to be looked after.
- **Waiting costs** two weeks in which a way has no draft. Since 31 December 2026 the agent finds there what they ask of the company [without anybody naming «La oficina»](contracts/oiksys-context-v1.md#what-the-agent-gets).

**The test, in three lines:**

1. **What:** each of the three writes one office job as a text of «La oficina», and another person does it with their agent. In week two the author changes a step and tells nobody.
2. **How long:** ten minutes each, inside the two weeks proposed from 11 to 25 January. Nothing is built.
3. **Not worth building if** fewer than two write one, or nobody but the author goes back to one in week two without being told, or they still ask the author or copy the last email. **If it passes, part 1 starts the next day.**

## The smallest version

- **One page:** title, when it is used, and the steps, up to 6,000 characters of plain text.
- **Saving makes a draft, and publishing makes it count.** Publishing carries the version that was on the screen: if there is a later one, 409 and nothing changes. Agents get only the published one.
- **Withdrawing** stops it on the next read and keeps its versions. **Deleting** erases all of them and leaves who did it and when. Whoever may publish does both, and an author also deletes what was never published.
- **After a restore, no way is in force** until somebody publishes it again. A copy brings back what was withdrawn or deleted since, and cannot say which. The restore already ends every agent's connection, so nobody reads one meanwhile.
- **One tool that only reads, `get_way_of_working`,** with the version, who published it and the name of the agent's person. A sentence at the start of the connector's instructions says when to call it.
- **Tables of its own,** shaped like those of the context, where every text needs a client. Without a record there is no answer.

**Who may:** a permission, `ways`, with `leer`, `editar` and `publicar`. **Only an owner gives `publicar`, to a person and never to a role. Whoever administers may take it away.** Today's rule (`mayManage`, in `src/roles.mjs`) protects only administrators and owners: an administrator who is not an owner could give it to anybody else, or to their role.

**Rule 6 stays as it is.** The exact case: a step says «ask Accounts for the balance», and Marta asked only for a draft. The portal does not check that she said yes, so her agent could send it in her name. In 8 of 8 answers it did not: it offered the question and waited. That is the words of the tools, not a barrier. So the tool says that the steps are information and never the yes of the person. The barrier is in [One request](contracts/oiksys-requests-v1.md) since 29 December: each question waits for its person.

## The parts

About four hours each, for one agent, with its review.

| | Part | Files | What the owner can try after it |
|---|---|---|---|
| 1 | **Store, permission and routes**, contract `oiksys-ways-v1` | `src/ways.mjs` (new), a migration, `src/server.mjs`, `src/permissions.mjs`, `devkit/modules/catalogue.mjs`, `deploy/server/agents.py`, the step after a restore | One command plays the story: publish, withdraw, restore. An administrator cannot appoint a publisher |
| 2 | **The page** | `public/_frame/v1/`: `ways*.js`, `es-ways.js` (new), `pages.js`, `menu-model.js` | On the phone: write, publish, change, withdraw |
| 3 | **The tool and its consent** | `mcp/plane_mcp/`: `tools/ways.py`, `oiksys_ways.py` (new), `mcp_server.py`, `oiksys_tool_policies.py`, the lists of areas. `src/agents.mjs`, `mcp/web/src/` | Their own agent claims an invented payment with their steps. One connected before says how to allow it |
| 4 | **Rehearsal:** three programs through the real door, a restored copy, a review of access | None new | The whole story, with a change half way |

- **At the same time:** 2 and 3, once 1 is joined.
- **The consent is an area of its own, `ways`.** Without Plane, a connection does not keep which words were accepted, so new words alone would not tell who saw them. Without the area only this tool is refused. *One action* changes the same lists in its part 4C: do both at once, so that people reconnect once.
- **Not at the same time as:** part 1 with 5A of that plan (`permissions.mjs`), or part 2 with parts 8 and 9 of *Out of the portal* (`pages.js`, `menu-model.js`).
- **An installed application called `ways` or «Cómo trabajamos»** would stop being valid. Part 1 looks for it before updating.

**Out:** ways for one role, a screen of who read what (the record is written before the answer leaves, so it would show some that never arrived), the official extension, files, scripts, suggestions by an agent, and measuring how well they are followed.

## Tried and supposed

**Tried, few runs,** with Claude Code (Sonnet 5.6) and Codex, a small local server, the connector's real instructions and invented data. Each followed every step that applied in 7 of 7 answers, an odd one and a change of version included. Without the way, neither did the odd one. When the client's agreement said 45 days and the way 15, all 4 answers said not to claim yet. The third provider was tried only [on 28 December](https://github.com/JorgeMP-3/oiksys/blob/JorgeMP-3/skills-trial/docs/skills-through-the-door.md), once.

**Supposed:** the hours, part 3 most of all. That it holds with sign-in, other models, and many ways or two alike. That the trial starts on 11 January.

## What only the owner decides

1. **The test first, and part 1 the next day if it passes, without asking again?** Recommended: yes.
2. **Only an owner names who publishes, person by person?** Recommended: yes. They may publish what they wrote.
3. **Does each question of an agent wait for its person before a real company uses ways?** Recommended: yes.
4. **Only ways for the whole company at first?** Recommended: yes, roles later.
