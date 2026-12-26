# A person and their own agent, from the page · example only · v1

What a person writes on the page of Peticiones reaches **their own agent**: a real Claude or a real Codex, with the five actions of [`oiksys-requests-demo-v1`](oiksys-requests-demo-v1.md) and no other tool. This contract is what the page reads and writes. How the programs reach the server is in [`oiksys-requests-door-v1`](oiksys-requests-door-v1.md).

One route of the portal, `/api/requests/v1/my-agent`, with the rules of the routes for people: the session cookie, never `Authorization`, and in `POST` also `Content-Type: application/json`, the same origin and `X-CSRF-Token`. The server decides who the person is on every call. Neither call names an agent or an area.

**Everything the agent writes is plain text that others may have influenced.** Show it as text, with its line breaks: no HTML, no Markdown, no links to follow.

## GET: what there is to show

Reading spends nothing. Ask every 2 seconds while a turn is `waiting` or `working`, or an agent the page shows is `busy`. Otherwise, on focus, after writing and every 15 seconds.

```json
{
  "agent": { "id": "ag_vvvvvvvvvvvvvvvvvvvv", "area": "video", "name": "Agente de Lucía", "program": "Claude", "model": "claude-opus-5-6", "state": "ready", "request_id": null, "back_at": null },
  "accepts": true,
  "code": null,
  "quota": { "day": "2026-12-25", "errands": { "limit": 10, "remaining": 9 }, "starts": { "limit": 20, "remaining": 18 }, "writes": { "limit": 20, "remaining": 19 } },
  "example": "Hoy se publican las piezas de… Dime qué cuota mensual tienen que llevar.",
  "turns": [],
  "agents": []
}
```

| Field | What it is |
|---|---|
| `agent` | The agent of whoever is signed in. `null` for a person without one: only the person responsible for an area has it |
| `accepts`, `code` | Whether something can be written now and, if not, the code the `POST` would answer |
| `quota` | What is left today in Madrid. `null` while the agent is off: nobody knows it then, and unknown is not zero |
| `example` | An errand that starts the case of this company, from its file. To offer, not to send alone. `null` for whoever does not start the case, or may not ask about its client now, and for everybody once the case has begun |
| `turns` | What this person's agent has done, newest first, 20 at most |
| `agents` | One for each area, with the same fields as `agent`, for the page of a request: what the agent that has been asked is doing |

### What an agent is doing

| `state` | What it means | What the page can say |
|---|---|---|
| `off` | No program answers for it. Requests wait, and its person can answer by hand | It is off |
| `ready` | It is attentive. A request that arrives starts it within some seconds | It is available |
| `busy` | A turn is under way. With `request_id`, on that request | It is working on this |
| `spent` | It has used up its day, in starts or in writes. Tomorrow it goes on by itself | It has reached today's limit |
| `account_limit` | The account of its program has no room left. Its day has, and `accepts` can be `true`: trying costs nothing | Its account has no room until `back_at` |

The examples that come with the page start nobody until a person or an agent does something in them. One value at a time, in this order: `off`, `busy`, `spent`, `account_limit`, `ready`. `request_id` comes only if whoever looks may read that request. `program` is `null` until one is connected for that area, and stays filled while it is off. `model` is `null` until its first turn ends. An agent is `off` 15 seconds after it stops answering.

`back_at` is when the account has room again, as its program says it. Only with `account_limit`, and `null` if the program does not say it: Codex gives it only as text. Requests wait until then, or a quarter of an hour if it is not known, and are tried again by themselves. A turn that ends well makes the agent `ready` before that.

### A turn

A **turn** is one start of the program, from beginning to end.

```json
{
  "id": "t_9f2c…", "kind": "errand", "text": "Hoy se publican las piezas de…", "request_id": null, "errand_id": null,
  "state": "done", "code": null,
  "created_at": "2026-12-25T21:00:00.000Z", "started_at": "2026-12-25T21:00:01.100Z", "ended_at": "2026-12-25T21:00:12.400Z",
  "steps": [
    { "at": "…", "action": "search", "ok": true, "code": null, "q": "Brisa Line", "count": 1, "request_id": null, "returned": false },
    { "at": "…", "action": "ask", "ok": true, "code": null, "q": null, "count": null, "request_id": "5f0c…", "returned": false }
  ],
  "answer": "La respuesta guardada dice 239 €, pero nadie ha confirmado que hoy siga valiendo. Se lo he preguntado a Paid media.",
  "usage": { "seconds": 11, "read": 12800, "written": 420 }
}
```

| Field | What it is |
|---|---|
| `kind` | `errand`, what the person wrote, in `text`. `open`, a request that waits for the area. `answered`, an answer to something this agent asked |
| `request_id` | The request that started it, in `open` and `answered`. What an errand asks for is in its `ask` steps |
| `errand_id` | In `answered`, the errand that request came from, to show the two together. `null` if it is not known |
| `state` | `waiting`, `working`, `done` or `failed` |
| `steps` | Each action as it ends, in order. `search` and `pending` say how many they found in `count`: a `search` for one request by its id says 1. In the others it is `null`. `request_id` is the one that the action was about, also the saved answer that a `search` by its id opened: when an errand ends without asking anybody, the page puts those in front of the person, to open them. `returned` marks an `answer` that gives an answer back instead of preparing one. `ok: false` carries the server's `code`. The words are the page's |
| `answer` | The last thing the agent says to its person. `null` until it ends |
| `code` | Why it failed: `daily_limit`, nothing was left when its turn came; `timeout`, four minutes; `stopped`, the agent was closed halfway; `account_limit`, the account of the program had no room; `failed`, the program broke |
| `usage` | Tokens, and seconds of work. `null` when the program did not get to say it, which is not zero |

**One errand usually makes two turns.** In the first the agent asks another area and ends. When a person of that area approves the answer, a second turn starts by itself, `answered`, with the same `errand_id`: that one brings the figure. It can be minutes or hours later.

A turn is shown only while the person may read every client it read about. If they lose that access, it disappears from the list.

**What each kind can reach.** An `errand` can use every client that its area may read now, because nobody has chosen one: what a person writes decides what the agent looks at. An `open` or `answered` turn is tied to its request: it reads only that client, and answers, gives back or closes only that request.

## POST: writing to one's own agent

```json
{ "text": "¿Qué cuota lleva hoy la oferta?" }
```

`text`, up to 2000 characters, is the only field. The answer is 200 with `{"turn": {…}}`, in `waiting`, and the turn then appears in the `GET`. **It starts a real model and spends the allowance of an account**, so it is sent once, when the person presses, and never repeated by itself.

| Status | `error.code` | When |
|---|---|---|
| 400 | `invalid_request` | Empty, too long, or another field |
| 401 | `unauthorized` | No session. Also after the server is started again: the person comes in again and nothing else changes |
| 403 | `forbidden` | This person has no agent, or the origin or the CSRF token is not right |
| 409 | `agent_off` | Its program is not running. Nothing is kept: the page leaves the text where it was |
| 409 | `busy` | An errand of this person is still `waiting` or `working`. One at a time |
| 429 | `daily_limit` | No errands, starts or writes left today. Comes with `quota` |
| 503 | `unavailable` | The server cannot answer now, or the requests were starting again. Nothing is kept |

An errand sent while the agent answers another request is accepted and waits for it.

## The limits of the day

Three, for each area and Madrid day. Starts and writes need room before any model starts. Errands, only before one that a person asks for here: ten errands leave ten starts for what arrives.

- **Starts**, 20: every turn, of any kind, also the one that breaks. Only one that did nothing because its account had no room gives back its start, and its errand. If it ran out halfway, it counts.
- **Writes**, 20: what the agent asks, answers and closes. A turn that starts has one kept for it, and the server gives it to nobody else, because nobody can play an agent while the real ones are connected.
- **Errands**, 10: what a person writes here. They are also starts. The page has no password, and this way whoever writes cannot use up what the area needs to answer.

## What the guide of the demonstration can do

Two methods of the desk, for a page that lets somebody see each state. They only take away: they do not connect a program that nobody started, and do not give back what the day has spent.

- **`await desk.set(area, mode)`.** Another area or mode rejects with `invalid_request`.
  - `off`: no program starts for that area and its agent is `off`. What was under way ends as `stopped`: it writes nothing more, and its program is closed within some seconds.
  - `spent`: no program starts, its agent is `spent` and `quota` shows no starts and no errands. An errand that was waiting ends as `daily_limit`. A turn under way ends as usual.
  - `on`: as before, and it takes up the requests that wait. An errand that ended is not repeated: its person writes it again.
- **`await desk.restart()`**, when the requests start again. It forgets the turns, puts every agent `on` and ends what was under way. When it ends, no turn of before can write. So wait for it and start the requests right after, with nothing asynchronous in between: `await desk.restart(); begin();`. What the day has spent stays spent, and the page says so.

## What is lost, and what comes back by itself

Turns live in the memory of the server. When it is restarted the list comes back empty, with the requests as in their first day, and an errand that was under way is gone: the page finds that its `id` is no longer there and says so. The agents come back by themselves within some seconds, and until then they are `off`. The count of the day is kept by the command that starts the programs, so restarting the server does not give the day back.

## What is real

Every turn here is a real program with a real model. `POST /api/requests/v1/simulate`, which plays an agent without one, answers `403 forbidden` while these are connected. Whoever writes is told that all of it is invented and to keep it so, because the text reaches the company of the model.

## Where it is plugged in

Two commands of [`deploy/example/requests-agents/`](../../deploy/example/requests-agents/README.md#with-the-page): `serve.mjs` opens the portal with this route, and `live.mjs` connects the two programs from where their accounts are. Under them, `startRequests({ desk })` of [`deploy/example/requests/start.mjs`](../../deploy/example/requests/start.mjs) decides who the person is and the desk answers. Without a desk the route answers 404 and the page hides this part. Tests: `tests/requests-my-agent.test.mjs`.

The errand to offer and the other texts of the case are in the file of the company, under `agents`, next to the `change` they are about. So the workshop has its own. Whoever changes the case changes both.
