# OikSys in plain words

Read this before building anything. If you are an agent, use it to explain OikSys to the person in their language, in five or six sentences and without technical words.

## What OikSys is

OikSys is **the common home of a company's tools**. The name comes from Greek: *oikos*, the house, and *systema*, pieces joined together. Each person has **one account** and comes in through two doors, with the same permissions in both:

- **The portal**, in the browser: what I have to do today, how my clients are doing and where everything is.
- **Their own AI agent** (Claude, ChatGPT or Codex), connected through the **MCP of OikSys**. MCP, Model Context Protocol, is the common language agents use to operate other programs. The agent sees and does what that person may, and nothing more.

The applications of the company stay apart: each one keeps its own data and the others ask it. Permissions are given in Administración, and **each application checks them again**, so nobody sees more than they should.

OikSys is for any company. The name, the brand and the data of each one belong to its installation.

## Where it stands today

OikSys is in development and no company runs it yet. The portal starts with an invented company. Of the applications a tool reads from, this repository only has what they promise to answer: the catalogue. The simulator of the kit answers in their place with invented data, so **a tool can be built and tried whole on your computer**. An administrator can [publish a reviewed build](publishing.md) in the example portal.

## The example agency and its clients

The invented data of the simulator, and the reads of the catalogue, come from one kind of company: an agency working with a hotel, an optician, a bakery and a drawing school. Another company would have other words and other applications. Its work each month:

1. For each **client**, it prepares the campaign of the month: the **pieces** of design (an offer, a video…), which are ordered, approved and delivered in **Plane**, a task manager.
2. The pieces are published as **ads** on Facebook and Instagram. The application **Anuncios** gathers what is spent and what each ad brings.
3. The ads bring **leads**: people who are interested. They arrive at the client's CRM (the program that follows each contact until the sale) and may end in an appointment and a sale. The application **CRM** gathers those results.
4. The team looks at it all together to decide what works and what to change next month.

A tool of yours fits there: a view or a sum over that data that you do not have at hand today.

## Words you will hear

People see the Spanish ones on the screen.

| Word | On the screen | What it means |
|---|---|---|
| Client | Cliente | The company yours works for. For example, the hotel that commissioned a website |
| Person | Persona | Whoever signs in to OikSys: somebody of the team, or a guest of a client |
| Permission | Permiso | What a person may see or do, such as `anuncios:leer` (read ads). Administración grants it |
| Capability | Capacidad | One thing a tool can ask OikSys, to read or to do, with its permission. `./devkit catalogo` lists them |
| Tool | Herramienta | A page made by the team that lives in the portal and works with the permissions of whoever opens it |
| Manifest | Manifiesto | `oiksys-modulo.json`: the name of the tool, who answers for it, what it reads and who it is for |
| Simulator | Simulador | A simulated OikSys on your computer, with invented people and data |
| Work item | Pieza | In the example, one unit of design work in Plane |
| Lead | Lead | In the example, somebody interested. The sources of the CRM can repeat them, so they are not added up |

## What you can build

| You want… | With this kit |
|---|---|
| To see, filter or work out something from data of OikSys | **Yes:** a light tool |
| To keep something of your own, such as notes or a list | **Yes, on your computer:** a full module, with its server and its database |
| To change something in another application | **Only to try it.** A tool proposes an action and the person confirms it. The catalogue has one, commenting on an ad, and it works in the simulator |
| To try the tool with your real data | **Not yet.** The kit is ready to read with a personal key of the portal, but there is no portal in service that gives one |
| To put it in the portal for others | An administrator [publishes a reviewed build](publishing.md) and grants access |

If what the person wants needs something that is not here, propose the version that only reads, and help them write the request ([`AGENTS.md`](AGENTS.md), «If something is missing»).

## The way of a tool

1. **Create:** `./devkit crear <name>` makes it from a template.
   **Save at any time:** for «guárdala», `./devkit guardar herramientas/<name>` keeps a private copy at the company to continue on another computer. This does not hand it in.
2. **Try:** `pnpm dev` opens it inside the simulator. Change the test person and make something fail.
3. **Check:** `devkit comprobar` looks for secrets, for anything from outside, for reads it does not declare, and runs its tests.
4. **Hand it in:** the person says «entrégala», and `devkit proponer` shows what goes up and, with their yes, uploads it as a private repository of the company, in GitHub. The person never uses Git. For a first GitHub account, `devkit cuenta` explains the invitation and browser sign-in once. For somebody without an account, `proponer --archivo` leaves a file to send to a colleague. Their agent uses `devkit entregar` to hand it in without running it after confirming who sent it. The file names a maker. The kit cannot verify that claim.
5. **Review and publish.** An administrator opens it, publishes it and grants access.

Writing a permission in the manifest does not grant it: each read is done as the person who opens the tool.
