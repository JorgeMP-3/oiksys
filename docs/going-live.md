# Will three people come back?

**Install on the company's own server first.** The owner signs in, saves an example and gets it back from a copy kept elsewhere. Only then decide whether to invite three people for two weeks. The people and the dates are open.

## Before turning it on

Choose a release from `main` and confirm that a backup has been restored. Ask someone independent to review the route in from outside once. While the server is empty, the [restore rehearsal](installation-rehearsal.md#recovery) can use invented data.

## Prepare the installation

- **Owner.** Authorize the installation and decide who operates the server and who can reach it. Check access to the server and the original inbox even without your phone. Reuse existing connectivity, mail, off-site storage and monitoring where possible. Approve any new costs separately.
- **Operator.** Set aside a dedicated Linux x86-64 environment with the [installer prerequisites](install.md), 4 GB of memory and 10 GB of free disk to start, plus room for data, updates and copies. Check its actual limits and leave room for the host and other work. Take a copy before making changes.
- **Together.** Choose how people get in. The [standard installation](install.md#install) needs two names under a domain the company controls, for the portal and sign-in. Use IPv4 A records only. Forward TCP 80 and 443 from the public address to Caddy, which renews the certificates. Anyone online can reach sign-in. Keep administration private.
- **For private access**, first provide private name resolution, trusted certificates that renew without a public web address and real mail delivery. The installer supports [Tailscale](tailnet-lab.md) only in a lab with a test inbox and invented accounts. Keep the service closed until the production setup works on the intended devices.

**If the company needs to rent**, the same checks apply. On 29 December 2026 [OVHcloud VPS-1](https://eu.api.ovh.com/1.0/order/catalog/public/vps?ovhSubsidiary=ES) cost €4.49 and separate [BX11 backup storage](https://www.hetzner.com/storage/storage-box/bx11/) €3.20 per month before tax. Check local rates, recovery costs and renewal terms.

## From yes to the first person

1. **Operator.** Verify the sender on a mail relay with authentication and encryption. Turn off link and open tracking. Send a harmless link first. Check that the button and text lead straight to the original address. The owner enters secrets privately.
2. **Operator.** Install the chosen release. Check each certificate from outside the office. Leave applications for later. If the owner permits a provider to see the answers, add a third name for the [agent connector](install.md#the-door-for-agents). Leave **Agentes → Editar** off.
3. **Owner.** Have a code app ready. Follow the [latest invitation](install.md#first-account-and-invitations) in one browser. Set a password and enter a code from the app. That opens the portal. Sessions last eight hours. With no other administrator, [recovery](install.md#lost-phone-or-password) depends on the operator and the original inbox.
4. **Owner.** Create **La oficina**. Give yourself [client access and permission to read, write and confirm](contracts/oiksys-context-v1.md#who-may) there. Save and confirm an invented answer.
5. **Together.** Set up an [encrypted nightly copy](nightly-copy.md) off site with protected snapshots. Keep the private key in the owner's password manager and on paper elsewhere. Check [outage and recovery notices](fall-notice.md#turn-it-on) from an independent machine. After the first night, open the copy with each saved key and [restore](nightly-copy.md#when-the-server-burns) on an empty, isolated system with outgoing mail blocked. Sign in there and read the answer. Stop if any check fails.

In a [two-core lab with 4 GB](https://github.com/JorgeMP-3/oiksys/pull/170), installation with the connector took 17 minutes and peaked at 2.61 GiB. Images, build cache and data took about 6 GB. Backup and an update with no code or dependency changes took eight minutes together. That run did not cover concurrent users, public certificates or real mail.

## The first two weeks

**Once the owner approves the people and dates**, each person privately drafts three answers to recurring office questions. Exclude client data, personal details and secrets. Wait for all nine. Remove the sample, explain **Ayuda** and the totals in the [Friday mail](weekly-count.md), then enable it. Invite the three as **Equipo**. Grant each the same four permissions only for **La oficina**. Help with the first sign-in and answer problems within one working day.

- **Week one.** Each writes and confirms their three answers in **Clientes → La oficina → Lo que sabemos**, finds a colleague's answer unaided and corrects stale advice. One explains how to order supplies and another finds the deadline. With approval, compare the answer from an agent.
- **Week two.** Give no reminders. Let people decide when they need an answer.

**After work both Fridays**, ask each person privately what they found unaided and when, what they still had to ask and what stopped them. Count a specific visit or agent lookup before the interview as a return. A find means using someone else's answer unaided. Separate sign-in failures from lack of interest. Keep totals only. Missing replies are unknown. The mail misses page reads and agent-only visitors.

**Continue to the next [Core](core.md#the-order) step** if all nine answers were confirmed by the first Friday and all three return unprompted and find an answer in week two. With at least two returns but a missed target, fix the obstacle and repeat once. Otherwise end the trial. Preserve useful answers, turn off the weekly mail and withdraw trial access. The owner decides what stays in use. Keep protecting retained data.

**Wrong access or missing work?** The operator stops the portal immediately with `sudo deploy/server/oiksys stop`. [Roll back](install.md#update-and-return) once for a bad update. Restoring loses changes since the last good copy. Reapply later access removals before reopening.
