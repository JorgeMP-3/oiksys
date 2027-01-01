# What OikSys is

**OikSys is the place from which a company works with all its programs and its AI agents.** People enter with one account, and each of them sees only what is theirs to see.

An *AI agent* is a program such as Claude or ChatGPT that, besides answering, does things in other programs.

## The problem it solves

With AI, anybody can make an application in an afternoon. But each one lives apart: the people, their permissions and the clients have to be set up again in every one of them. The programs that a company already has are no different. The one for tasks knows nothing of the one for messages.

**OikSys sets that up once, and the applications use it.** It connects the programs of a company. It does not replace them.

## Who it is for

Companies of any trade. Each one runs its own copy, on its own server, with its name, its colours and its data. What it is meant to change for them:

- **Whoever works there** has one account and one place to begin, and so does their agent.
- **Whoever needs an application** makes it with their own agent, without being a programmer and without beginning from nothing.
- **Whoever runs the company** decides in one place who may see and do what, and takes it away in the same place.

## How it is organised

OikSys has three parts: the Core, the applications, and what goes round them. One rule separates the first two: **if a company can work without it, it is an application. If it cannot, it is the Core.**

```mermaid
flowchart TB
  subgraph core["1 · THE CORE, what every company needs"]
    who["<b>Who comes in</b><br><br>Portal<br>People and permissions<br>Agents"]
    knows["<b>What the company knows</b><br><br>Clients<br>Context<br>Skills"]
    does["<b>What gets done</b><br><br>Tools<br>Requests<br>Record"]
  end
  people(["People"]) -- "through the portal" --> core
  agents(["Their AI agents"]) -- "through a door of their own" --> core
  core --> made["<b>2 · Applications joined whole</b><br>Citas, Campañas, Anuncios,<br>and those that people make"]
  core --> joined["<b>2 · Programs that go on being themselves</b><br>connected, such as Plane, or only linked"]
  around["<b>3 · What goes round them</b><br>Installer, backups, kit"] -.- core
```

### 1. The Core

The base that every company needs. It is nine pieces, in three groups:

| | Piece | What it is |
|---|---|---|
| **Who comes in** | **Portal** | The website that people open, on a phone or on a computer |
| | **People and permissions** | One account each, and what each one may see and do |
| | **Agents** | The AI agents that people connect. Each one may do what its person may, or less |
| **What the company knows** | **Clients** | One list, that every application uses |
| | **Context** | What is known of a client, who confirmed it and when |
| | **Skills** | How the company does each job, step by step |
| **What gets done** | **Tools** | What an agent can read or do in the applications |
| | **Requests** | What people and agents ask one another, such as a question to another area of the company. A person approves the answer, and it is kept |
| | **Record** | Who did what, person or agent |

[The Core](core.md) says where each piece ends, and its rules.

### 2. The applications

They rest on the Core, and each company installs the ones it wants. There are three kinds, and what tells them apart is who decides, not who wrote them:

- **Joined whole** («Integrada»). OikSys decides who gets in, and people, permissions and clients are already there. Some come from this project: Citas (appointments), Campañas (approving designs) and Anuncios (the figures of adverts). Others are made by the people of a company with their own agent, or are programs with open code that were joined.
- **Connected** («Conectada»). The other program decides, and OikSys shares something with it. The first is Plane, a free program for tasks.
- **Linked** («Enlace»). OikSys only opens it.

**What a program already does is not built again.** It is connected or linked.

### 3. What goes round them

- **The installer** puts OikSys on a server and updates it.
- **The backups** leave the server every night, encrypted.
- **[The kit](../devkit/README.md)** gives an agent what it needs to make an application that fits: instructions, templates, and a simulated OikSys to try it in.

## What works today

**On 1 January 2027 OikSys is in development, and no company uses it.** Everything has been tried with invented data only.

| | |
|---|---|
| **Works** | Seven pieces of the Core: portal, people and permissions, clients, context, agents, requests and record. The installer, the backups and the applications Citas and Campañas. Plane is connected: its tasks are seen and finished from OikSys, also by an agent when its person says yes. So is the mail of each person, in invented mailboxes: their agent reads it, prepares the answer and nothing goes out without a yes |
| **Half made** | Tools: agents reach Plane, Citas and the mail. Other programs join with a card and no code, and that has been tried only with invented ones. A page that somebody asks of their agent opens in the browser for them alone. Handing in what a team makes works against a stand-in for GitHub |
| **Under way** | The owner tries all of it in an invented agency. Then the first real program, Slack |
| **Stopped** | Anuncios, by the owner |
| **Not started** | Skills |
| **Later** | Installing the applications that people make. An agent can already make one with the kit and try it on a computer, but for now a company installs only those of this project. Connecting ClickUp, another program for tasks |

[The Core](core.md#the-nine-pieces) has the limits of each piece today, and [the plan](plan.md) what comes next.

## One example, from beginning to end

Marta works in an office, and one of the clients she looks after is a bakery. It is late with a payment, and she asks her agent to claim it.

| | What happens | Today |
|---|---|---|
| **1** | Her **agent** enters as Marta. **Permissions** say that the bakery is one of her **clients** | Works |
| **2** | It reads in the **context**: «Pays at 30 days. Luis confirmed it on Tuesday» | Works |
| **3** | A **skill** gives it the steps that this company follows to claim a payment | To come |
| **4** | Marta says yes to the **request** of her agent, and a **tool** creates the task for Luis in the program that the company uses | Works |
| **5** | The **record** keeps that Marta's agent did it, and she sees all of it in the **portal** | Works |
| **6** | One day Marta stops looking after the bakery. From then on neither she nor her agent gets an answer about it | Works |

What an agent has already read cannot be taken back.

## What it is not

- **Not a replacement for the programs of a company.** The tasks stay in the program for tasks.
- **Not an AI.** Each person brings their own agent, of any provider.
- **Not a service that holds the data of many companies.** Each company installs its own copy, and no two share one.
