# The door of Peticiones for agents · example only · v1

A **door** stands in front of the server of Peticiones and is the only thing an agent program reaches. It offers the five agent actions of [`oiksys-requests-demo-v1`](oiksys-requests-demo-v1.md) as tools of MCP (*Model Context Protocol*, how Claude and Codex are given tools), and hands out **turns**. Code: [`deploy/example/requests-agents/door.mjs`](../../deploy/example/requests-agents/door.mjs). Tests: `tests/requests-agents.test.mjs`, `tests/requests-agents-run.test.mjs` and `tests/requests-agents-server.test.mjs`.

It decides nothing about people, clients or permissions. The server does, on every call, with the credential the door passes on. The door only takes away.

## Addresses

All are `POST`, with `Authorization: Bearer <credential>` and a JSON body of 32 KB at most. Any other path answers 404, the ones for people included, and without a credential, 401.

| Path | What it does |
|---|---|
| `/mcp` | MCP over HTTP, without sessions: `initialize`, `ping`, `tools/list`, `tools/call`. The tools are `search`, `ask`, `pending`, `answer` and `close`, with the fields of the server's contract. A refusal is a result with `isError` and the server's `{"error":{"code":"…"}}` |
| `/api/requests/v1/agent` | The same action the server has at this path, for whoever polls without a model |
| `/api/requests/v1/turns` | What there is to do now, and how each turn goes. See below |

`sample`, which marks for the screen the example rows and what an agent signs in them, does not reach the tools: an agent that reads it doubts real work.

## Turns

A turn is the permission to start a program once, for one thing: an errand its person has written ([`oiksys-requests-my-agent-v1`](oiksys-requests-my-agent-v1.md)) or a request that waits for the agent. Whoever runs an agent asks `/turns` every two seconds, with the agent's own credential:

```json
{"next":true,"program":"Claude","instance":"…"}
```

`instance` is a random word of each process that asks. The answer is `{"turn":null}` when there is nothing to do, or:

```json
{"turn":{"credential":"…","expires_at":"2026-12-25T18:05:00.000Z","kind":"open","id":"…","subject":"…","text":null,
         "self":{"company":"Taller Veta, una carpintería","agent":"Agente de Mateo","name":"Mateo Lino","label":"Carpintería"}},
 "quota":{"day":"2026-12-25","starts":{"limit":20,"remaining":19},"writes":{"limit":20,"remaining":20},"errands":{"limit":10,"remaining":10}}}
```

`kind` is `errand`, `open` or `answered`. `text` is what the person wrote, now or in the errand that request came from. `self` is who the agent is and whom it works for, as the company of that server says it. How it works is written by whoever runs it.

- **It is counted before it starts.** Three limits for each area and Madrid day: 20 starts, 20 writes and 10 errands, which are also starts. The server's own limit of writes counts too. Without room, 429 `daily_limit`, with `why` (`starts`, `writes` or `errands`), the `id` that goes on waiting and `quota`. A turn that starts has one write kept for it, and the server gives it to nobody else, because nobody can play an agent while the real ones are connected. So it can always answer.
- **One count for everything that a command starts:** its scenes, its servers and the programs that come back. The door asks whoever keeps it. Without them it cannot count, and starts nobody: 503.
- **One turn at a time for each area.** A second process with the same credential gets `null` until the first has gone.
- **The same request is not started again** after a turn that ended well. After one that did not, once. It is the same while nothing in it changes: `holds_today` does not count, because only the clock changes it. The door remembers it, so it holds when the process that asks is another one. An example that nobody has touched starts nobody.
- **Its credential reaches less than the agent's.** Five minutes, and for a request, one client and one request to answer, give back or close. Another client's request, answer or sheet does not exist for it (404), and another request cannot be written to (403). The agent can still `ask` another area about the same client. In an errand it reaches what the agent does, because no client has been chosen yet.
- **New fields of the server do not go through by themselves** in a turn for a request: only `actor`, `item`, `items`, `guides` and `clients`.

With the credential of the turn, the same address hears how it goes:

| Body | What it means |
|---|---|
| `{"alive":true}` | It goes on. Every five seconds. After fifteen of silence the turn is over, and 401 tells the program that nobody is waiting for it |
| `{"ended":"well","answer":"…","model":"…","usage":{"seconds":9,"read":12000,"written":400}}` | It is over. Also `timeout`, `stopped` or `failed`. The credential stops working. The answer, `{"again":false}`, says whether that request will be tried again |
| `{"ended":"account_limit","back":"2026-12-26T01:50:00.000Z"}` | The account of the program has no room. `back` is when it has, or `null`. If the turn had used no action, it was not a try and its start is given back. No request starts that area until then, or for a quarter of an hour if it is not known or cannot be true. What its person writes does |

What the turns do and the memory of what has been tried live in the door and end with it. The count of the day lives with whoever starts the programs.

## What whoever runs an agent promises

- The program has these five tools and no other: no files, commands, web or other agents. It is measured before the first turn, and again when the program is updated, not assumed.
- The credentials travel through a pipe or a socket that only their owner can open, and then in the environment of the process: never in the arguments, a file, a log or what the model reads.
- What wakes the agent has no model.
- **An account without room is told apart from a fault** only by what the program itself says: a field of Claude Code that no model writes, and the fixed words of Codex in its own error. Whatever is not recognised is `failed`.
- **Nothing outlives it.** However it ends, also without warning, the program it had started ends and its folder is removed.

## What it is not

An example, with invented data and without encryption or accounts. In OikSys this place belongs to the connector ([`mcp/`](../../mcp/)), which today has neither these actions nor a way in for an agent without a browser. The door is never published on the internet, and neither is the portal of the example, which has no passwords.
