# The plan

What is done, what comes next and what waits. What OikSys is for: [the idea](idea.md). **The base comes first:** [the Core](core.md), with its nine pieces and its steps.

The owner accepted these six blocks on 30 December 2026. Inside them, whoever leads the plan decides what is built, with invented data, and the owner tries it and corrects. Production is off, and only the owner turns it on.

## Now

**The Core works with invented data, and no company uses it.** These parts are joined:

- **The way in:** one account by invitation, on a phone or a computer, with the face or the fingerprint, or with codes for whoever cannot.
- **Permissions:** taking a client away works in one place [for every application by client](contracts/oiksys-permisos-v1.md#the-list-clientes-is-the-limit), and only an owner decides who administers.
- **The door for agents:** everybody in a company may connect one, and one that is cut off stops at once. Each person sees [what their own agent read](contracts/oiksys-agent-reads-v1.md).
- **What the company knows of a client,** the same on its page and through an agent, and with a search inside it.
- **[One request](contracts/oiksys-requests-v1.md):** a question to another area, an answer that somebody there approves, and it is kept.
- **[Plane](plane-plan.md):** each person sees their tasks in Inicio, finishes one or hands it over. Their agent reads them and [proposes the same](agents-read-applications.md#version-2--16-more-hours), and it is done once they say yes.
- **One yes for all that an agent prepares:** copying a piece to several clients, where its person sees every task that will be made, and [moving an appointment](contracts/oiksys-proposals-v1.md#moving-an-appointment) of Citas.
- **Applications:** Citas, Campañas, Tareas and [the panel of adverts](adverts.md), installed in invented companies.
- **[The tools a team hands in](tools-from-github.md),** against a stand-in for GitHub. Two people change the same one, and [neither loses the work of the other](../devkit/publishing.md#change-a-published-tool). They are off in every installation.
- **[Installing](going-live.md),** from an empty machine and in a private network, with real mail, updating, going back, and [a copy every night](nightly-copy.md) outside the server.

The whole list, with where each thing is, is in [the plan of that morning](https://github.com/JorgeMP-3/oiksys/blob/0a2d563c/docs/plan.md).

Under way. A limit is when the work stops and what there is gets shown:

| What | Ends when | Limit |
|---|---|---|
| **An agent finishes a task of Plane,** in the invented agency | Ready since 30 December, 19:15. The owner asks their agent what is pending, it prepares finishing one task, they say yes in Inicio, and it is done once | The owner tries it |
| **Block 2, Inicio shows the work** | The owner accepted the drawing on 30 December, with the original look of OikSys kept. The poster that waits for somebody is in Inicio itself, with who asks for it and by when. Campañas and Citas send it | 31 December, 12:00 |
| **Block 5, the tools of the team can be turned off** | Whoever administers turns them off again, and chooses whether what is published stays | 31 December, 12:00 |
| **Block 2, the page of a client and the search** | The page says whom to talk to, what is known and what is missing. The search leads to the note, the person or the piece that somebody looks for | 31 December, 14:00 |
| **Block 3, what each agent has done** | Whoever administers reads what it consulted, and of each proposal its yes, whether it was done, and when that is not known | 31 December, 14:00 |
| **Block 4, a question becomes a short conversation** | Whoever answers can send the question back, and what two people agree is kept with the client. Two agents told to go on for ever cannot. What is under the page is joined | 31 December, 14:00 |
| **Block 1, close and tidy** | Joined on 30 December, and it goes into the invented agency that night: whoever administers takes somebody out of the company, and reads where that person is still in and who has to take them out. Each application says if it is *Integrada*, *Conectada* or *Enlace*. [The old pages](out-of-the-portal.md) are gone, and their links lead to what took their place. What the owner finds there is corrected | 31 December, 18:00 |
| **Block 4, «what has Luis written to me?»,** and then «tell him yes» | An agent reads the mail of its own person, in an invented mailbox. Then it prepares the answer to one: its person reads the whole text and where it goes, says yes, and it goes out once | 31 December, 18:00 |
| **Block 4, a notice outside OikSys** | Whoever has another person waiting for them gets a mail with a link and nothing else. It goes ten minutes later, only if they have not opened it, and never twice | 31 December, 18:00 |
| **Block 4, the first ten facts of a client** | The agent of a person proposes them, and nothing is kept without a yes for each one. The page says what is missing. What is under the page is joined | 31 December, 18:00 |
| **Block 3, the switchboard, its first part** | «Copy this piece to two clients» is joined, and tried with two real agents and a real Plane: eight tasks, once each, also when it was cut half way. Finishing a task and handing it over come to the same yes. Whoever administers can let somebody of the team ask for copies | 31 December, 20:00 |

Until 1 January, 03:00, blocks 1 to 5 go on together, by night too, because the owner asked twice for more at once. Each piece has files of its own, and the limit is the machine. After that, two lines at most, so that nobody has more than two things waiting to be tried. All of it is tried in one place, the invented agency.

**`main` no longer waits for the two reviews it had pending.** The one of [building each tool again](https://github.com/JorgeMP-3/oiksys/pull/288) was good. What the one of [installing in a private network](https://github.com/JorgeMP-3/oiksys/pull/362) found is corrected in [the ports](https://github.com/JorgeMP-3/oiksys/pull/375) and in [the network and the restored copy](https://github.com/JorgeMP-3/oiksys/pull/384). `main` takes a commit when the whole suite passes on it and it holds no change of access still to be reviewed.

## Next

In this order, with blocks 2 to 5 already begun. The hours are of agents, and an estimate.

| | What | Ends when | Costs | Waits for |
|---|---|---|---|---|
| 2 | **The new portal** | Inicio shows the poster that waits for somebody, who asks for it and by when. The page of a client says whom to talk to and what is known. The search finds «factura» | 20 hours, until 1 January at 18:00 | Nothing. It is made **for the computer first,** and then for the phone |
| 3 | **The switchboard,** [one door for agents](core.md#one-door-for-agents) | «Copy this piece to two clients»: its person sees all of it on the phone, says yes once, and it is in Plane. They read what each agent has done | 27 to 32 hours | Nothing |
| 4 | **Talking, mail and notices** | Lucía asks, Marta answers, and what they agree is kept with the client. Then «what has Luis written to me?» and «tell him yes» | 26 hours | Real mail and sending wait for the owner, who says which mail the team uses |
| 5 | **[Making an application](tools-from-github.md)** | A person asks their agent for a page and tries it in the browser, without installing anything. A colleague changes it and it is published, and neither loses the work of the other. That second half works since 30 December, with a Git of our own | 30 to 56 hours | The owner, who creates an organisation in GitHub. The first demonstration, of 2 to 4 hours, does not need it |
| 6 | **[The first company](going-live.md)** | Passwords, Plane and OikSys work on the company's own server. Then three people use them for [two weeks](going-live.md#the-first-two-weeks) | 5 to 9 hours, and a day or two for the old data | The memory of that server, and the owner's yes to turn it on. It waits for no other block |

**The three people make it worth going on if** they find an answer in OikSys, or through their agent, without asking a colleague, and go back to it in the second week without being told.

**Three small things go inside the blocks.** In 3, one [way of working](one-way-of-working.md) written for agents, «how we make an offer», joined on 30 December. The other thirteen wait for what it shows. In 4, an agent proposes the first ten facts of a client, so that its page is not empty on the first day. In 5, before anybody uses it, [the tools of the team](install.md#tools-handed-in-by-the-team) can be turned off again. Today they can only be turned on.

## Waiting for the owner

- **Which mail the team uses,** before real mail is connected.
- **Who finishes [the publication that a refused press can complete](https://github.com/JorgeMP-3/oiksys/issues/292),** point 14, before the tools of the team are turned on.
- **An organisation in GitHub,** and who reads the code of each tool, before block 5.
- **Turning OikSys on,** and who the first three people are, before block 6.

## Not now

None of this is cancelled, and nothing that was made is deleted.

- **[The adverts](adverts.md),** frozen by the owner until they say so.
- **New applications, and more functions in Tareas, Citas or Campañas.** [What a program already does](core.md#what-a-program-already-does) is not built. One is made when somebody of a team asks for the same thing twice and no program does it.
- **A chat of our own.** People go on talking in the program that they already use.
- **Changing the programs of others from inside.** They are used as their authors publish them.
- **Whole applications made by strangers,** [the goal of 7 November](https://github.com/JorgeMP-3/oiksys/issues/85). They need [the barrier](https://github.com/JorgeMP-3/oiksys/pull/119), which is written, has not had its main trial, and stays parked. Tools that only read do not need it: they open in [a box](contracts/oiksys-caja-v1.md) without network. In some browsers [one made to do harm can still take data out](contracts/oiksys-caja-v1.md#known-limit), so somebody reads its code before real data.
- **An agent of the company** that works without a person in front.
- [ClickUp](https://github.com/JorgeMP-3/oiksys/issues/94) and [opening the code](https://github.com/JorgeMP-3/oiksys/issues/96).

## Where the rest is

How a change is made: [CONTRIBUTING.md](../CONTRIBUTING.md). What is missing in each subject: [open points](open-points.md). What the owner decided: [decisions](https://github.com/JorgeMP-3/oiksys/issues/106). How everything stands: [OikSys status](https://github.com/JorgeMP-3/oiksys/issues/105). The earlier plan, with its studies and costs, is in [the version of 27 December](https://github.com/JorgeMP-3/oiksys/blob/cd154b9c/docs/plan.md).
