# Plane in Inicio · decision for 28 December 2026

**The owner accepted steps 1, 2 and 3 on 28 December 2026,** with invented tasks and one personal key per person. Step 4 was built by 30 December, with invented tasks too: [an agent proposes, and its person says yes](agents-read-applications.md#version-2--16-more-hours). Hosting and live use are asked apart.

Use Plane Community as published. Keep the task connection in an optional
application so a company without Plane can still sign in, use Inicio and
connect agents. [Core](core.md) owns identity and permissions. The
[client access fix](plan.md) must land before live use. Until then use
invented tasks only.

## Four phone checks, in order

Estimates include focused tests and review. Each assignment is about four
hours. Stop after any row. The first assumes an available host and the
existing Inicio task list.

| Step | What to try from the phone | Assignments |
| --- | --- | --- |
| 1. My tasks | Link one person and one private project. See only my open tasks in Inicio, tap one to open it in Plane and sign in there if needed. A second person with no grant sees nothing from the project. | 4 — install and restore, personal connection, permission and project mapping, list and phone check |
| 2. Finish | Mark a task done, refresh and see the task gone. Check my name and the completed state in Plane. A reader cannot finish it. | 2 — guarded update and history, button and failure tests |
| 3. Hand over | For a task assigned only to me, select a permitted teammate and confirm. It leaves my list and appears in theirs. Check the author in Plane. | 2 — eligible people and reassignment, two-person phone test |
| 4. My agent | Ask my connected agent for my tasks, then confirm a handover or completion. Check the same lists and history. Revoke access and try again on the same connection. | 2 — connect the three actions, verify consent, attribution and revocation |

**10 assignments, about 40 hours total.** Assumes the agent connection and
new interface are available. The largest uncertainty is the cost of reading
large projects. Page through allowed projects, filter by personal Plane ID
and completed state locally, cap requests and show incomplete or unavailable
results explicitly. Measure with a representative invented backlog before
widening the pilot.

## Whose name appears in Plane?

A company key would let an administrator connect once. Every change would
bear the service user's name. OikSys alone would identify the human.
Removing a person would block the portal path but leave the key active.
Rotate it for everyone if exposed and remove any direct Plane access too.

**Choose personal keys.** Each person needs Plane membership and creates a
key there once per rotation. Accept it over a protected connection, verify
the account against the linked identity and workspace, encrypt it server-side
and never pass it to the agent. Plane attributes the change to that person.
Record person, agent if any, task and outcome in OikSys. On departure revoke
the connection and grants, erase the stored key, revoke it in Plane and
remove membership. Portal revocation alone leaves direct access possible.

For both buttons and agents, check current identity, client, project and
action before each operation, plus agent consent where relevant. Deny on
missing answers. Verify the task still belongs there, the target can read
the client and belongs to the project, and the completed state is unambiguous.
Allow only the intended field. On conflict or timeout reload before retrying.

## Evidence and limits

- **Read.** [#94, report 1](https://github.com/JorgeMP-3/oiksys/issues/94/artifacts/1)
  matched about 66 of 142 connector actions by route on 1.5.3. Request
  bodies were unchecked. On branch base `0eb35914`,
  `public/_frame/v1/home-model.js:84–100` offers only open in Plane.
  [The example](not-included.md) (line 8) simulates Plane.
- **Run on 26 December.** [#90, report 10](https://github.com/JorgeMP-3/oiksys/issues/90/artifacts/10)
  verified list, detail and update via the connector on stock 1.5.1.
  The list ignored the assignee filter. A cached grant still allowed a
  write after withdrawal. Both reads and writes failed after 16 seconds
  (`docs/contracts/oiksys-permisos-v1.md:196` allows 15 seconds).
  Require fresh checks here.
- **Run on 28 December.** In an isolated guest, adapted
  `0d087f46:trial/run.py` with a disposable Node caller, two invented
  members of one private project, personal keys and a stock 1.5.1 worker.
  `python3 -B trial/run.py pass` checked live OikSys Plane grants for the
  project, mapped the filtered API results to Inicio's `taskRows` and
  changed one task. Open rows for A/B went **1/0 → 0/1 after A handed
  it over → 0/0 after B finished it**. Read-back confirmed each editor.
  `docker exec -i api python manage.py shell` showed A on assignment
  changes and B on state in `IssueActivity`. Removing B's read grant
  blocked the next list and reopen through the caller. The task stayed done.
  Identity and key setup were fixtures. No installed adapter, actual
  phone, sign-in or agent handover was tested.

## Operating proposal and owner decisions

Use [1.5.1](https://github.com/makeplane/plane/releases/tag/v1.5.1)
(25 November). The [next releases](https://github.com/makeplane/plane/releases)
on 15 and 21 December are under 14 days old. Pin images by digest. Review
eligible fixes weekly, restore a copy in isolation, migrate and repeat the
phone checks before upgrading. Keep the prior images and matching snapshot.

Budget a separate private host to keep Plane workloads and outages away
from sign-in. Start with 2 cores, 8 GB RAM and 40 GB SSD for a small pilot
without imported files. These are estimates based partly on the
[vendor's commercial guidance](https://developers.plane.so/self-hosting/methods/docker-compose).
Monitor memory and disk growth. Use HTTPS, persistent PostgreSQL and file
storage. Back up database, objects and configuration together nightly,
encrypted off-host, retain 14 days and test recovery before use and monthly.
Allow up to one day of loss.

**Still for the owner:** the team and project of the pilot, the hosting cost, the
recovery target, and when to enable live use. Defer other actions, shared
assignments, approval previews and single sign-on into Plane. Plane is the intended
replacement. Keep ClickUp available. Moving its tasks and 50 GB of attachments comes later.
