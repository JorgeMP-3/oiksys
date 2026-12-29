# Will three people come back?

**One yes covers opening on 11 January 2027, two weeks, one possible extra week and shutdown. Limit €10 including tax.** Nothing ordered or live.

## What the three do

- **Before renting**, each privately sends the owner [three draft answers](https://github.com/JorgeMP-3/oiksys/blob/8b0ff02e3a9dc5e69e10e1ed455f4aaf39890671/docs/first-trial.md) to recurring office questions. Wait for nine. Exclude client data, personal details and secrets.
- **Week one.** Each writes and confirms their three in **Clientes → La oficina → Lo que sabemos**, finds another person’s answer unaided and corrects stale advice. Luis explains weekly ordering. Marta finds the cutoff. Sol checks with her agent too if its provider may see the answers.
- **Week two.** No reminders. After work each Friday ask each person privately “What did you find yourself, and when? What did you still need to ask? What stopped you?” Separate failed sign-ins from lack of interest.

Check three confirmed answers per author on the first Friday. Count a return when the person describes a visit or agent lookup that week before Friday’s questions. Count a find when they name someone else’s answer used unaided. Missing replies are unknown. Keep only totals. [Friday mail](weekly-count.md) misses page reads and agent-only visitors.

**Go on** with the [Core](core.md#the-order) if all nine are there and all three return unprompted and find an answer each in week two. With at least two returns but a missed target, fix the obstacle and repeat once. Otherwise stop. Close on 25 January, or 1 February after a retry.

## Shopping list

Monthly prices before tax, **29 December 2026**. [OVHcloud Spain catalogue](https://eu.api.ovh.com/1.0/order/catalog/public/vps?ovhSubsidiary=ES), `default` rates without commitment.

| Choice | Month |
|---|---:|
| [OVHcloud VPS-1](https://www.ovhcloud.com/es-es/vps/), France, Linux x86-64, IPv4, 2 virtual cores, 4 GB memory, 40 GB disk. [Lab](installation-rehearsal.md#resources) peaked at 1.92 GiB, with about 5.5 GB images and cache plus 134 MiB data. | €4.49 |
| Existing domain, Caddy renews [free certificates](https://letsencrypt.org/). [Mailjet Free](https://www.mailjet.com/pricing/) relays 200 emails/day. | €0 |
| [Hetzner BX11](https://www.hetzner.com/storage/storage-box/bx11/), Germany, 1 TB, fourteen encrypted copies and ten daily snapshots. | €3.20 |
| [Healthchecks.io](https://healthchecks.io/pricing/), three of 20 checks. Emails owner on outage (5–10 minutes), low disk or late copy. | €0 |

**€7.69 monthly, €9.30 assuming 21% VAT. About €9.40 with one restore** on [OVHcloud d2-8](https://www.ovhcloud.com/es-es/public-cloud/prices/) for two hours (€0.0372 plus €0.0027 for IPv4 per hour). Failed setup costs one VPS month plus storage at €0.0051/hour.

[Plane](plane-plan.md#operating-proposal-and-owner-decisions) needs an estimated 2 cores, 8 GB and 40 GB. Skip its separate VPS-2 (4 cores, 8 GB, 75 GB, €8.49), saving **€10.27/month with tax**. Skills, company agents, actions and moving applications out can wait.

## From yes to the first person

**The owner operates from their computer.** An offline assistant prepares commands from the guides with placeholders. The owner runs them in a separate private terminal, entering all secrets personally. No company data, output or access on the development machine.

Allow four hours per part including review. **Owner time to opening ≈ 115 minutes**, excluding waits. Stop on any failed check.

| One agent per part | Owner can try |
|---|---|
| A · People and B · Mail in parallel, separate checklists | Check nine drafts and a direct link |
| C · Install after both pass | Enter over mobile data and receive both alerts |
| D · Restore then open | Read yesterday’s answer and invite three |

1. **This week · 10 min.** Approve dates, spending and closure. Choose three names and inboxes, a domain and owner inbox for alerts and recovery. Collect drafts. Check access to mail and hosting without the phone.
2. **Before payment · 25 min.** [Authenticate](https://documentation.mailjet.com/hc/en-us/articles/360049641733-Authenticating-Domains-with-SPF-and-DKIM-A-Complete-Guide) a dedicated sending subdomain. Set Mailjet [opens and clicks](https://documentation.mailjet.com/hc/en-us/articles/51109335532571-Email-Tracking-Pixels-and-Consent-CNIL-and-Garante-Guidance) to Disabled on the sending key. Wait ten minutes. Email yourself a harmless link via encrypted SMTP on 587. Check received text and button point directly to the exact address, without tracking pixels. **Last free exit.**
3. **7 January · 25 min.** Buy both rentals without renewal. Point `portal`, `id`, `agents` at IPv4, A records only. Open 80/443. [Install](install.md#install) the reviewed release with sample branding, leaving **Agentes → Editar** off. Check certificates and invitation externally.
4. **Same day · 25 min.** Create La oficina. Grant yourself and Equipo [client access and context read, edit and confirm](contracts/oiksys-context-v1.md#who-may) there only. Save a sample. Make the [backup key](nightly-copy.md) locally. Keep it in a password manager and on paper elsewhere. Schedule 04:15 copies. Confirm [DOWN and UP](fall-notice.md#turn-it-on).
5. **8 January · 15 min.** Open last night’s copy locally with both stored copies of the key. [Restore](nightly-copy.md#when-the-server-burns) privately with mail blocked. Verify sign-in and sample. Delete temporary server and IP. Remove sample.
6. **11 January · 15 min.** Explain totals and Ayuda. Enable Friday mail. Invite three as Equipo, no administrators. Use the latest link in one browser and a fresh code.
7. **Fridays · 15 min each.** Ask the three questions. Answer problems within a working day.

**Sign-in** takes password and phone code every eight hours even during use. [Face or fingerprint](https://github.com/JorgeMP-3/oiksys/issues/106) is being built. Expiry and fallback codes still matter. Defer the [second owner](plan.md#next) during the trial. With server access and the original inbox, [recover](install.md#lost-phone-or-password) [replaced both factors](installation-rehearsal.md#account-recovery-and-sign-out). No cover during absence.

**Wrong access or missing work?** Run `sudo deploy/server/oiksys stop` immediately. [Roll back](install.md#update-and-return) once for a bad update. Restoring loses changes since the last good copy. Reapply removals before reopening.

**Close · 20 min.** Copy texts to a private team document and verify them. Disable weekly mail, backups and alerts. Stop the portal. Remove the three A records and sender records. Wait for cached records to expire before releasing the address. Revoke relay access, remove checks, delete backups and snapshots, cancel both rentals and verify billing stopped.
