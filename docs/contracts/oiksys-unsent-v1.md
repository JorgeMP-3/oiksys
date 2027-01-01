# oiksys.unsent.v1

What a person has written in Inicio over something that waits for them, and has not sent, is there when they come back: after loading the page
again, after going somewhere else, in another window and on their other devices. The server of the portal keeps it (`src/unsent.mjs`), and it goes with what it was
written over. In the browser there is a copy only while the server has not said that it has it.

## What is kept

| `thing` | Written over | `words` |
|---|---|---|
| `change:<id>` | [A change with words that its person can correct](oiksys-proposals-v1.md#words-that-its-person-can-correct): a reply, a new letter, a message to a channel or by the bot, a task for somebody | `text`, and `subject` when it has a subject or a title. `seen`, of the change that they were written over, or `at`, when that was prepared, if the server put them back with «Deshacer» |
| `send:<id>` | [A question that their agent prepared](oiksys-requests-v1.md) | `question` and `area` |
| `request:<id>` | A question that they answer | The form, half filled in, and what it began with |
| `say:<id>` | A conversation: a message that their agent prepared, or none | `id` of the message, and `text` |

`words` is of the page: the server keeps it as it came, 16,000 characters of JSON at most, and does not read it. **They are never what is sent.** What is sent is in the yes, with
its own limits and its own checks.

There is one for each person and each thing. **The last one written is the one that counts,** from whatever page it came.

## Reading and writing it

Only in the browser, with the session, and `Origin` and CSRF in a write. A guest gets 403.

- **`GET /api/bff/v1/unsent`** gives `{"unsent": [{"thing", "words", "mark", "at"}]}`, only what this person can still send, the oldest first.
- **`PUT /api/bff/v1/unsent`** takes `{"thing", "mark", "words"}` and answers `{"kept": true}`. With `words: null` nothing is left and it is `{"kept": false}`. `"over": true` beside it says that
  [its agent had taken that change back](#when-the-agent-changes-it-or-takes-it-back), and that the words are in what stays of it in Inicio, or that nothing stays. `mark` is an identifier that the
  page gives to each writing, so that it knows its own when it reads it.

| It answers | When |
|---|---|
| 400 `invalid_request` | Another `thing`, another field, or words that are too long |
| 413 `body_too_large` | The whole request is over 16 KB |
| 404 `not_found` | It does not wait for this person: it was sent, thrown away or answered, it expired, it is of somebody else, or they no longer have the client. It never says which. Of one that their agent took back, only once they have read it or the day that it had is over |

Asking again for the same leaves the same. A yes and a writing that come together wait for each other, so nothing is written over what has just gone (T, `tests/unsent.test.mjs`).

## The words of the agent never go in their place

While there are words of a person over something, a yes with the words of the agent is refused and nothing is done, from any page, also one that was open before they were written:
409 [`changed`](oiksys-proposals-v1.md#3-the-yes) in a change, and 409 [`corrected`](oiksys-requests-v1.md) in a question, a message and the approval of an answer when that person has another one half written.
To send the ones of the agent they go back to them first, which leaves nothing kept.

A yes that is taken back leaves the change with the words that it had before, and the ones that had the yes are kept over it, not sent. If the agent changes it after that, the card says it as with any others.
The very words that the agent has now are no others, also when it was the agent who changed them to what its person had put: the yes goes.

## When the agent changes it or takes it back

[An agent can change what it prepared](oiksys-proposals-v1.md#changing-it-and-taking-it-back) while nobody has said yes. **The words of its person stay over the new one,** because it is the same change: the card says that the agent changed it and that the ones of the agent are in
«Volver a las de tu agente», and their yes sends theirs only after they have seen what there is now. When the agent takes it back, **they stay in Inicio until they have read it,** in the change, that is over (`ended`) with the reason `withdrawn`: «Tu agente lo ha retirado. Esto es lo que habías escrito tú».
They go with «Entendido», or in a week.

**What they were writing at that moment arrives after it, and it is theirs too.** The first words or the last, and all that is written until the page shows it, go to the same place, and the last ones count. The answer has `over`, so the page reads the list again at once and nobody goes on writing over nothing;
for the three seconds of [a press meant for what was there](oiksys-proposals-v1.md#changing-it-and-taking-it-back), «Entendido» takes none. What they left blank is blank: «Sin texto», «Sin asunto» or «Sin título», and never the words of the agent under theirs. With nothing of theirs there is no card.
For this, who it was for and the facts of the change, without its title nor its text, are kept until the day that it had is over. Nobody is shown them, and nothing says that they are there (T, `tests/words-after-a-change.test.mjs`, and a task in `tests/proposals-changed.test.mjs`). The agent gets the same answer, and reads the same in Inicio and in the record, whether there were any or not (T, `tests/proposals-changed.test.mjs`, `tests/mail-changed.test.mjs`).

## In the page

- **It is there when they come back, and it says whose it is:** «Son tus palabras, no las de tu agente», beside the box and before the button, with «Volver a las de tu agente». Then it says «Son las palabras de tu agente»,
  with «Volver a las mías», for as long as that page is open. The title and the row of the list say the words that would go, also in the page of the client.
- **When what they write over does not wait any more,** the answer says it, and the list is read again at once.
- **It is kept while they write,** half a second after the last letter, and at once when they leave the page or it is out of sight. The yes is of the words that are on the screen. If those are the ones of the agent again, it waits until
  nothing is kept over them.
- **If it cannot be kept, the card says so** over the button: «Lo que has escrito no se ha podido guardar. Si sales de aquí, se puede perder», with «Guardar otra vez». It is also tried again by itself. Meanwhile
  a copy is in `sessionStorage`, in `ok:draft:<person>:`, which is of that tab and goes when they sign out, and it goes too once the server has it.
- **If it cannot be read,** what waits for them is not shown either: the words of the agent are never shown as if there were no others.
- What was half written of a question stays when the page reads that the question is another one, as [its contract](oiksys-requests-v1.md#in-the-pages) says.

(T, `tests/unsent-page.test.mjs`, `tests/unsent-browser.test.mjs`, `tests/unsent-questions.test.mjs`.)

## Who knows

**Nobody else, and no agent.** No answer to an agent reads this table: neither the words, nor that there are some. What it hears of a change is the same before and after its person has corrected it (T, `tests/agent-home.test.mjs`).
No log has them, and no page of whoever administers.

## How long

Migration 68 adds the table `oiksys_unsent`, one row for each person and thing: its words, its `mark` and when. **The database erases it, with a trigger and not the portal,** in the same step in which:

- the change stops waiting: a yes, a no, its agent takes it back, or its time is over. An answer to [a question of the program](oiksys-proposals-v1.md#when-the-program-asks-its-person) too;
- the question is sent, answered or deleted; for its answer, that person writes its draft by hand; for a conversation, they say something in it;
- the person leaves the team.

So the version before, which does not know that it is there, leaves none behind. It also shows none: it has the words of the agent, as it always did, and approves them. When it is updated again, what was not sent is there if what it was written over still waits.
What was half written of a client that they no longer have is not given to them, and it is there if they have it again.
A backup has the ones that were waiting at that moment. Putting it back brings them with the changes and the questions over which they were written.

## What is not here

- What somebody writes over nothing that waits, such as a question of their own to a client or a problem that they tell. It stays in that tab, as [the frame](oiksys-work-v1.md) says.
- The address of a letter, which is not corrected today. When it is, it is one more of `words`.
