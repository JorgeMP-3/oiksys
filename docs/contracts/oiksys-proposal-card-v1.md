# My agent's proposal card (`oiksys.proposal-card.v1`)

In Mi perfil, a person can unfold a change that **their own agent** proposed. This read is separate from
[the record](oiksys-agent-reads-v1.md). Neither record returns the words, including when an administrator can see the same change.
It does not retrieve the contents of anything that an agent read.

## GET /api/bff/v1/proposal-card

A team member's portal session only. The session determines the person, including the current link for a Plane sign-in.
No guest, probe, agent, service, or administrative override. Both forms return `Cache-Control: private, no-store`.
The [OpenAPI operation](../../openapi/bff.v1.json) is `agent.proposalCard`.

- With no query, `{ schema_version, available: [uuid, …] }` gives only identifiers of the person's proposals that can open now.
  Mi perfil matches these to its change rows. There is no client, person or agent selector.
- With `?id=<uuid>`, `{ schema_version, id, operation, subject, decision, parts }` gives one whole card.
  `decision` is `yes`, `no` or `unanswered` from the last answer still in effect. An undone yes or a new question clears the answer.
  A date of completion by itself is not a yes. A discarded proposal already has no words and cannot be opened.
- For mail the part has `to`, the contact's `name` if addressed through a client, `text` and `result`, with the subject on the card. A message has `message` instead of `to`,
  with `place`, `where`, `account` and the optional `from` and `adds`. These are the words after any corrections to which the person agreed.
- A client part has the current client (`id`, `name`), its `text`, `without` and ordered `items`. Each item has the retained `title`,
  names (`who`), `labels`, `due`, optional `notes` and its own `result` in the same position, even when another item came out differently.
  A result is `done`, `differs`, `none`, `unknown`, or null while still pending. Parts keep their original order.
- There is no editable draft, previous wording, private delivery data, seal, decision stamp or way to act on a card.

Both forms check the same conditions afresh in a database snapshot. Every client must still be active and readable in the directory and
the application with the same project, including a source of a copy. A letter addressed through a client contact requires that client too.
A proposal still awaiting an answer must pass the same checks as in Inicio. Losing one client closes the **whole** card.
Unknown, inaccessible, expired, erased and somebody else's identifiers all give the same 404. Bad or repeated parameters give 400.
Authentication is required (401), guests and probes are forbidden (403) and other methods are not supported (405).

## Lifetime

Only the existing [proposal](oiksys-proposals-v1.md) supplies these words. No new storage or extension of its lifetime.
The day for a waiting proposal and the week after completion also apply before the next cleanup runs.
Discard, acknowledging a result and erasure on mailbox disconnection leave no card. A notice replacing an erased message
is not the proposal. Opening a card does not acknowledge the result, decide anything, or send a request to the destination program.
