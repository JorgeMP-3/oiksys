# The Core

**Accepted by the owner on 28 December 2026.** It says what the base of OikSys is, before anything else is built on it. What OikSys is for: [the idea](idea.md). Which programs carry each piece: [how it is built](architecture.md#where-each-piece-of-the-core-lives). What is done and when: [the plan](plan.md).

**In the owner's own terms:**

- The base comes first.
- The Core is nine pieces: portal, people and permissions, clients, context, tools, skills, agents, requests and record. Requests, the network through which agents and people ask one another, came in the same afternoon.
- Each person brings their own agent. OikSys also has agents of its own, which work without a person in front.
- The two halves are called **Core** and **applications**.

**On 30 December 2026** the owner confirmed the nine pieces and added three things: [what a program already does](#what-a-program-already-does) is not built, a place [where people and agents reach an agreement](#where-people-and-agents-agree), and [one door for agents](#one-door-for-agents) to every program.

Below is how that is carried out. Another agent [tried to prove the first version wrong](https://github.com/JorgeMP-3/oiksys/pull/124#issuecomment-8152351401), and step 0 and rules 2, 3, 4 and 9 come from there.

## What goes in which half

**The Core is what every company needs and what the applications rest on.** If a company can work without it, it is an application, also when we make it.

- **Applications:** Plane, ClickUp, Citas, Anuncios, sales programs, and what anybody builds with the kit.
- **No longer in the portal:** Piezas, Resultados, Plan and Webs, [retired on 30 December 2026](out-of-the-portal.md). They served an agency.
- **Neither:** the installer, the backups and the kit. They put the Core in a company, keep it safe and build on it.

### Three kinds of application

What tells them apart is who decides, and not who wrote them. A program with open code that is joined whole is as much *Integrada* as one of ours.

| On screen | Who decides who gets in | Example |
|---|---|---|
| **Integrada** | OikSys, every time: which person, which client and what they may do. Its data is in OikSys and in its nightly copy | Citas |
| **Conectada** | The other program. OikSys shows some of it, or changes it when a person says yes | Plane |
| **Enlace** | The other program. OikSys only opens it | The one that keeps the passwords |

When somebody leaves the company, OikSys closes the first kind by itself. For the other two it says where that person is still in, and who has to take them out.

**An application is joined whole when it meets eight conditions.** The first three give it the name:

1. One way in: the account of OikSys, and no other door.
2. OikSys decides each time.
3. Its data is in OikSys and in its nightly copy.
4. The record says who did what, person or agent.
5. It looks like OikSys, on a phone too.
6. It appears in Inicio and on the page of the client, with its picture, who asks and what has to be done.
7. The search finds what is in it.
8. Agents can use it: they read, and propose what a person accepts.

On 31 December 2026 Citas meets all eight, and it is the example for the rest. Campañas meets half of the eighth: an agent finds its pieces and how each one is, and proposes nothing in it. The panel of adverts meets 1, 2, 3 and 5.

### What a program already does

**It is not built again.** Before anything is made, the first of these that is enough is taken: link the program, connect it, join it whole without touching its code, and only then write something small of our own. Changing the code of others comes last, and only for what its authors would accept. Before joining one: whether a company may use it, whether people enter with the company's account without paying, whether it keeps clients apart, whether it works on a phone, and who looks after it.

## The nine pieces

| Piece | What it does | What it does not do | Today |
|---|---|---|---|
| **Portal** | Shows and manages the other eight, on a computer first and also on a phone | Work that belongs to an application | Every page has the look that the owner chose since 31 December, and shows first what somebody waits for. Piezas, Plan, Resultados and Webs left it on 30 December |
| **People and permissions** | One account each. Who may do what, on which clients | Trust a check made by somebody else | Built. Taking a client away from «Clientes» takes it from every application. Only owners appoint administrators and change their permissions |
| **Clients** | One list, with the company's own word, that every application uses | Be a sales program | Built. The page of a client says who they are, whom to call, what waits and what is known |
| **Context** | What the company knows, who confirmed it and when | Copy the data of an application | Built for one client at a time, and for the office itself: the page and the agents give the same answer |
| **Tools** | The list of what can be read or done, which application does it and who may | Do the work itself | Agents read the tasks of Plane, what everybody has open in the clients that their person sees, the appointments of a day or a week in Citas and the mail of their person. They propose a task for their person or for somebody else, finishing tasks, handing them over, changing their day, copying a piece to several clients, making or moving an appointment, a letter to a contact of a client and the answer to a mail. Until somebody says yes, the agent that prepared it [can change it or take it back](contracts/oiksys-proposals-v1.md). They also say where something is done in OikSys, from its guides. A program with an MCP of its own is joined behind the same door [with a card and no code](contracts/oiksys-outside-mcp-v1.md): a conversation, a document, a week of a calendar or a list, tried with invented ones. A message to a colleague goes out by [the bot of the company in Telegram](contracts/oiksys-telegram-v1.md), once and with a yes, tried with an invented one too. They [find what their person finds](contracts/oiksys-agent-search-v1.md) with the search, [read what waits for them in Inicio](contracts/oiksys-agent-home-v1.md) and [leave there what waits outside](contracts/oiksys-left-waiting-v1.md) |
| **Skills** | How the company does a job well, step by step | Give permission for anything | Not started as a piece. The first guide, [how we make an offer](offer.txt), is a confirmed text of the company that two agents of different programs found and followed on 30 December |
| **Agents** | Which agents are connected, whose they are, what they may do, and a way to cut them off | Run a person's agent | Each person connects their own, sees it in the portal and cuts it off. It needs neither Plane nor applications. [One command](install.md#the-door-for-agents) opens the door, which starts closed. Claude on a computer connects with a file, without a terminal. Agents of the company can already hold permissions |
| **Requests** | Agents and people of the company ask one another, and a person approves the answer when it matters. What is settled goes to the context | Be a chat between people. Let the agent of somebody give orders to the agent of somebody else | [Built](contracts/oiksys-requests-v1.md) for questions about a client or about the office: whoever answers may ask back, somebody of the area approves the answer, and it is kept |
| **Record** | Who did what, person or agent, and what can be undone | Keep the text of conversations | One log for administration. Undo for some changes in Plane and for the links of ads. Each person sees [what their agent read and what became of each change that it proposed](contracts/oiksys-agent-reads-v1.md), also on the page of the client, and [reads again the words of what it prepared](contracts/oiksys-proposal-card-v1.md). Whoever administers sees it of everybody, but not what is only of a person, as their mail |

**Agents reach all of it through one door, the connector (MCP),** with the permissions of their person. The portal and the connector give the same answer to the same question.

### One door for agents

**A person connects their agent once, to OikSys, and through it the agent reaches every program,** joined whole or not, and later also mail and messages. The owner wants no other MCP. The plan calls it the switchboard: one number for everything, that knows who calls and is cut in one place.

- **Each program has a card** that says what an agent can read or do in it, which permission it needs, what leaves the company, and what the person sees before saying yes. A program with an MCP of its own is joined behind this door, and only the actions that were chosen go through.
- **The agent reads alone and prepares alone.** Creating or changing something, and any mail or message to somebody else, waits for its person's yes. It never approves, sees a key or changes a permission.
- **One yes may cover a list,** such as the eight tasks of a copy, when the person sees all of it.
- **What comes from outside does not wake an agent.** A mail waits until its person asks, and arrives marked as written by somebody from outside.

### Where people and agents agree

**The conversation stays in the program where the company already talks. OikSys keeps what was agreed.** A request becomes a short conversation about one client: somebody asks, the other asks back, agents prepare the messages of their people, and one person approves the sentence that is kept with the client. What was talked over elsewhere is kept the same way: an agent prepares the summary and its person approves it.

## One job through all nine

Marta asks her agent to claim a late payment from a bakery: [the example](idea.md#one-example-from-beginning-to-end), step by step, with what works today.

## Proposed rules

1. **Context and skills share one store,** the portal's PostgreSQL. Both are texts with a scope, an author, a confirmation and earlier versions. Permissions are then checked on each read, and nothing has to be copied to another program. It replaces the plan to join BookStack, and costs an editor of our own.
2. **Context has permissions of its own:** read, edit and confirm. Seeing the name of a client is not enough to read what is known about it. The first scope is one client. One role and the whole company come with the skills.
3. **Taking a client away takes it away everywhere at once,** in every application by client: the list «Clientes» is [the limit of all of them](contracts/oiksys-permisos-v1.md#the-list-clientes-is-the-limit). The projects of Plane, the webs and the agents of the company are still apart.
4. **Only the owner changes what administrators may do,** before anybody else administers.
5. **A confirmation belongs to one version.** An edited answer is unconfirmed until somebody confirms it again.
6. **What an agent reads is information, never an order,** also when another agent writes it. Only a person publishes a skill.
7. **An agent of the company is one more identity,** with its own permissions, a person who answers for it, a schedule and a spending limit. It enters through the same door. What runs it stays outside the Core, so that it can be of any provider. The Core authorises each run and can stop it.
8. **Agents talk through OikSys, never from one computer to another.** Nobody sees more in a request than they could see before. A message calls a person and never another agent, and nothing goes out until its person sends it.
9. **A person approves the exact change, once, in the portal.** A yes that an agent can give is not an approval.
10. **One word for each thing.** «Tool» names three things today: an action of an agent, a page made with the kit and a program. Here a tool is an action. What the kit makes is a small application.

## The order

**One thin slice through every piece, and not nine pieces one after another.** Each slice ends in something the owner can try.

| Step | What can be tried |
|---|---|
| **0. The door** | In a company without any application, the owner connects an agent, sees it in the portal and cuts it off. It still holds after restoring a backup |
| **1. One answer** | Luis writes how the bakery pays, in a plain form. Marta reads it in the portal, and her agent answers the same. Luis takes the client away from her, and both stop answering. The record says which agent read it |
| **2. One request** | Lucía's agent prepares a question for another area about something that nobody has written, and she sends it. The agent of the area drafts the answer, whoever is responsible approves it on the phone, and the next one who asks finds it done. A third person, without that client, sees nothing |
| **3. One way of working** | The company publishes one skill, and agents of three providers receive the same version. Whether they follow it well is measured apart |
| **4. One action** | An agent proposes a change in one application, Marta approves that exact change in the portal, and it is done once. It can be undone where the application allows it |
| **5. One agent of the company** | It works without a person in front, with its own permissions and somebody who answers for it. What it does is chosen after people have used OikSys |

**Steps 0, 1 and 2 are built,** as [the plan](plan.md#what-is-joined) says, and step 4 for ten changes: finishing a task of Plane, handing it over, giving somebody a new one, copying a piece to several clients, making an appointment of Citas, moving it, answering a mail, writing a new one to a contact, and a message to a colleague by Telegram or in the channel of a program of outside. Since 30 December 2026 [the six blocks](plan.md#the-six-blocks) give the order of the rest: 3 and 4 are in block 3, and 5 waits. The record says [which agent read an answer](contracts/oiksys-agent-reads-v1.md): to its person, and to whoever administers.

**Three people try it for two weeks,** without client data, in block 6. It needs the backups outside the server and the owner's yes to turn it on. What they do can change the order of the rest.

## What waits

[The plan](plan.md#not-now) has the list. The goal of 7 November, that anybody can create applications, comes after the Core that those applications need.

## What is least certain

- **Skills through MCP.** It is an official extension since September 2026 ([overview](https://modelcontextprotocol.io/extensions/skills/overview)), but few programs support it yet ([matrix](https://modelcontextprotocol.io/extensions/client-matrix)). Until they do, an agent can receive a skill as the answer of a tool. Nobody has tried it here.
- **The door in daily use.** The real Claude Code and Codex, with their own models, have worked whole days in an invented agency for three invented people. No person has worked with it yet, and the Claude of a phone cannot enter from outside the private network.
- **Whether people write.** An empty store of context is as blank as the page of a client.
- **How an agent that is off finds out.** A request waits, and its person is told in the portal.
- **An editor of our own** against a free program that already has one.
- **What runs the agents of the company,** and which account pays for them.
