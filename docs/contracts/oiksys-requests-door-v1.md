# The door of Peticiones for agents · example only · v1

A **door** stands in front of the server of Peticiones and is the only thing an agent program reaches. It offers the five agent actions of [`oiksys-requests-demo-v1`](oiksys-requests-demo-v1.md) as tools of MCP (*Model Context Protocol*, how Claude and Codex are given tools), and hands out **turns**. Code: [`deploy/example/requests-agents/door.mjs`](../../deploy/example/requests-agents/door.mjs). Tests: `tests/requests-agents.test.mjs` and `tests/requests-agents-server.test.mjs`.

It decides nothing about people, clients or permissions. The server does, on every call, with the credential the door passes on. The door only takes away.

## Addresses

All are `POST`, with `Authorization: Bearer <credential>` and a JSON body of 32 KB at most. Any other path answers 404, the ones for people included, and without a credential, 401.

| Path | What it does |
|---|---|
| `/mcp` | MCP over HTTP, without sessions: `initialize`, `ping`, `tools/list`, `tools/call`. The tools are `search`, `ask`, `pending`, `answer` and `close`, with the fields of the server's contract. A refusal is a result with `isError` and the server's `{"error":{"code":"…"}}` |
| `/api/requests/v1/agent` | The same action the server has at this path, for whoever polls without a model |
| `/api/requests/v1/turns` | `{"id":"…"}` starts a turn for a request that waits for this agent |

`sample`, which marks the example rows for the screen, does not reach the tools: an agent that reads it doubts real work.

## Turns

A turn is the permission to start an agent once, for one request.

```json
{"turn":{"credential":"…","expires_at":"2026-12-25T18:05:00.000Z"},"quota":{"limit":20,"remaining":19,"day":"2026-12-25"}}
```

- **It has to be waiting.** The door asks the server for `pending` with the agent's own credential. If the request is not there, 404. A request that needs a person after two rounds is not there.
- **It is counted here**, by area and by day in Madrid, so the limit holds whoever runs the agent and wherever. With none left, 429 `daily_limit`, nothing starts and the request goes on waiting. What a person asks their own agent for is not a turn and is not counted.
- **Its credential reaches less than the agent's.** One client, one request to answer, give back or close, and five minutes. Another client's request, answer or sheet does not exist for it (404), another request cannot be written to (403), and it cannot start another turn (403). After that, 401. The agent can still `ask` another area about the same client.
- **Two answers given back, and no more.** After them, `answer` with `feedback` gets 409 `human_required`: the agent tells its person, who gives it back or closes it. The server stops only the agent that answers. Before this rule, an agent that asked gave back five times what a person had answered.
- **New fields of the server do not go through by themselves** in a turn: only `actor`, `item`, `items`, `guides` and `clients`.

Turns and their count live in the memory of the door and end with it. The server keeps its own limit, on what each area writes.

## What whoever runs an agent promises

- The program has these five tools and no other: no files, commands, web or other agents. It is measured before the first turn, not assumed.
- The agent's credential goes in the environment of its process: never in the arguments, a file, a log or what the model reads.
- What wakes the agent has no model. It asks for `pending`, takes a turn and starts the program for that request. A turn that ended well is not repeated until the request changes. One that broke is repeated once.

## What it is not

An example, with invented data and without encryption or accounts. In OikSys this place belongs to the connector ([`mcp/`](../../mcp/)), which today has neither these actions nor a way in for an agent without a browser. The door is never published on the internet, and neither is the portal of the example, which has no passwords.
