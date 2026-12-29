# The plan

What is done, what comes next and what waits. What OikSys is for: [the idea](idea.md). **The base comes first:** [the Core](core.md), with its nine pieces and its steps.

The owner accepted this on 28 December 2026. Since the 29th, whoever leads the plan decides what is built inside it, with invented data, and the owner tries it and corrects. Production is off, and only the owner turns it on.

## Now

**The base and its first two slices are joined,** reviewed and tested as a whole, and nobody uses them yet:

- **The base:** accounts, invitations, installing, updating, [the nightly copy](nightly-copy.md) outside the server and the notice when it falls. [Taking a client away](contracts/oiksys-permisos-v1.md#the-list-clientes-is-the-limit) works in one place for every application by client. [Only an owner decides who administers](https://github.com/JorgeMP-3/oiksys/pull/158).
- **The door for agents:** everybody in a company may connect one, unless the permission is taken from them, and an agent that is cut off stops at once.
- **One answer:** what the company knows of a client, the same [on its page](https://github.com/JorgeMP-3/oiksys/pull/149) and [through an agent](https://github.com/JorgeMP-3/oiksys/pull/147).
- **[One request](contracts/oiksys-requests-v1.md):** a person, or their agent, asks another area about a client. Somebody there approves the answer, and it is kept.
- **[Tasks of Plane](plane-plan.md):** seeing them in Inicio, finishing one and handing it to somebody else, with invented tasks.
- **For any company:** the interface that the owner chose, Administración, Mi perfil, telling a problem, and each company's own word for its clients.
- **For an agency:** [Webs](https://github.com/JorgeMP-3/oiksys/pull/120), with the new interface. It [leaves the portal](out-of-the-portal.md) later, to be an application.
- **Missing from One answer:** no page shows which agent read it. The database keeps it.

Under way on 29 December. A limit includes the review:

| What | Ends when | Limit |
|---|---|---|
| **`main` up to date** | It is at the last commit that passed the whole suite, and from then on it moves each time that happens | 12:30 |
| **The way in** | Somebody who does not know OikSys goes from the mail to Inicio without help | 13:00 |
| **An agent of the company** never gets a client that whoever gives it cannot see | The page and the interface both refuse it | 14:00 |
| **The search inside the answers** | It finds a text by its words, only for who may read it | 14:30 |
| **Whoever wrote an answer is told** when somebody else changes it | It is in «Te toca» | 15:00 |
| **The page of the company:** name, logo, word and order of the menu | An owner changes them on the phone, without closing the portal | 17:00 |
| **The owner sees every client** from the first day | In a company just installed, without giving themselves permissions | 18:00 |
| **[Campañas](out-of-the-portal.md#the-first-piece),** its first piece | Somebody uploads a picture and somebody else approves it on a phone, in an installed company | 19:00 |
| **«Sin confirmar» in «Te toca»** | Whoever may confirm sees the texts that nobody has confirmed | 21:00 |
| **Each question of an agent waits for its person** | Nothing goes out until they say yes in the portal | 22:00 |
| **Entering with the face or the fingerprint** | The owner tries it on a real iPhone. Codes stay for whoever cannot | 23:00 |
| **[Adverts](adverts.md),** one panel with all of them, installed. It only reads | In an invented agency, a person sees every advert of their clients, with its picture and its figures, all invented. Reading Meta comes after | 30 December, 12:00 |

It is where the work stops and what there is gets shown. What is written at the same time is cheap; whole suites are not, and there are three places for them. The base goes first when the machine is short.

## Next

1. **[A trial with three people](going-live.md),** two weeks, without client data. First the owner tries the installation on the company's server, then decides who to invite and when. It waits for no second owner: with no other administrators, whoever loses the phone recovers with what exists.
2. **Agents read the applications that a company installs,** ours first. Today the connector does not see Citas. It is what makes one centre of many programs. It needs a plan.
3. **[One way of working](one-way-of-working.md),** if the trial shows that people write one and somebody else goes back to it.
4. **One action, and one agent of the company.** [The first plan](https://github.com/JorgeMP-3/oiksys/pull/171) was twelve parts for a list that needs no agent, which is «Sin confirmar». The action is chosen after the trial, in a program that the company uses.
5. **The rest of [what leaves the portal](out-of-the-portal.md),** when two people have used Campañas more than once.

**It works if** those three people find an answer in OikSys, or through their agent, without asking a colleague, and go back to it in the second week without being told.

## Waiting for the owner

- **The trial:** how people will connect, who the three people are and when to start.
- **The school:** whether [the installation](https://github.com/JorgeMP-3/oiksys/issues/89), [the tasks of Plane](https://github.com/JorgeMP-3/oiksys/issues/94), One answer and One request are good. Nothing stops for it.
- **Later, each when it comes:** connecting a real account of adverts, a server for Plane, and which account pays for an agent of the company if it needs a model.

## Not now

None of this is cancelled. It goes after what is above.

- **Applications made by others,** [the goal of 7 November](https://github.com/JorgeMP-3/oiksys/issues/85): installing from an address, and bringing one that was made elsewhere. They need [the barrier](https://github.com/JorgeMP-3/oiksys/pull/119), which is written, has not had its main trial, and stays parked. Until then a company installs only ours.
- [ClickUp](https://github.com/JorgeMP-3/oiksys/issues/94), the tasks of Plane through the agent of a person, and [notices](https://github.com/JorgeMP-3/oiksys/issues/90).
- [Opening the code](https://github.com/JorgeMP-3/oiksys/issues/96).

## Where the rest is

How a change is made: [CONTRIBUTING.md](../CONTRIBUTING.md). What is missing in each subject: [open points](open-points.md). What the owner decided: [decisions](https://github.com/JorgeMP-3/oiksys/issues/106). How everything stands: [OikSys status](https://github.com/JorgeMP-3/oiksys/issues/105). The earlier plan, with its studies and costs, is in [the version of 27 December](https://github.com/JorgeMP-3/oiksys/blob/cd154b9c/docs/plan.md).
