# The plan

What is done, what comes next and what waits. What OikSys is for: [the idea](idea.md). **The base comes first:** [the Core](core.md), with its nine pieces and its steps.

The owner accepted this on 28 December 2026. Since the 29th, whoever leads the plan decides what is built inside it, with invented data, and the owner tries it and corrects. Production is off, and only the owner turns it on.

## Now

**The base and its first two slices are joined,** reviewed and tested as a whole, and nobody uses them yet:

- **The base:** accounts, invitations, installing, updating, [the nightly copy](nightly-copy.md) outside the server and the notice when it falls. [Taking a client away](contracts/oiksys-permisos-v1.md#the-list-clientes-is-the-limit) works in one place for every application by client. [Only an owner decides who administers](https://github.com/JorgeMP-3/oiksys/pull/158).
- **The door for agents:** everybody in a company may connect one, unless the permission is taken from them, and an agent that is cut off stops at once.
- **One answer:** what the company knows of a client, the same [on its page](https://github.com/JorgeMP-3/oiksys/pull/149) and [through an agent](https://github.com/JorgeMP-3/oiksys/pull/147).
- **[One request](contracts/oiksys-requests-v1.md):** a person asks another area about a client, or sends the question that their agent prepared. Somebody there approves the answer, and it is kept.
- **[Tasks of Plane](plane-plan.md):** seeing them in Inicio, finishing one and handing it to somebody else, with invented tasks.
- **For any company:** the interface that the owner chose, Administración, Mi perfil, telling a problem, and each company's own word for its clients.
- **For an agency:** [Webs](https://github.com/JorgeMP-3/oiksys/pull/120), with the new interface. It [leaves the portal](out-of-the-portal.md) later, to be an application.
- **Missing from One answer:** no page shows which agent read it. The database keeps it.

**Joined on 29 December.** They reach `main` when the whole suite passes with them:

- **The way in:** somebody who does not know OikSys goes from the mail to Inicio without help.
- **An agent of the company** never gets a client that whoever gives it cannot see.
- **The search** finds a text inside the answers by its words, only for who may read it.
- **Whoever wrote an answer is told** in «Avisos» when somebody else changes it.
- **The owner sees every client** from the first day, in a company just installed.
- **[Campañas](out-of-the-portal.md#the-first-piece),** its first piece: somebody uploads a picture and somebody else approves it or asks for a change.

Under way. A limit is when the work stops and what there is gets shown:

| What | Ends when | Limit |
|---|---|---|
| **The page of the company:** name, logo, word and order of the menu | An owner changes them on the phone, without closing the portal | 17:00 |
| **«Sin confirmar» in «Te toca»** | Whoever may confirm sees the texts that nobody has confirmed | 21:00 |
| **Each question of an agent waits for its person** | Nothing goes out until they say yes in the portal | 22:00 |
| **Entering with the face or the fingerprint** | The owner tries it on a real iPhone. Codes stay for whoever cannot | 23:00 |
| **[Adverts](adverts.md),** one panel with all of them, installed. It only reads | In an invented agency, a person sees every advert of their clients, with its picture and its figures, all invented. Reading Meta comes after | 30 December, 12:00 |
| **Four faults of the kit** | A tool made with it, published in the example portal, opens for a colleague with its figures. Today the page is blank | 30 December, 14:00 |
| **[Installing for real in a private network](going-live.md#how-people-get-in)** | The owner of a new company signs in from the mail, under the Tailscale name of its machine, and an update leaves it private | 30 December, 18:00 |
| **An installed application can ask for more** in an update | Citas gets one more action and one more address with the yes of whoever installs. It keeps its data and permissions, and nobody has the new action until it is given | 30 December, 20:00 |
| **[An agent and the tasks of Plane](agents-read-applications.md#day-one--first-8-of-32-agent-hours),** the first part | In an invented company, the owner asks their Claude Code «¿qué tareas tengo?» and gets the same list as in Inicio. Without the client, nothing | 30 December, 16:00 |
| **[Handing in a tool](tools-from-github.md#the-first-slice-8-hours),** its first part | In the example company, the owner says «entrégala» to their agent, opens the tool, publishes it for Paid Media and enters as Ana, who has it | 31 December, 12:00 |

What is written at the same time is cheap; whole suites are not, and there are three places for them. The base goes first when the machine is short.

## Next

In this order. The hours are of agents, and an estimate.

| | What | Ends when | Costs | Waits for |
|---|---|---|---|---|
| 1 | **[OikSys on the company's own server](going-live.md)** | The owner signs in from their own devices, and the next day a restored copy has what they wrote | About 3 hours of the owner | The memory of that server, the private installation above and the owner's yes to turn it on |
| 2 | **[Agents reach installed applications](agents-read-applications.md),** first Citas and the tasks of Plane | Marta's agent says which tasks she has in Plane and when the bakery comes next. Then it finishes a task or hands it over, once she says yes in the portal. The agent of somebody without that client gets nothing | 32 hours to read, and 16 more to change. The first part, of 8, is under way | Nothing. The owner asked for Plane on 29 December, as very important |
| 3 | **[Handing in a tool, through GitHub](tools-from-github.md)** | Nora's agent hands in the tool that it made for her, a repository in the company's organisation. Whoever administers tries it and publishes it, and Ana opens it. Nobody but the agent uses Git | 28 hours, in six parts. The first, of 8, is under way | Before real data: an installed server that builds each tool again, and somebody who reads its code |
| 4 | **[A trial with three people](going-live.md#the-first-two-weeks),** without client data | Two weeks have passed, and the line below is true or not | An hour of each person, and the owner's help on the first day | 1, and the owner: who they are and when. It waits for no second owner |
| 5 | **[One way of working](one-way-of-working.md)** | Two people's agents follow the same steps, and the next day the change of one | 16 hours | 4, if people write one and somebody else goes back to it |
| 6 | **One action, and one agent of the company** | A person approves one exact change in a program that the company uses, and it is done once | A new plan. [The first](https://github.com/JorgeMP-3/oiksys/pull/171) was twelve parts for a list that needs no agent, which is «Sin confirmar» | 4, which shows which action is worth it |
| 7 | **The rest of [what leaves the portal](out-of-the-portal.md#what-comes-after-in-this-order)** | Piezas, Plan, Resultados and Webs are no longer in it | 25 to 27 hours | Two people who have used Campañas more than once |

**The trial works if** those three people find an answer in OikSys, or through their agent, without asking a colleague, and go back to it in the second week without being told.

## Waiting for the owner

- **The trial:** how people will connect, who the three people are and when to start.
- **The school:** whether [the installation](https://github.com/JorgeMP-3/oiksys/issues/89), [the tasks of Plane](https://github.com/JorgeMP-3/oiksys/issues/94), One answer and One request are good. Nothing stops for it.
- **Later, each when it comes:** connecting a real account of adverts, a server for Plane, and which account pays for an agent of the company if it needs a model.

## Not now

None of this is cancelled. It goes after what is above.

- **Applications made by others,** [the goal of 7 November](https://github.com/JorgeMP-3/oiksys/issues/85): installing from an address, and bringing one that was made elsewhere. They need [the barrier](https://github.com/JorgeMP-3/oiksys/pull/119), which is written, has not had its main trial, and stays parked. Until then a company installs only ours. Tools of the kit that only read do not need it: they open in [a box](contracts/oiksys-caja-v1.md) without network. In some browsers [a tool made to do harm can still take data out](contracts/oiksys-caja-v1.md#known-limit), so somebody reads its code before real data.
- [ClickUp](https://github.com/JorgeMP-3/oiksys/issues/94) and [notices](https://github.com/JorgeMP-3/oiksys/issues/90).
- [Opening the code](https://github.com/JorgeMP-3/oiksys/issues/96).

## Where the rest is

How a change is made: [CONTRIBUTING.md](../CONTRIBUTING.md). What is missing in each subject: [open points](open-points.md). What the owner decided: [decisions](https://github.com/JorgeMP-3/oiksys/issues/106). How everything stands: [OikSys status](https://github.com/JorgeMP-3/oiksys/issues/105). The earlier plan, with its studies and costs, is in [the version of 27 December](https://github.com/JorgeMP-3/oiksys/blob/cd154b9c/docs/plan.md).
