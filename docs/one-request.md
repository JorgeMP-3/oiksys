# One request: from the demonstration to the real piece

**Plan of step 2 of [the Core](core.md#the-order), 28 December 2026. Not built.** It starts when the owner has tried the door and step 1, «One answer», has its store.

Lucía's agent asks another area something nobody has written about a client. Marta's agent drafts the answer, Marta approves it on her phone, and whoever asks next finds it. Hugo, without that client, sees nothing.

**The main decision:** a request is only the way to a new piece of context, without answers or permissions of its own.

## What is used of the demonstration

The latest code is `JorgeMP-3/requests-screen` at `0be66551`; the branch of pull request 46 stops earlier. Lines are of that commit, in `deploy/example/`.

| Piece | What to do | Why |
|---|---|---|
| Rules of `requests/board.mjs`: approval tied to the draft that was seen (321), hidden equals missing (178-180), two rounds (80-83, 285-293), three choices when approving (221-256) | **Copy the rules, write the file again** | Several reviews corrected them. The file keeps everything in memory (119, 153-161) |
| `tests/requests-demo.test.mjs`, the invented companies, the words of the tools (`requests-agents/door.mjs` 23-35) | **Reuse** | Each fault found has its case, and the words were tried with Claude and Codex |
| Screen, `requests/public/view.js` and `forms.js` | **Adapt** | `integration` still has the frame they use, except two helpers of `work-controls.js`, `because` and `reach`. The guide and the simulated agents go |
| Who is who, `requests/server.mjs` 20-43 and 76 | **Write again** | People and areas come from a file, and agents get a new credential at each start |
| Copies of answers, and notices (`board.mjs` 118-143) | **Leave out** | The context has versions. A copy once showed an old price as valid today ([second review](https://github.com/JorgeMP-3/oiksys/pull/46)) |
| Turns, budget and starting programs, `requests-agents/` | **Leave out** | Each person runs their own agent. Look at it again for step 5 |

## The smallest version

**In the portal,** two tables and one contract, `oiksys-requests-v1.md`:

- `requests`: client, area, who asked and with which connection, question, entry of context it is about (if any), draft and its `draft_id`, what was missing at each return, state (`waiting`, `drafted`, `answered`, `withdrawn`), and the entry and version that answered it.
- `request_log`: who, with which agent, what and when. It only grows and has no text. A draft is deleted when it is approved or the request is withdrawn.
- **An area is a role** of the installation, and **the permissions are those of the context** on that client: `read` to ask, `edit` to draft, `confirm` to approve. Nobody approves their own question. An area is offered only if somebody else in it can confirm.
- One page, «Peticiones», where one can also ask and answer by hand. What waits appears in «Te toca» of Inicio, as one more source of `public/_frame/v1/home-reads.js`.

**In the connector,** four tools: `ask_area`, `my_requests` (titles, or one request by its id), `draft_answer` and `return_answer`. **None approves.** The portal decides on every call, because the connector may remember permissions for 15 seconds (`oiksys_permissions.py`, `MAX_AGE`).

**Out:** assignments and problems, dates, attachments, notices by email or phone, handing a request over, questions about no client, agents of the company, and starting anybody's agent.

## How it works

**An agent that is off.** The request waits in the portal. Marta sees it in «Te toca» and can answer by hand. When her agent next uses OikSys, `whoami` and the context tool tell it how many requests wait. If nobody is left who can confirm, Lucía reads that nobody can answer.

**Any provider.** It is enough to enter through the door and use MCP tools.

**When they do not agree.** Marta can correct the draft before approving. Lucía or her agent can return an approved answer, saying what is missing, and the request goes back to `waiting`. After two returns both agents get `human_required`, and Lucía's cannot open another one to that area about that client meanwhile. The two people finish it in the portal. What is confirmed stands until somebody who may confirm changes it.

**It shows no more than before.**

- The question: whoever asked, and those of the area who can edit or confirm. The draft: the person whose agent wrote it, and those who can confirm.
- The approved answer: whoever can read the context of that client.
- It is checked on each read, so taking the client away hides all of it. To everybody else, a hidden request looks like one that does not exist.
- **What rules cannot stop is a draft that carries something of another client.** So the page of approval shows the exact text, its source, the client and how many people will read it.

**It gives no orders.** A request is text with an author: it starts no tool and gives no permission. OikSys **cannot** control what else Marta's program may do on her computer. So requests are not pushed to an agent, are read one at a time, and nothing reaches others without the yes of a person.

**Limit:** 20 writes a day for the agents of each person. The demonstration counts by area, and one agent uses up its colleagues' share. Repeating an open question returns the one that exists.

## How the answer ends in the context

Approving is **one transaction**. It checks the permission again, and that the draft and the entry shown are still the current ones, or answers 409. Then it writes and confirms the entry with the function step 1 uses, with author, source, who approved and the request. The request keeps only the entry and its version.

If something is already written about that client, Marta sees it and chooses: **it is still right**, **replace it** or **it is another matter**. The second of two people who asked the same usually gets «it is still right».

**Step 1 has to leave ready:**

1. That function, usable inside a transaction, and the three permissions by client.
2. The area `context` in the consent, with `none`, `read` and `write` from the first day. If not, everybody connects again.
3. An answer to agents that says whether it was confirmed today. With only its date, Claude asked in 0 of 8 tries. With that field and two more, in 8 of 8.

## Parts

Each is one assignment of about four hours, review included. **Five, and it stops at six.**

| | Part | What can be tried after it |
|---|---|---|
| 1 | Tables, contract, rules and routes | One command plays the story. Hugo gets nothing |
| 2 | The page and «Te toca» | By hand, in two windows and on a phone: Lucía asks, Marta approves, the context has it |
| 3 | The four tools | The same, with two agents connected through the door |
| 4 | Returns, limits, and what ends: agent cut off, client taken away, backup restored | Each one, half way through a request |
| 5 | Rehearsal with agents of two providers, review of access, corrections | The whole story, by the owner |

If something has to go: first asking by hand, then returns by agents.

## Seen and supposed

- **Read in the code:** the lines above. The consent accepts five fixed areas, repeated in `connect.py`, `consent_outbox.py` and `agent_connections.py` of `agents-door`. `requests-screen` is 261 commits behind `integration`.
- **Run,** only `board.mjs` with invented data: an agent with two clients receives the requests of both at once; a draft with the price of another client is accepted; whoever asked does not see it; hidden and unknown give the same `not_found`; after 20 writes of one agent, its colleague's gets `daily_limit`.
- **Read in reports, not repeated:** the reviews, and the tries with Claude and Codex (`requests-agents/README.md`).
- **Supposed:** that step 1 is built as the Core says, since its plan was not written yet; the five assignments; that people open Inicio often enough without notices; that a third provider behaves like those two.

## What only the owner decides

1. **Who approves.** Proposed: anybody of the area who may confirm for that client. The other way, one named person for each area, stops when they are away.
2. **Only questions at first.** The demonstration also has assignments and problems. Proposed: wait until questions are used, because an assignment is the closest thing to an order.
