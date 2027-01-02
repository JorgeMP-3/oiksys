# The plan

What is done, what comes next and what waits. What OikSys is for: [the idea](idea.md). **The base comes first:** [the Core](core.md), with its nine pieces and its steps.

The owner accepted these six blocks on 30 December 2026. Inside them, whoever leads the plan decides what is built, with invented data, and the owner tries it and corrects. Production is off, and only the owner turns it on.

## The six blocks

**Everything here works with invented data, and no company uses it.** As it is on 2 January 2027:

| | Block | What works | What is left | Waits for |
|---|---|---|---|---|
| 1 | **The owner walks through the invented agency** | Seven stops, just under half an hour, on a computer: Inicio, their mail and their agent, «I have been away for three days», a page that their agent makes, a client before calling them, somebody who leaves, and what is new | What they correct goes in the same day | The owner |
| 2 | **The new portal** | All its pages, in the look that the owner chose, **for the computer first** and then for the phone. The search finds «factura» | What the owner corrects on seeing it. Until they do, any page can be taken out without the others | The owner |
| 3 | **The switchboard,** [one door for agents](core.md#one-door-for-agents) | Plane, mail, Telegram, and programs of outside that join [with a card and no code](contracts/oiksys-outside-mcp-v1.md): a conversation, a document, a week of a calendar or a list. [Slack](install.md#slack) and [Canva](install.md#canva) have theirs, rehearsed against invented ones | The first real program: Slack, in about 22 minutes, and then Canva | The owner, who opens a free workspace of Slack with invented words |
| 4 | **Talking, mail and notices** | Lucía asks, Marta answers, and what they agree is kept with the client. «What have they written to me today?» and «tell him yes». What waits outside OikSys [stays in Inicio](contracts/oiksys-left-waiting-v1.md) until it is done. The page of a client shows each person their own last messages with them | Somebody who reads and answers from a real mailbox | The owner, who prefers it later. It is asked again on 7 January |
| 5 | **[Making an application](tools-from-github.md)** | [A page asked of an agent](contracts/oiksys-private-pages-v1.md) opens in the browser in about a minute, with nothing installed, and only its author sees it. With a press of theirs it reads their own clients. A tool that two people change, and neither loses the work of the other, with a Git of our own | Sharing a page with colleagues: drawn, and not built. The first tool in a real organisation | The owner, who says whether anybody may share with their own group without asking, and who creates an organisation in GitHub |
| 6 | **[The first company](going-live.md)** | Installing from an empty machine, updating, going back, and [a copy every night](nightly-copy.md) outside the server. Its clients and its people [come in from two lists](install.md#fill-the-company-from-a-list) | The old data first, in a day or two. Then passwords, Plane and OikSys on the company's own server, in 5 to 9 hours. Then three people use them for [two weeks](going-live.md#the-first-two-weeks) | The memory of that server, between 5 and 12 January, and the owner's yes to turn it on |

**The three people make it worth going on if** they find an answer in OikSys, or through their agent, without asking a colleague, and go back to it in the second week without being told. On 31 December three agents that had never seen it played them [in a rehearsal](going-live.md#from-yes-to-the-first-person): each found the answer of a colleague without asking.

**What comes first is the owner's walk.** More has been built than anybody has used. So what they say of it goes before anything new, and after it the first real program.

## Under way

| What | Ends when | Limit |
|---|---|---|
| **The owner's walk** | They have gone through the invented agency, which since 2 January at 09:07 has all that was joined until then, and said what they would change. It goes in the same day | Theirs |
| **The next update of the invented agency** | What the owner corrects is in it, with a box for whoever invites somebody: the agent of the new person may prepare things from the first day, or only read | The day that they correct, or 3 January at 10:00 |
| **`main` moves again** | The version of 2 January at 09:07 passes the whole suite. One review is missing, of who may see what, in five changes of 31 December and in the way in | The day after the owner says who may make it |
| **A trial, apart from the product: a colleague opens the page of an agent, and nobody has to read its code first** | It is known in Chrome, Safari and Firefox, with the pages that agents have already made, and with what it costs. Today [a name can still leave](contracts/oiksys-caja-v1.md#known-limit) in some browsers | 2 January, 13:00 |

Each piece has files of its own, and the limit is the machine. All of it is tried in one place, the invented agency.

**`main` takes a commit when the whole suite passes on it and it holds no change of access still to be reviewed.** Nobody needs it until block 6.

## What is joined

The parts of the Core, and what each one does:

- **The way in:** one account by invitation, on a phone or a computer, with the face or the fingerprint, or with codes for whoever cannot. In their first days Inicio says [who invited them and which clients they were given](contracts/oiksys-bff-my-arrival-v1.md).
- **Permissions:** taking a client away works in one place [for every application by client](contracts/oiksys-permisos-v1.md#the-list-clientes-is-the-limit), and only an owner decides who administers.
- **The door for agents:** everybody in a company may connect one, and one that is cut off stops at once. Each person sees [what their own agent read](contracts/oiksys-agent-reads-v1.md) and what became of each change that it proposed. Whoever administers sees it of everybody, but not what is only of a person: their mail, and their messages in a program of outside. An agent [finds what its person finds](contracts/oiksys-agent-search-v1.md), [tells them what waits in their Inicio](contracts/oiksys-agent-home-v1.md) and what became of what it prepared, says how the office does something if the office wrote it, [says where something is done in OikSys](contracts/oiksys-agent-guides-v1.md), and says which permission is missing instead of saying that something does not exist. What it prepared, [it can change or take back](contracts/oiksys-proposals-v1.md) until somebody says yes. Claude on a computer connects [with a file](contracts/oiksys-agent-connections-v1.md) and without a terminal: nobody has seen yet the window that Claude shows.
- **What the company knows of a client,** the same on its page and through an agent. An agent [proposes the first facts](contracts/oiksys-proposed-texts-v1.md), and nothing is kept without a yes for each one.
- **[One request](contracts/oiksys-requests-v1.md):** a question to another area. Whoever answers may ask back, somebody there approves the answer, and it is kept. Whoever has another person waiting gets [one mail with a link](contracts/oiksys-work-notices-v1.md) and nothing else.
- **[Plane](plane-plan.md):** each person sees their tasks in Inicio, finishes one or hands it over. Their agent reads them and [proposes the same](agents-read-applications.md#version-2--16-more-hours), for one task or for several. It is done once they say yes, and for six seconds it can be taken back.
- **One yes for all that an agent prepares:** copying a piece to several clients, where its person sees every task that will be made, a letter to a contact, [a new task for somebody](contracts/oiksys-proposals-v1.md#giving-somebody-a-task), and [moving an appointment](contracts/oiksys-proposals-v1.md#moving-an-appointment) of Citas or [making one](contracts/oiksys-proposals-v1.md#making-an-appointment).
- **[Mail](contracts/oiksys-mail-v1.md), with invented mailboxes:** each person chooses their provider by its name, among the ones that the company allows. IONOS and Gmail come in the list, with a password, and whoever installs adds others. Or without a password, with the page of [Google](contracts/oiksys-mail-v1.md#google) or of [Microsoft 365](contracts/oiksys-mail-v1.md#microsoft). The agent of a person says who wrote to them today, reads a letter and prepares the answer. Its person reads the whole text and where it goes, corrects it if they want, says yes, and it goes out once.
- **[Telegram](contracts/oiksys-telegram-v1.md) and [a program of outside](contracts/oiksys-outside-mcp-v1.md),** both invented: each person joins their own. The agent prepares the message, its person says yes, and it goes out once. A notice can come by Telegram too.
- **The look that the owner accepted,** on every page: what somebody waits for goes first, large, and is decided there. The search finds people, what is known, and what is inside Citas, Campañas and Tareas.
- **Applications:** Citas, Campañas, Tareas, Buzón and [the panel of adverts](adverts.md), installed in invented companies.
- **[The tools a team hands in](tools-from-github.md),** against a stand-in for GitHub. Two people change the same one, and [neither loses the work of the other](../devkit/publishing.md#change-a-published-tool). They are off in every installation, and once on they [can be turned off again](install.md#turn-them-off-and-on-again), with or without what is published.
- **[Installing](going-live.md),** from an empty machine and in a private network, with real mail, updating, going back, and [a copy every night](nightly-copy.md) outside the server.

The whole list, with where each thing is, is in [the plan of the morning of 31 December](https://github.com/JorgeMP-3/oiksys/blob/0a2d563c/docs/plan.md).

One [way of working](one-way-of-working.md) is written for agents, «how we make an offer». The other thirteen wait for what it shows.

## Waiting for the owner

In this order. The rest of the work does not stop for them.

1. **The walk** through the invented agency.
2. **A free workspace of Slack,** with invented words. It goes first because people go on talking there, while Plane takes the place of ClickUp.
3. **Two questions with a drawing.** May anybody share a page with their own group without asking, and only the whole company needs the yes of whoever administers? And one that the plan does not contain: whoever makes a piece shows it to the client from OikSys, by their own mail, and the answer comes back beside it.
4. **An organisation in GitHub,** and who reads the code of each tool.
5. **Which three programs the team opens every day,** besides the ones that it has now. It decides which cards come next.
6. **Turning OikSys on,** and who the first three people are, before block 6.

## Not now

None of this is cancelled, and nothing that was made is deleted.

- **[The adverts](adverts.md),** frozen by the owner until they say so.
- **New applications, and more functions in Tareas, Citas or Campañas.** [What a program already does](core.md#what-a-program-already-does) is not built. One is made when somebody of a team asks for the same thing twice and no program does it.
- **A chat of our own.** People go on talking in the program that they already use.
- **Changing the programs of others from inside.** They are used as their authors publish them.
- **Whole applications made by strangers,** [the goal of 7 November](https://github.com/JorgeMP-3/oiksys/issues/85). They need [the barrier](https://github.com/JorgeMP-3/oiksys/pull/119), which is written, has not had its main trial, and stays parked. Tools that only read do not need it: they open in [a box](contracts/oiksys-caja-v1.md) without network. In some browsers [one made to do harm can still take data out](contracts/oiksys-caja-v1.md#known-limit), so somebody reads its code before real data.
- **An agent of the company** that works without a person in front.
- **A program for the desktop,** which the owner asked about on 31 December. The portal installs from the browser, with its icon and its window. One apart only if people miss something that the browser does not give.
- [ClickUp](https://github.com/JorgeMP-3/oiksys/issues/94) and [opening the code](https://github.com/JorgeMP-3/oiksys/issues/96).

## Where the rest is

How a change is made: [CONTRIBUTING.md](../CONTRIBUTING.md). What is missing in each subject: [open points](open-points.md). What the owner decided: [decisions](https://github.com/JorgeMP-3/oiksys/issues/106). How everything stands: [OikSys status](https://github.com/JorgeMP-3/oiksys/issues/105). The earlier plan, with its studies and costs, is in [the version of 27 December](https://github.com/JorgeMP-3/oiksys/blob/cd154b9c/docs/plan.md).
