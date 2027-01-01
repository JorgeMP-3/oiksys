# Tools from GitHub

**Block 5 of [the plan](plan.md#the-six-blocks) goes on from here.** On 30 December 2026 two invented people changed the same tool, and the second lost the work of the first without a warning. The [two-author walkthrough](../devkit/publishing.md#change-a-published-tool) covers the fix, conflicting changes, returned deliveries and restoring an earlier publication. The real organisation still needs a trial with two writers, GitHub login attribution, atomic tag pushes, the read-only collector and an administrator publishing the combined result. Whoever runs the server can [turn all of it off again](install.md#turn-them-off-and-on-again).

A plan of 29 December 2026. **All six parts are built, against a stand-in for GitHub:** [what it promises](contracts/oiksys-handed-in-v1.md), [what the kit does](../devkit/publishing.md) and [how to try it](../deploy/example/README.md#hand-in-a-tool). Nobody has tried them with the real one. [Parts 3 and 4](install.md#tools-handed-in-by-the-team) run on an installed company with invented data. The owner asked for it that day: what people make with their agent goes to the company's organisation in GitHub, and OikSys takes it from there. It is only for **tools that read**.

**Each tool is a private repository. The person never sees Git: their agent saves and hands in. In the portal, whoever administers tries, publishes and withdraws.**

## The story

1. Nora tells her agent: «Entrégala». The kit checks the tool, creates its repository the first time, and uploads it as version 0.1.0.
2. Within five minutes Olga, who administers, has it in Inicio: what it does, what it reads, and who it is for.
3. Olga opens it three times, from there: as two invented people with different clients, and as herself, with what the portal really answers. The invented people, Vera and Leo, only get invented data, also in a company with real clients. In the trial of 29 December only that last one would have shown the blank page.
4. She presses «Publicar para Paid Media», which publishes and gives the permission. Or «Devolver», and Nora reads why in Inicio.
5. Ana, of Paid Media, opens it from her menu, and sees her clients only.
6. Nora asks for a change. Version 0.2.0 goes the same way. Ana keeps 0.1.0 until Olga publishes, and then the new one with the same permission. If it is for other roles, the page says first who stops having it and who begins.
7. Olga withdraws it, and Ana no longer has it. Nothing is deleted: published again, it comes back with the permissions it had.

## What the person's agent needs

- **An account of GitHub in the organisation.** Once, the person makes it, accepts [the invitation](https://docs.github.com/en/organizations/managing-membership-in-your-organization/inviting-users-to-join-your-organization) within seven days, and signs in from the browser. Members [can create repositories](https://docs.github.com/en/organizations/managing-peoples-access-to-your-organization-with-roles/roles-in-an-organization) unless the owner forbids it.
- **The kit does the rest:** `guardar` keeps a copy at any time, on a branch of its own that no version descends from, and `proponer` hands in a version. Both create the private repository if there is none.
- **Without an account,** they send the file that `proponer` leaves to a colleague who has one. The colleague's agent asks them who sent it and runs nothing of it. The history shows the requester from the proposal, the colleague who submitted it, the person responsible from the manifest and the person who published it. Only the publisher is authenticated by the portal.

## How OikSys reads it

- **With an application of GitHub that belongs to the company and only reads** (`Contents: read`). It [is not tied to a person and takes no seat](https://docs.github.com/en/apps/creating-github-apps/about-creating-github-apps/deciding-when-to-build-a-github-app), and its passes [last an hour](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app). A person's token is less work, but stops when they leave. It is enough for the first slice, and goes on working.
- **Its key never enters the portal.** The portal has no way out to the internet. The *collector* holds the key and reaches only `api.github.com`. It keeps the versions that can be tried. The separate publisher writes the published copies. An owner connects the application [from Administración](contracts/oiksys-handed-in-v1.md#connecting-github). Whoever prefers a token runs `oiksys tools` with the organisation name, and again to change it.
- **It asks, because GitHub cannot call a private network.** Every five minutes, and with «Mirar ahora». GitHub [prefers calls, and does not count a question whose answer has not changed](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api). Without GitHub, what is published goes on working.
- **It sees every repository it is given.** With «all», new tools appear by themselves, and so would anything else in that organisation. Hence the first question at the end.

## Which version is published

- **A version is a tag, `v0.1.0`.** A tag can be moved, so the collector writes down the exact commit, downloads its files once, runs none of them, and keeps that copy with its SHA-256.
- **What is tried and what is published are that same copy.** The button carries its SHA-256, so nobody copies it, and a version that arrives meanwhile is not published by mistake. The same number with other files is refused.
- **A tool is tied to the number that GitHub gives its repository.** Another repository with the same name cannot replace it.
- **The kit builds the page** and hands it in with the source in one commit.
- **An installed server [builds the same version again](contracts/oiksys-handed-in-v1.md#rebuilding-on-an-installed-server)** in isolation, using the release's instructions. It refuses a different page before anyone can try or publish it.
- **Read the code too.** [In some browsers a tool made to do harm can still take data out](contracts/oiksys-caja-v1.md#known-limit). The example company still relies on the author's build.

## What is never in the repository

Keys, and data of clients. The kit uploads only the files a tool is made of, and stops at a key, a `.env` or the address of a personal folder. It would also stop at spreadsheets, databases, e-mails and telephone numbers. **It cannot recognise the name of a client,** so the agent shows the list of files and asks. An agent that uses Git by itself skips all this. The collector refuses that version, but by then it is up, and [taking it out of the history is hard](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository). A key is changed at once.

GitHub does not cover it for free. Its own barrier [for each user](https://docs.github.com/en/code-security/secret-scanning/introduction/about-push-protection) is only for public repositories, and a company cannot [make its members create only private ones](https://docs.github.com/en/organizations/managing-organization-settings/restricting-repository-creation-in-your-organization) without the Enterprise plan. The collector refuses a public one and tells whoever administers.

## A Git of our own, later

The join is one file of the collector with three questions: which repositories there are, which versions, and the files of one commit. In the kit it is one address in `installation.json`. Nothing else knows the word GitHub.

## The first slice: 8 hours

**The owner makes a tool with their own agent and says «entrégala». In the example company they press «Mirar ahora», open it, publish it for Paid Media, and enter as Ana, who has it. They change it, and it arrives again.**

| Hours | What | Where |
|---|---|---|
| 2 | `proponer` creates the repository, uploads the tool with its built page and marks the version | `devkit/bin/` |
| 2.5 | The collector, inside the example company, with a token that ends | `deploy/herramientas/` |
| 2 | The page of what has been handed in: open as oneself, publish with its permission, update | `src/`, `public/_frame/` |
| 1.5 | Trying it with the real GitHub, and the review | |

It comes after «Four faults of the kit», which touches the same files. Left out: «Te toca», the two invented people, «Devolver», withdrawing from the page, and installed servers.

**Then, about four hours each, in this order:**

| | Part | Ends when |
|---|---|---|
| 2, built on 30 December | **Handing in, whole:** «Te toca», the two invented people, «Devolver» and «Retirar» | The story above, all of it, in the example company |
| 3 | **[The collector on an installed server](install.md#tools-handed-in-by-the-team)** with its secret and its way out | A restored copy and an update keep the tools and their permissions |
| 4 | **Building again and comparing** | A page changed by hand is refused |
| 5, built on 30 December | **[Connecting GitHub from Administración](contracts/oiksys-handed-in-v1.md#connecting-github),** [with a link that has the permissions already filled in](https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest) | An owner does it without a terminal |
| 6, built on 30 December | **[The person's first day](../devkit/publishing.md#save-work-in-progress):** account, `guardar`, and handing in without an account | Somebody who has never used GitHub hands in a tool |

**28 hours in all.** Parts 3 and 4 come before any real client data.

## What is supposed

The hours are estimates. The ordinary kit gave identical files in the server rehearsal. We also assume the email address in a tool reaches Nora. It proves nothing about her identity and never gives permissions.

## What only the owner decides

| Question | Recommended |
|---|---|
| **An organisation only for tools,** or the one the company has? | **One only for tools.** The key would read everything in the other, or each new tool would have to be added by hand. [It is free](https://docs.github.com/en/get-started/learning-about-github/githubs-plans), with private repositories |
| **For the first slice:** may an organisation be created to try it, with invented tools? | **Yes.** Besides it, an account that can create repositories in it, and a token that only reads the contents of that organisation and ends in 30 days |
| May a tool be published before part 4, with the build of whoever made it? | **Yes, with invented data only** |
| Does everybody who makes tools get an account of GitHub? | **Yes,** and the file for whoever does not want one |
