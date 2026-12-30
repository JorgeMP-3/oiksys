# Four first screens

Read it when you lay out a whole page. They are drawn for a computer of 1440 × 900, and they are a start, not a mould. On a phone they are one column: the lead, what waits, the rest.

On 30 December 2026 the owner chose direction A, «La portada», for Inicio and for the page of a client, with the computer first. The two first screens below are its layout. Both are made (`home-view.js` and `home.css`, `client-view.js` and `client.css`), and what they left for the rest is in [pieces.md](pieces.md). The list at one side, the piece that opens over the page and the keys on the buttons were seen in Basecamp, ClickUp, Frame.io, Attio and Orca.

## The start of the day

Inicio. The question: what is waiting for me?

```text
┌ LEAD, --ok-hero, up to the edges ──────────────┐ day, agent, me
│ OikSys   Inicio Clientes Aplicaciones [search] │ Te esperan seis cosas
│ client                         ┌─────────────┐ │▓[picture] Cartel de Reyes ▓  open: same ground
│ The fact, very large           │ the picture │ │ [face]    a question
│ (face) what was asked for      │ nearly as   │ │ [date]    a proposal
│ (face) what has been done      │ high as the │ │ [picture] …
│ [Verlo en grande] [Más tarde]  │ window      │ │ [picture] …
└────────────────────────────────┴─────────────┘ │ [date]    late, in red
 Hoy   9 ──●── 12 ▌12:30 what, whom ── 17 ▌17:15  │ ↑ ↓, small
```

- The list does not move. Pressing one, or ↑ and ↓, changes the lead in the same place. What waits is a picture, a face or a date, never an icon.
- A question has the face of who asks and the answer already written. A proposal of an agent turns the lead black, also in light.
- First what somebody waits for from this person, then what is only theirs: a task of one's own that is late does not go over a piece that somebody needs tomorrow.
- Once solved, the next one leads. When none is left, the lead is the next appointment.
- Below the day: the clients by their latest work, what was approved since yesterday, the applications in one line.

## The page of one thing

A client, a project, a person. The question: who are they, how is it going, and what do we know?

```text
┌ WHO, --ok-hero ───┬ nav, search ─────────────────────┬ WHAT WE KNOW, soft ┐
│ logo, name        │ LEAD, on grey                    │ [search in it]      │
│ (person) name     │ [picture]   The fact, large      │ a fact              │
│ telephone, large  │             who sent it, when    │ who said it, when   │
│ (person) name     │             [Verlo en grande]    │ a fact, and who is  │
│                   │ El trabajo: rows that fill       │ asking for it today │
│ what comes next   │ [▭▭▭][▯][▭▭] [▯][▭▭▭][▯]         │ [write a new one]   │
└───────────────────┴──────────────────────────────────┴─────────────────────┘
```

- The two sides stay while the work passes between them: the telephone is always in sight.
- What is left to do is only of whoever looks: OikSys does not have the tasks of the others.
- At 1280 px the sides are 284 and 336 px wide. On a wide screen the work grows and the sides grow little.

## The same two in the owner's window

It measures 3440 × 1409 px. From 2200 px wide and 900 high nothing is below: what was under the lead goes beside it, and the page does not scroll.

```text
┌ LEAD, the whole height ────────────────────────┬ what waits ─────┬ day ─────────── agent, me ┐
│ The fact,              ┌─────────────────────┐ │▓[picture] open ▓│ Hoy  9 ──●── ▌12:30 ▌17:15│
│ up to 110 px           │ the picture,        │ │ [picture] 94 px │ Tus clientes   [▭][▭][▭]  │
│ (face) …               │ 1060 px high        │ │ [face]          │ Aprobado       [▯][▭][▯]  │
│ [Verlo en grande]      └─────────────────────┘ │ [date]          │ Aplicaciones              │
└────────────────────────────────────────────────┴─────────────────┴───────────────────────────┘
┌ WHO ───────┬ LEAD, on grey ───────┬ the work ──────────────────────────┬ WHAT WE KNOW ───────┐
│ telephone  │ [picture]            │ El trabajo      [▭▭▭][▯][▭▭][▯]    │ all of it, without  │
│            │ The fact, large      │ Lo que te falta por hacer          │ scrolling           │
└────────────┴──────────────────────┴────────────────────────────────────┴─────────────────────┘
```

- Of its 3440 px, the list takes 520 and the day 1190. The lead has the rest.
- What opens over the page is 2560 px wide at most, so that its buttons stay near the picture. From 1680 px the two versions are seen side by side.
- In dark, the columns take turns between the night, `--ok-bg`, and `--ok-surface`. What is open has a cyan line on its edge.

## A list

Clients, pieces, websites. The question: which one?

- Each item is recognised before it is read: a logo, a picture or a face.
- The ones that need something are first and bigger, with the reason in a sentence. The rest are compact.
- With pictures, rows that fill the width. To compare figures, a table with the numbers to the right.

## A decision of the Core

Answering a request, accepting a change, confirming what is known.

- What is decided fills the screen: the question, or what there is now beside what there would be.
- Beside it, who asks, person or agent, what for and until when, and how many people will read it.
- The two buttons are always in sight. Once decided, the answer stays in front and the next one is offered: if it came by itself, the second press of a double click would decide it too.
