# One skill for the agents of three providers

Trial of 28 December 2026, for step 3 of [the Core](core.md#the-order). Invented data, one machine, few runs: it says whether a skill arrives, not which agent is better.

**Yes, as the answer of a tool, with one sentence of instructions. Not yet through the official extension:** none of the three programs loaded it here.

A *skill* is a text with the steps of a job. *MCP* is how agents connect to OikSys. The *extension* is the official way to serve skills through MCP. *Instructions* are the short text that a server gives an agent when it connects.

## What happened

Claude Code 2.1.358, Codex 0.180.0 and Antigravity 1.6.4. We asked for a message to claim an unpaid invoice, without naming the skill. Then the skill changed to version 2, and we asked for another client in the same conversation. Each version has its own claim code, so the message shows which one was used.

| Way | Claude Code | Codex | Antigravity |
|---|---|---|---|
| **Extension** | Not loaded. Its log: on Team and Enterprise plans «only if managed settings turn them on» | Not loaded, it never asked for the list | Not loaded, it never asked for the list |
| **Tool, no instructions** | Used in 2 of 3 conversations | Used in 0 of 2 | Used in 1 of 1 |
| **Tool and instructions** | Used in 2 of 2 | Used in 4 of 4 | Used in 1 of 1 |
| **Version 2 after the change** | Yes, whenever it used the tool | Yes, with instructions | Yes |

- **Why the instructions matter.** Codex shows its model only the name of the server, not what its tools are for. We asked it, and it said so. Claude Code also loads tool descriptions late ([its guide](https://code.claude.com/docs/en/mcp)).
- **What was enough:** «This company has its own way of doing each job. Before you do or write anything for it, call get_company_skill. Read it again for each new job, because the steps change.»
- **Files of the skill as plain MCP resources,** named in the instructions: Claude Code read them, Codex did not. Without «read it again», Claude Code kept using version 1. With it, it read version 2. Antigravity was not tried.
- **Our extension server is right.** The official client (2.4.0, in a container) listed the skill, verified both files, and refused the old copy after the change.

**Text loaded.** On connecting: 169 characters of instructions, and 0.8 KB of tool description, which Claude Code and Codex leave for later. For each job: 1.2 KB, the steps and one template. It is loaded again for each job, and that is what brings the new version. The extension could not be measured inside an agent.

## What OikSys should do first

**The tool, with that sentence at the start of the instructions of the connector.** The connector already sends about 2,000 characters of them (`mcp/plane_mcp/mcp_server.py:51`), and Claude Code cuts at 4,096.

- Return the steps and their templates in one answer, with the version. In two calls, a change in between mixes two versions.
- Keep each skill in the store as `SKILL.md` and its files, the format of the extension. Adding the extension later is then three more methods over the same store. The list below says that the Python library, which the connector uses, has it written but not released.
- Record each reading with its version: the server sees them all.

**What would change this:**

- **Two of the three programs load the extension.** Claude Code turns it on by default for Team plans on 21 January 2027, so repeat the trial then. Codex has it «planned» and Antigravity «requested» ([list](https://github.com/modelcontextprotocol/ext-skills/blob/main/docs/implementations.md)).
- **Skills need scripts or many files,** or proof that nobody altered them. The extension gives a digest of each file, and the tool does not.
- **Agents stop calling the tool** when it sits among the dozens of the connector. Here it was alone.

Even then the tool stays: the guide of Claude Code says that the extension does not work in `claude -p` or its SDK, which is how an agent of the company (step 5) could run. It also says that a person may have to approve each new version.

## Seen and supposed

- **Seen:** the table, the sizes, the log and the check with the official client. Calls and sizes are in `experiments/skills-mcp/results.tsv`.
- **Read, not tried:** dates, plans and limits of each program, from the pages linked here.
- **Supposed:** that it holds with the real connector, over HTTP, with sign-in and many tools, and with other models. Claude Code ran with Sonnet 5.6, the others with their default.
- **Not tried:** a new skill published while a session is open, and two skills that look alike.

## Repeat it

`experiments/skills-mcp/try.sh codex tool NAME`, with `claude` or `agy`, and `extension`. `TRIAL_INSTRUCTIONS=short` adds the sentence. It uses the sign-in of each program and gives it a configuration for that run only. `check-extension.mjs` is the check with the official client. In Claude Code the extension needs an open terminal session, by hand.
