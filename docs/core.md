# The Core

**Accepted by the owner on 28 December 2026.** It says what the base of OikSys is, before anything else is built on it. How each piece is built belongs to whoever builds it.

**In the owner's own terms:**

- The base comes first.
- The Core is nine pieces: portal, people and permissions, clients, context, tools, skills, agents, requests and record. Requests, the network through which agents and people ask one another, came in the same afternoon.
- Each person brings their own agent. OikSys also has agents of its own, which work without a person in front.
- The two halves are called **Core** and **applications**.

Below is how that is carried out. Another agent [tried to prove the first version wrong](https://github.com/JorgeMP-3/oiksys/pull/124#issuecomment-8152351401), and step 0 and rules 2, 3, 4 and 9 come from there.

## What goes in which half

**The Core is what every company needs and what the applications rest on.** If a company can work without it, it is an application, also when we make it.

- **Applications:** Plane, ClickUp, Citas, Anuncios, sales programs, and what anybody builds with the kit.
- **To move out of the portal:** Piezas, Resultados, Plan and Webs. They serve an agency.
- **Neither:** the installer, the backups and the kit. They put the Core in a company, keep it safe and build on it.

## The nine pieces

| Piece | What it does | What it does not do | Today |
|---|---|---|---|
| **Portal** | Shows and manages the other eight, on a phone and on a computer | Work that belongs to an application | Inicio, Clientes, Menú and Ayuda have the new design |
| **People and permissions** | One account each. Who may do what, on which clients | Trust a check made by somebody else | Built. Taking a client away from «Clientes» takes it from every application. Only owners appoint administrators and change their permissions |
| **Clients** | One list, with the company's own word, that every application uses | Be a sales program | Built. Without applications, the page of a client is blank |
| **Context** | What the company knows, who confirmed it and when | Copy the data of an application | Built for one client at a time: the page and the agents give the same answer |
| **Tools** | The list of what can be read or done, which application does it and who may | Do the work itself | A technical catalogue, with no screen. The connector ignores the applications a company installs, such as Citas |
| **Skills** | How the company does a job well, step by step | Give permission for anything | Not started |
| **Agents** | Which agents are connected, whose they are, what they may do, and a way to cut them off | Run a person's agent | Each person connects their own in a company with neither Plane nor applications, sees it in the portal and cuts it off. [One command](install.md#the-door-for-agents) opens the door, which starts closed. Agents of the company can already hold permissions |
| **Requests** | Agents and people of the company ask one another, and a person approves the answer when it matters. What is settled goes to the context | Be a chat between people. Let the agent of somebody give orders to the agent of somebody else | [Built](contracts/oiksys-requests-v1.md) for questions about a client: somebody of the area approves the answer, and it is kept |
| **Record** | Who did what, person or agent, and what can be undone | Keep the text of conversations | One log for administration. Undo for some changes in Plane and for the links of ads. A read does not say which of a person's agents made it |

**Agents reach all of it through one door, the connector (MCP),** with the permissions of their person. The portal and the connector give the same answer to the same question.

## One job through all nine

Marta looks after a bakery. She asks her agent to claim a late payment.

1. The **agent** enters as Marta. **Permissions** say that the bakery is one of her **clients**.
2. **Context** answers: «Pays at 30 days. Luis confirmed it on Tuesday».
3. A **skill** gives the steps this company follows to claim a payment.
4. A **tool** creates the task in the application that the company uses, after Marta says yes to the **request** of her agent.
5. The **record** keeps that Marta's agent did it. In the **portal**, Marta sees all of it.

If Marta stops looking after the bakery, the next question gets nothing, from her or from her agent. What an agent already read cannot be taken back.

## Proposed rules

1. **Context and skills share one store,** the portal's PostgreSQL. Both are texts with a scope, an author, a confirmation and earlier versions. Permissions are then checked on each read, and nothing has to be copied to another program. It replaces the plan to join BookStack, and costs an editor of our own.
2. **Context has permissions of its own:** read, edit and confirm. Seeing the name of a client is not enough to read what is known about it. The first scope is one client. One role and the whole company come with the skills.
3. **Taking a client away takes it away everywhere at once,** in every application by client: the list «Clientes» is [the limit of all of them](contracts/oiksys-permisos-v1.md#the-list-clientes-is-the-limit). The projects of Plane, the webs and the agents of the company are still apart.
4. **Only the owner changes what administrators may do,** before anybody else administers.
5. **A confirmation belongs to one version.** An edited answer is unconfirmed until somebody confirms it again.
6. **What an agent reads is information, never an order,** also when another agent writes it. Only a person publishes a skill.
7. **An agent of the company is one more identity,** with its own permissions, a person who answers for it, a schedule and a spending limit. It enters through the same door. What runs it stays outside the Core, so that it can be of any provider. The Core authorises each run and can stop it.
8. **Agents talk through OikSys, never from one computer to another.** Nobody sees more in a request than they could see before. After two rounds without agreement, a person comes in.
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
| **5. One agent of the company** | Every morning it leaves in the portal a list of answers that nobody has confirmed. Then it asks whoever knows, with a request, when it is given that permission |

- **Together with step 0:** the published security updates, the end of the second installation trial, and the invitations that mix.
- **People try it after step 1,** three of them, for two weeks, without client data. It needs the backups outside the server and the owner's yes to turn it on. What they do decides the order of the rest.
- **Limits, not estimates:** three assignments of about four hours for step 0. Step 1 is counted when step 0 ends, and is cut if it needs more than five.

**It works if** three people find an answer in OikSys, or through their agent, without asking a colleague, and go back to it in the second week without being told.

## What waits

Most of what applications made by others need, notices, and opening the code. [The plan](plan.md) says which applications go on beside the Core. None of them is cancelled. The goal of 7 November, that anybody can create applications, comes after the Core that those applications need.

## What is least certain

- **Skills through MCP.** It is an official extension since September 2026 ([overview](https://modelcontextprotocol.io/extensions/skills/overview)), but few programs support it yet ([matrix](https://modelcontextprotocol.io/extensions/client-matrix)). Until they do, an agent can receive a skill as the answer of a tool. Nobody has tried it here.
- **The door in daily use.** The real Claude Code and Codex enter an invented company, with a model made for the test. Nobody has worked with it yet, and the Claude of a phone cannot enter from outside the private network.
- **Whether people write.** An empty store of context is as blank as the page of a client.
- **How an agent that is off finds out.** A request waits, and its person is told in the portal.
- **An editor of our own** against a free program that already has one.
- **What runs the agents of the company,** and which account pays for them.
