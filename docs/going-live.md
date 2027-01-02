# Will three people come back?

Block 6 of [the plan](plan.md#the-six-blocks). It waits for the memory of that server and for the owner's yes, and for no other block.

**Use the company's own server.** The owner signs in, saves an example and gets it back from a copy kept elsewhere. Only then decide whether to invite three people for two weeks. The people and the dates are open.

## Before turning it on

Choose a release from `main` and confirm that a backup has been restored. Ask someone independent to review the route in from outside once. While the server is empty, the [restore rehearsal](installation-rehearsal.md#recovery) can use invented data.

## Prepare the installation

- **Owner.** Authorize the installation and decide who operates the server and who can reach it. Check access to the server and the original inbox even without your phone. Reuse existing connectivity, mail, off-site storage and monitoring where possible. Approve any new costs separately.
- **Operator.** Set aside a dedicated Linux x86-64 environment with the [installer prerequisites](install.md), **four processors**, 4 GB of memory and 10 GB of free disk to start, plus room for data, updates and copies. Check its actual limits and leave room for the host and other work. Take a copy before making changes.
- **Together.** Choose private or public access. Keep server administration private in both cases.

**If the company needs to rent**, the same checks apply. On 29 December 2026 [OVHcloud VPS-1](https://eu.api.ovh.com/1.0/order/catalog/public/vps?ovhSubsidiary=ES) cost €4.49 and separate [BX11 backup storage](https://www.hetzner.com/storage/storage-box/bx11/) €3.20 per month before tax. Check local rates, recovery costs and renewal terms.

## How people get in

**Proposed private route for the owner, then three people.** On a machine already in a private Tailscale network, use [Serve](https://tailscale.com/docs/features/tailscale-serve) with its existing `.ts.net` name and two HTTPS ports, one for the portal and one for sign-in. Tailscale handles the name and certificate without separate DNS setup. The certificate's [public record](https://tailscale.com/docs/how-to/set-up-https-certificates) includes the machine name. Leave public sharing (Funnel) off. Allow only the owner at first, then grant the group just those two ports.

**A company pays for that network.** On 1 January 2027 Tailscale's [free plan](https://tailscale.com/pricing) is «only suitable for non-commercial use», and the next one costs $8 per person and month: $32 for the owner and three people. The owner approves it before anybody is invited. The public route below has no such cost.

**[Install privately](install.md#private-access-through-tailscale-serve)** with the two addresses including their ports. Omit `--lab` so invitations and recovery use the [production relay](../deploy/server/iam/relay.py) with authentication and STARTTLS. Check loopback bindings after maintenance. If Serve and Docker run in different environments, provide [local forwarding](https://tailscale.com/docs/reference/tailscale-cli/serve) between them.

- **Sessions.** [Cookies cross ports](https://www.rfc-editor.org/rfc/rfc6265.html#section-8.5) within a browser even when their names differ. Share the name only with trusted services. Behind Serve, OikSys omits [`Strict-Transport-Security`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Strict-Transport-Security) because it affects the entire host. [DNS-01](https://letsencrypt.org/docs/challenge-types/#dns-01-challenge) is an option later for certificates under the company's own domain.
- **Sign-in.** The [limit](../deploy/server/iam/configure.py) of ten password submissions per 60 seconds includes successes and is of [each device](install.md#private-access-through-tailscale-serve), counted by address, so nobody uses up the one of the others. All together have a ceiling of sixty: six addresses reach it, which three devices with IPv4 and IPv6 have.

**Public alternative available today.** The [standard installation](install.md#install) needs separate names for the portal and sign-in, with IPv4 A records only. Forward TCP 80 and 443 from the public address to Caddy, which renews the certificates. Anyone online can reach sign-in.

## From yes to the first person

**If the company has existing data, recover it before installing OikSys.** Keep the original backups intact. The operator restores the databases and matching files in isolation with no network access. The owner checks record counts and opens a recent piece of work with its attachments. Resolve discrepancies now, while new writes cannot obscure what was missing from the backup. Importing the recovered data into an application is a separate step.

1. **Operator.** Verify the sender on a mail relay with authentication and encryption. Turn off link and open tracking. Send a harmless link first. Check that the button and text lead straight to the original address. The owner enters secrets privately.
2. **Operator.** Install OikSys from the chosen release. Check both addresses from outside the office. For private access, also check that a device outside the group cannot get in. Add applications later. For Plane, use the release published by its authors. Keep the [agent connector](install.md#the-door-for-agents) closed on the two-port setup. Add its third private port or public name only if the owner permits the provider to see the answers. Leave **Agentes → Editar** off.
3. **Owner.** Open the [latest invitation](install.md#first-account-and-invitations) on the phone you will use, and accept when it asks for the face, the fingerprint or the PIN. If it cannot, use a password and a code app. That opens the portal. Sessions last eight hours. With no other administrator, [recovery](install.md#lost-phone-or-password) depends on the operator and the original inbox.
4. **Owner.** Create **La oficina**. Give yourself [client access and permission to read, write and confirm](contracts/oiksys-context-v1.md#who-may) there. Save and confirm an invented answer. When the trial ends well, the other clients and people come in [from a list](install.md#fill-the-company-from-a-list).
5. **Together.** Set up an [encrypted nightly copy](nightly-copy.md) off site with protected snapshots. Keep the private key in the owner's password manager and on paper elsewhere. Check [outage and recovery notices](fall-notice.md#turn-it-on) from an independent machine. After the first night, open the copy with each saved key and [restore](nightly-copy.md#when-the-server-burns) on an empty, isolated system with outgoing mail blocked. Sign in there and read the answer. Stop if any check fails.

In a [two-core lab with 4 GB](https://github.com/JorgeMP-3/oiksys/pull/170), installation with the connector took 17 minutes and peaked at 2.61 GiB. Images, build cache and data took about 6 GB. Backup and an update with no code or dependency changes took eight minutes together. That run did not cover concurrent users, public certificates or real mail.

**Twenty people at once need four processors.** Measured on 2 January 2027 in a copy of the invented agency, with each person opening a page every six seconds or so:

| Processors | Half of the pages | 95 of 100 | Parts of a page that did not come |
|---|---|---|---|
| 8 | 0.6 s | 1.3 s | None |
| **4** | **1.2 s** | **2.5 s** | None |
| 3 | 3.4 s | 5 s | None |
| 2 | 11 s | 14 s | One in eight |

With two, and a page every half minute for each person, half of them came in 1.8 s and 95 of 100 in 6.3 s. OikSys took less than 2 GB of memory with the twenty inside, without Plane. So what runs short first is the processor, and most of it goes to the database and the portal.

**The whole day was rehearsed on 31 December 2026,** from an empty server, by two agents that had only the page of that day. The second got to a restored copy without asking: about 25 minutes of attention and 40 of waiting. OikSys with Citas, Campañas and Tareas, and Plane beside it, took 2.7 GB at most, with three people working. Real mail, a real private network and a real fingerprint were not tried.

## If the power goes

Give the server a few minutes. The portal and agent connector restart on their own. Unexpired sessions still work. [Outage emails](fall-notice.md#when-each-mail-arrives) say **DOWN** after a long stop, then **UP**.

Check **Inicio** before asking again. Approved changes can still go through. If a [private page](contracts/oiksys-private-pages-v1.md#through-the-same-mcp) was being built, ask the agent to retry the saved change.

If the [nightly copy](nightly-copy.md#what-happens-every-night) was interrupted, check `sudo deploy/server/oiksys status`. The last good copy stays. The next is due the following night.

## The first two weeks

**Once the owner approves the people and dates**, each person privately drafts three answers to recurring office questions. Exclude client data, personal details and secrets. Wait for all nine. Remove the sample, explain **Ayuda** and the totals in the [Friday mail](weekly-count.md), then enable it. Invite the three as **Equipo**. Grant each the same four permissions only for **La oficina**. Help with the first sign-in and answer problems within one working day.

**Each one connects an agent with an account of their own.** A connection made from the web of Claude [belongs to that account](https://support.claude.com/en/articles/11175166-custom-connectors) and not to the computer, so whoever shares it could read as the person who connected it. Its [terms](https://www.anthropic.com/legal/consumer-terms) do not allow sharing the access either. The file and the command that the portal gives stay on one computer, and on 1 January 2027 [every plan of Claude](https://claude.com/pricing), the free one too, can install that file.

**Before an agent reads anything of a real client, each person needs a seat in a plan for companies.** The maker of the agent then handles that data for the company, and the [European regulation](https://www.boe.es/doue/2016/119/L00001-00088.pdf) asks for a contract, in its article 28. Read on 2 January 2027:

- **[Claude Team](https://claude.com/pricing)** carries the contract [in its terms](https://www.anthropic.com/legal/commercial-terms) and does not train on what it reads. From two people, $25 a month each, or $20 by the year.
- **[ChatGPT Business](https://openai.com/business/chatgpt-pricing/),** with Codex, offers [its own](https://openai.com/policies/data-processing-addendum/) and [does not train on it](https://openai.com/enterprise-privacy/) unless somebody says so. €26 a month each, or €21 by the year.
- **The personal plans** of both may train on the chats unless the person turns it off, and no such contract was found for them.

These two weeks leave client data out, so any plan will do. In February 2026 the Spanish authority published [guidance on agents](https://www.aepd.es/guias/orientaciones-ia-agentica.pdf). Whoever advises the company on data protection reads it before the first real client, with [what OikSys keeps, for how long and who receives it](data-protection.md).

- **Week one.** Each writes and confirms their three answers in **Clientes → La oficina → Lo que sabemos**, finds a colleague's answer unaided and corrects stale advice. One explains how to order supplies and another finds the deadline. If the connector is open and approved, compare the answer from an agent.
- **Week two.** Give no reminders. Let people decide when they need an answer.

**After work both Fridays**, ask each person privately what they found unaided and when, what they still had to ask and what stopped them. Count a specific visit or agent lookup before the interview as a return. A find means using someone else's answer unaided. Separate sign-in failures from lack of interest. Keep totals only. Missing replies are unknown. The mail misses page reads and agent-only visitors.

**Continue to the next [Core](core.md#the-order) step** if all nine answers were confirmed by the first Friday and all three return unprompted and find an answer in week two. With at least two returns but a missed target, fix the obstacle and repeat once. Otherwise end the trial. Preserve useful answers, turn off the weekly mail and withdraw trial access. The owner decides what stays in use. Keep protecting retained data.

**Wrong access or missing work?** The operator stops the portal immediately with `sudo deploy/server/oiksys stop`. [Roll back](install.md#update-and-return) once for a bad update. Restoring loses changes since the last good copy. Reapply later access removals before reopening.
