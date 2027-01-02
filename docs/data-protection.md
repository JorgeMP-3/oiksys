# What does OikSys keep, for how long, and who receives it?

For whoever advises a company on data protection, before [its first real client](going-live.md#the-first-two-weeks). Read on 2 January 2027 in the contracts and the code of a standalone installation. It is not legal advice: the last two sections say what the company decides, and what OikSys still lacks.

## What is kept

What a person talks about with their agent is not in OikSys.

| What | Until when |
|---|---|
| **People:** name, address, photo and role | No end. [Taking away somebody's access](contracts/oiksys-team-v1.md#2-removing-somebody-from-oiksys-and-from-plane) ends their sessions and their agents. The rest stays, in case they come back |
| **Clients:** their page, their contacts and [what is known of them](contracts/oiksys-context-v1.md), with who wrote it | Until somebody deletes it. A text goes with all its versions |
| **Questions between areas,** with their messages | [Until somebody deletes them](contracts/oiksys-requests-v1.md#what-is-kept) |
| **What an agent prepared** and waits for a yes | Its words go [a week after it ends](contracts/oiksys-proposals-v1.md#5-what-is-kept) at the latest. Those of a fact about a client, [when it is decided or after 30 days](contracts/oiksys-proposed-texts-v1.md#how-long-it-is-kept) |
| **Mail** | Letters are [never copied](contracts/oiksys-mail-v1.md#2-what-is-kept). Of one that an agent leaves in Inicio: who, when, the subject and 240 characters, for seven days at most |
| **Keys** of mailboxes and programs | Until their person disconnects. They are encrypted, and in no copy |
| **Pages** that an agent makes | [Seven days](contracts/oiksys-private-pages-v1.md#limits), or 60 with real clients, since their author last opened them |
| **Appointments and pieces,** in Citas and Campañas | 730 days. Each tool [declares its own term](contracts/oiksys-modulo-v1.md) |
| **Pictures of a problem** | [90 days](contracts/oiksys-problems-v1.md) |
| **The record of agents:** [which client, which agent and when](contracts/oiksys-agent-reads-v1.md), and never the words | **No end** |
| **Changes of access and permissions:** who, whom and when | No end |
| **Signing in:** who, when and from which address | 365 days, as [Authentik](https://docs.goauthentik.io/sys-mgmt/settings/) comes |
| **Copies of everything** | [The last fourteen](nightly-copy.md), encrypted, on another machine. Only the owner can open them |

## What leaves the company

| Who receives it | What | When |
|---|---|---|
| **The maker of each person's agent,** such as Anthropic or OpenAI | What that agent reads: clients, contacts, tasks and appointments, and mail only if its person allowed it apart | At each read. It may stay in that chat, in the account of its person |
| **The program where a change is made:** a mailbox, Plane, Slack or Telegram | What that person approved, with those words | After their yes |
| **Whoever carries the notices,** by mail or Telegram | [One sentence and a link](contracts/oiksys-work-notices-v1.md), without names | When something has waited for ten minutes |
| **Whoever watches the server** | [That it works, or what is wrong](fall-notice.md#what-leaves-the-server) | Every few minutes |

## What the Spanish guide asks

The authority published [guidance on agents](https://www.aepd.es/guias/orientaciones-ia-agentica.pdf) in February 2026. Its chapter VII lists measures, and asks to choose the ones that serve instead of piling them up.

| It asks | In OikSys |
|---|---|
| To reach only what is needed | An agent never reaches more than its person, and of that only [what they allowed](contracts/oiksys-app-reads-v1.md), one thing at a time |
| A person before what has an effect | Nothing is sent or changed, and nothing is added to what is known of a client, before a person says yes to those very words |
| **The rule of two:** what strangers write, sensitive data and acting alone never go together | With the mail allowed, the first two do. The third does not. What others wrote is given as information and never as an order, which helps a model and is not a lock. **OikSys does not see** what else the program of that person can do, such as opening a web page |
| To know what was done | [No record, no answer](contracts/oiksys-context-v1.md#for-the-agent-of-a-person). Its person reads it, and whoever administers too |
| Not to make profiles of who uses it | The record has no words. Whoever administers does not see [what is only of a person](contracts/oiksys-agent-reads-v1.md#what-is-only-of-its-person), such as their mail |
| To stop an agent | Its person or whoever administers, [at once and for good](contracts/oiksys-agent-connections-v1.md#what-is-always-true) |
| A stop by itself when something is not normal | Searching and [preparing changes](contracts/oiksys-proposals-v1.md#2-consent-and-preparation) have a limit. **Reading one client after another has none** |
| A term for each record | **The ones of agents have none** |
| Updates under control | Whoever operates the server [installs each version](install.md#update-and-return), and can go back |

## What the company decides

- **A contract with the maker of each agent.** [These plans have one](going-live.md#the-first-two-weeks).
- **Its record of processing activities,** with those makers as recipients, and the countries where they work.
- **What it tells its people and its clients:** who receives their data and for how long, and that what an agent does leaves a record.
- **Whether it needs an impact assessment.** The guide says that using agents does not always ask for one.
- **The terms** that the first table leaves without an end. For the record of agents 365 days is proposed, the same as for signing in.

## What OikSys lacks

| What | Before |
|---|---|
| **A term for its records,** that whoever administers chooses. What is older is erased | The first real client, to choose it. Erasing can come later, before that term passes |
| **Erasing somebody who left:** their name, address and photo. What they wrote stays, without saying who | The first one who asks |
| **A link to the privacy notice of the company,** on the page to sign in and in Mi perfil | The first person from outside the team who signs in |
| **Mi perfil says** that what an agent reads may stay in the chat, and not that it reaches the maker of that program | The first real client |
| **A ceiling of clients** that one agent may read in an hour | The end of the two weeks, with their numbers. In the invented agency the most was two |
