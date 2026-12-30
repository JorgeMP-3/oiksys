# Open points

What is known to be missing or in need of proof, by subject. It comes from the plan of 25 December 2026, and is a reference: **[the plan](plan.md) says what is done now and in which order.** A point is taken from here when its turn comes, and leaves this page when it is solved.

[First installation](#the-first-installation) · [Applications](#applications-and-integrations) · [Upkeep](#upkeep) · [Publication](#before-publication)

## The first installation

The [rehearsal](installation-rehearsal.md) covered installation with invented accounts, second factors, invitations, physical restore, update and rollback. It used a local inbox and a lab certificate. Administration cannot disable or unlink the owner. A host operator can [recover the original account](install.md) and resume an interrupted recovery ([PR 58](https://github.com/JorgeMP-3/oiksys/pull/58)). Real mail, public certificates and daily use remain to be demonstrated.

### Before activation

**Installer safeguards.** [PR 68](https://github.com/JorgeMP-3/oiksys/pull/68) checks cold copies at creation and restore, frees the destination after failed startup, resumes interrupted setup, limits password attempts by source address and switches mail settings and the password together. Unopened invitation and recovery links keep working after a service restart until used, replaced or expired.

The author tested the installer with temporary files and simulated interruptions, then backed up and upgraded a Docker lab with invented accounts. The [independent reviewer](https://github.com/JorgeMP-3/oiksys/pull/68#issuecomment-8080470583) checked address confirmation, three interrupted installations and 350 damaged archives. The review also found that Docker could group IPv6 clients under one address. The installer now publishes only IPv4.

Before activation, an operator who neither wrote nor reviewed these changes must demonstrate each correction on an installed lab server using the [guide](install.md), including opening invitation and recovery links after a restart. Record the evidence separately from automated test results. The reviewer assesses findings against [SECURITY.md](../SECURITY.md) and recommends any blockers. The owner decides which findings block activation. Resolve and retest those before requesting approval.

- Interrupt first setup and resume without losing state. Verify the owner's address before delivery. Interrupt a mail relay change and confirm that one complete configuration survives.
- Check that repeated sign-in failures are limited and visible to the operator, that replies do not disclose which accounts exist and that a stranger cannot lock out an account. Rehearse owner recovery and revocation for a departing user.
- Reject incomplete backups at creation and restore. Check interruption cleanup, retry a failed restore on an empty destination, and verify data, access and rollback from the previous release. Refresh the guide's illustrations when screens change.
- **Restore outgoing events with the complete cold archive.** Save the paused reader's cursor with it. If the reader advanced after backup, reconcile it with the restored registry before resuming. A newer cursor can silently skip events. The [supported restore](install.md#back-up-and-restore) preserves the PostgreSQL cluster identity and transaction numbers. The event checkpoint rejects a logical restore to a different cluster. Reapply access removals made after backup.

### Access decisions

The installer records one owner in `owners`. The portal accepts several. [Account recovery](install.md) restores the original owner's access after losing a phone. There is no command to appoint a successor if that person leaves the company. Decide how to transfer ownership before that happens.

What is [known of a client](contracts/oiksys-context-v1.md) leaves two small points from its [review](https://github.com/JorgeMP-3/oiksys/pull/138#issuecomment-8160011064):

- **The time of a 404** tells a client that is hidden from one that is archived or does not exist, by a few milliseconds. Whoever once had the client could learn that it is still active.
- **An old permission of an installed application called `context`** would open the texts. The release before admits that name and keeps the permissions of applications that are gone. None is known.

**A person who is in OikSys and in Plane has two permissions,** one for each identifier. Taking a client away from the first leaves the second, and a session that is only of Plane [goes on reading that client](https://github.com/JorgeMP-3/oiksys/pull/354#issuecomment-8216718077). It needs an installation whose people sign in with Plane (`installation.plane` in `site.json`), which the installer does not make, and none is in use. Before there is one, taking something away has to reach both identifiers. Until then, take it away from both.

**Where the yes to an action goes** is not said, and planning [One action](core.md#the-order) has to decide it: in the Core a request is a question that somebody answers, in [the example](idea.md#one-example-from-beginning-to-end) it is also the yes of Marta to a change, and rule 9 puts that yes in the portal.

A [full application's page](one-file-per-module.md) runs on the portal's origin and can act with the visitor's session. Manifest permissions limit its server. Until separate origins are available, restrict installation to code trusted as much as the portal. Review each release and verify that the proxy strips cookies and authorisation headers before forwarding requests to modules.

### During a trial

After approval, a human operator checks both public HTTPS addresses and delivers a real invitation. Leave optional services disconnected. Verify access as an owner, a restricted user and a guest, then verify removal. At two weeks, record which tasks people finished, what forced them outside the portal and whether to continue. Seek an independent external security review before using client data.

Before enabling optional features, check the [access rules](capability-authorization.md) for personal tokens, tools and Webs. **Anyone with a published Webs address can open it.** Client membership limits discovery in the portal. A session write checks the person at the start, so signing out in flight can still allow that write to finish. Keep private material out of public previews.

## Applications and integrations

**The owner decides what comes from the archive.** The monthly plan still groups offers by car make and model. The product proposal would leave Recepción, Tableros and the old CRM in the archive, connect the company's existing sales system and keep the monthly plan in the installation that needs it. Preserve campaign notes and their access rules before retiring boards. Advertising would be optional. A shared autonomous agent would wait. Keep existing capabilities until the owner decides what to change.

The [examples](not-included.md) simulate services. For scale, the archive held 14 files for Incidencias, 44 for Recepción, 52 for Events, 69 for Agents, 152 for CRM and 1,027 for Anuncios. File counts do not estimate migration time. Check for an existing free solution before committing to a port. The [connector](../mcp/README.md) offers tools according to installed services and takes CRM providers and their rules from each installation. It assumes no particular industry. An installed tool bundle does not supply a full module's server or database.

| If selected | What still needs integration and proof |
|---|---|
| Plane | Its additional routes, real sign-in, the responses and errors used by Estudio, and the proxy for module requests |
| Events and the team directory | Verify event delivery through the proxy (authorised sender, POST only, 16 KiB limit, no cookie). Check access to ad notice settings and state (Jev) and Plane directory and removal operations |
| Incidencias | On the external module's own page, verify safe rendering of reports, session expiry and revoked access against the real service |
| Anuncios | In the external application, verify search links to clients, names without email addresses and a usable ad wall at 360 px |
| CRM or another sales service | Compare the frame's simulated CRM responses with each provider's live API and test the external application's access checks |
| Other services | Personal mail, WhatsApp, a gateway, full tool backends and independent agent identities each need a separate decision and tests |

**A page of an application that loses its script stays empty and says nothing,** until somebody loads it again. It happens when a phone changes network at that moment, or when the application takes more than 4.5 seconds to check the permission of its own script and answers 503. Seen in Citas while preparing [the trial of an installation](https://github.com/JorgeMP-3/oiksys/pull/128). Correct it once, for the page of every application.

Integrate Events before applications that depend on it. Give each selected application its own change and tests. The [manifest recipe](one-file-per-module.md) covers new names. The [validator](../devkit/modules/application.mjs) reserves built-ins including `crm`, `anuncios`, `issues`, `reception`, `agente` and `agentes`. Keep the existing entry or migrate the catalogue entry, routes and grants together. Preserve permission keys and identity audiences. Test that another module cannot claim them and that the link back to Inicio works if the shared bar fails. Before anybody turns on [the service that copies ClickUp into Plane](../mcp/plane_mcp/clickup_core/sync.py), review it: it chooses the destination by the name of the project, which whoever manages the project can change.

## Upkeep

**Good first tasks** are tightening error matchers and evaluating existing linters.

- **Keep the code in English.** [The language test](../tests/english.test.mjs) checks new code and records exceptions. Change the shared event envelope (`modulos/eventos/eventos/sobre.py`) together with its copies in Anuncios and CRM. Their tests require byte-for-byte equality. Keep Spanish screen copy in string files and preserve contract identifiers and applied migrations.
- **Retire obsolete settings.** [Configuration](../src/config.mjs) validates 18 binary switches and two modes that also accept `sombra`. The [renamed settings](../src/settings.mjs) use `OIKSYS_…`. This is the last release accepting their `NEXO_…` aliases. The new name wins when both are set. Use the startup warnings to migrate installations. Keep separate [opt-ins](contracts/oiksys-caja-v1.md) for tools, full modules and writes, including human confirmation for team actions. A directory enables nothing by itself.
- **Use client IDs consistently.** [Permissions](contracts/oiksys-permisos-v1.md) and the [registry](contracts/oiksys-client-registry-v1.md) accept Plane project UUIDs outside `clientes`. Current and former projects identify the same client. Unlinked UUIDs match themselves or a wildcard. Migrate stored grants, connector and callers to `cl_…`, resolve unmapped grants explicitly and compare access before and after. Version both contracts before rejecting UUIDs.
- **Strengthen tests.** Require error matchers in `throws` and `rejects`, starting with identity, consent and permissions. Investigate load-sensitive search, connection closure after 413, 415 or 429 and the sign-in timeout. Exercise an older server against an upgraded database. Consider automatic runs in local containers.
- **Close the portal for less during a backup.** In three copies on 28 December it was closed for 73, 170 and about 180 seconds, and 53, 122 and about 124 of them went in opening again, nearly all waiting for the accounts service. Starting only the database, the portal and the proxy, it answered 13 seconds after everything had stopped. That was measured, not built.
  The price is about a minute more in which nobody can sign in, while whoever has a session goes on. What they would see is not checked. It changes `serve` in `deploy/server/oiksys`, which start, update and restore use too.
- **Simplify maintenance.** Split [server routes](../src/server.mjs) by area without changing responses. Choose existing JavaScript and Python linters and schedule broad formatting separately. Revisit the connector's single SQLite file only if more than one instance is needed. Keep the existing kit commands unless the owner chooses to maintain English aliases as well.

## Before publication

1. Confirm copyright holders for the product, kit, templates, shared UI and example. Keep the [licence split](../README.md#licence) in force. The shared UI remains AGPL even inside tools built from Apache-licensed templates. The suggestion to relicense it was never adopted.
2. Finish [packaging notices](../THIRD_PARTY_NOTICES.md). The connector already lists four helper projects including the Plane Python SDK. Its Python packages carry licence files. Include OikSys's own licence in the image and identify the source of `certifi`. Check the web bundles and built tools for UI, dependency and font notices. Verify the source download matches the running revision for team members and guests.
3. Every commit in the history reviewed on 25 December carried a personal author address. Earlier `AGENTS.md` named a company. Example data included real car makes, addresses outside reserved domains and an offer of uncertain origin. Consider a fresh repository with a single reviewed snapshot and project author address, keeping the old history private. Check the exact public history for secrets and personal data. Review issues, pull requests, branches and settings. Verify [private reporting](../SECURITY.md) works.
4. Ask the owner before publication. Copies cannot be recalled.
