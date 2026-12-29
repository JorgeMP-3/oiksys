# Will three people come back?

**Approve up to €10 including tax.** Open 11 January 2027 for two weeks. Include one possible extra week and shutdown. Nothing ordered or live.

- **Before renting**, each privately sends the owner [three draft answers](https://github.com/JorgeMP-3/oiksys/blob/8b0ff02e3a9dc5e69e10e1ed455f4aaf39890671/docs/first-trial.md) to recurring office questions. Rent nothing until all nine arrive. Exclude client data, personal details and secrets.
- **Week one.** Each writes and confirms their three in **Clientes → La oficina → Lo que sabemos**, finds another person’s answer unaided and corrects stale advice. Luis explains weekly ordering. Marta finds the cutoff. Sol checks with her agent if its provider may see the answers.
- **Week two.** No reminders. After work both Fridays ask each person privately “What did you find unaided, and when? What did you still need to ask? What stopped you?” Separate failed sign-ins from lack of interest.

Check three confirmed answers per author on the first Friday. Count a return when someone reports a specific visit or agent lookup that week before the interview. Count a find when they name someone else’s answer used unaided. Missing replies are unknown. Keep only totals. [Friday mail](weekly-count.md) misses page reads and agent-only visitors.

**Move to the next [Core](core.md#the-order) step** if all nine are there and each person returns unprompted and finds an answer in week two. With at least two returns but a missed target, fix the obstacle and repeat once. Otherwise stop. Close on 25 January, or 1 February after a retry.

## Shopping list

Monthly prices before tax, **29 December 2026**. [OVHcloud Spain catalogue](https://eu.api.ovh.com/1.0/order/catalog/public/vps?ovhSubsidiary=ES), `default` rates without commitment.

| Choice | Month |
|---|---:|
| [OVHcloud VPS-1](https://www.ovhcloud.com/es-es/vps/), France, Linux x86-64, IPv4, 2 virtual cores, 4 GB memory, 40 GB disk | €4.49 |
| Existing domain, Caddy renews [free certificates](https://letsencrypt.org/). [Mailjet Free](https://www.mailjet.com/pricing/) relays 200 emails/day | €0 |
| [Hetzner BX11](https://www.hetzner.com/storage/storage-box/bx11/), Germany, 1 TB, fourteen encrypted copies and ten daily snapshots protected from the server login | €3.20 |
| [Healthchecks.io](https://healthchecks.io/pricing/), three of 20 checks. Emails owner on outage (5–10 minutes), low disk or late copy | €0 |

**€7.69 monthly, €9.30 assuming 21% VAT. About €9.40 with one restore** on [OVHcloud d2-8](https://www.ovhcloud.com/es-es/public-cloud/prices/) for two hours (€0.0372 plus €0.0027 for IPv4 per hour). If setup fails, cancel immediately. Allow one VPS month plus storage at €0.0051/hour.

**29 December lab, 2 cores and 4 GB.** Installing with agents took 17 minutes, peaking at 2.61 GiB. Images, cache and data used about 6 GB. Backup and update without code or dependency changes passed in eight minutes. Concurrent users, public certificates and real mail remain untested.

Defer [Plane](plane-plan.md#operating-proposal-and-owner-decisions) (estimated 2 cores, 8 GB, 40 GB). Skipping its VPS-2 (4 cores, 8 GB, 75 GB, €8.49) saves **€10.27/month with tax**. Skills, company agents, actions and moving applications out can wait.

## From yes to the first person

**The owner operates from their computer.** An offline assistant prepares commands from the guides with placeholders. Only the owner runs them and types secrets in a private terminal over SSH. No company data or access on the development machine.

Allow four hours per part including review. **Owner time to opening about 115 minutes**, excluding waits. Stop on any failed check.

| One agent per part | Owner can try |
|---|---|
| A · People and B · Mail in parallel, separate checklists | Check nine drafts and a direct link |
| C · Install after both pass | Enter over mobile data and receive both alerts |
| D · Restore then open | Read yesterday’s answer and invite three |

1. **This week · 10 min.** Approve once. Choose three names and addresses, a domain and owner inbox for alerts and recovery. Collect drafts. Verify mail and hosting access without the phone.
2. **Before payment · 25 min.** [Authenticate](https://documentation.mailjet.com/hc/en-us/articles/360049641733-Authenticating-Domains-with-SPF-and-DKIM-A-Complete-Guide) a dedicated sending subdomain. Set Mailjet [opens and clicks](https://documentation.mailjet.com/hc/en-us/articles/51109335532571-Email-Tracking-Pixels-and-Consent-CNIL-and-Garante-Guidance) to Disabled on the sending key. Wait ten minutes. Email yourself a harmless link via encrypted SMTP on 587. Check the delivered text and button point to the exact original address without redirects or tracking pixels. **Last free exit.**
3. **7 January · 25 min.** Buy both rentals without renewal. Point `portal`, `id`, `agents` at IPv4, A records only. Open 80/443. [Install](install.md#install) the reviewed release with `--agents` and sample branding. Leave **Agentes → Editar** off. Check certificates and invitation externally.
4. **Same day · 25 min.** Create La oficina. Grant yourself and Equipo [client access and context read, edit and confirm](contracts/oiksys-context-v1.md#who-may) there only. Save a sample. Make the [backup key](nightly-copy.md) locally. Keep it in a password manager and on paper elsewhere. Schedule 04:15 copies. Confirm [DOWN and UP](fall-notice.md#turn-it-on).
5. **8 January · 15 min.** Open last night’s backup locally using each saved key copy. [Restore](nightly-copy.md#when-the-server-burns) privately with local name overrides and mail blocked. Verify sign-in and sample. Delete temporary server and IP. Remove sample.
6. **11 January · 15 min.** Explain totals and Ayuda. Enable Friday mail. Invite three as Equipo, no administrators. Use the latest link in one browser and sign in with a fresh code.

Allow 15 minutes each Friday. Answer problems within a working day.

**Sign-in** requires a password and phone code every eight hours even during use. [Face or fingerprint](https://github.com/JorgeMP-3/oiksys/issues/106) is being built. Sessions still expire. Prepare a code app for fallback.

**Defer the [second owner](plan.md#next)** while there are no other administrators. After phone loss, use server access and the original inbox to [recover](install.md#lost-phone-or-password). The [drill](installation-rehearsal.md#account-recovery-and-sign-out) replaced both factors. Nobody covers an absent owner.

**Wrong access or missing work?** Run `sudo deploy/server/oiksys stop` immediately. [Roll back](install.md#update-and-return) once for a bad update. Restoring loses changes since the last good copy. Reapply removals before reopening.

**Close · 20 min.** Copy texts to a private team document and verify them. Disable weekly mail, backups and alerts. Stop the portal. Remove the three A records and sender records. Wait for cached records to expire before releasing the address. Revoke relay access, remove checks, delete backups and snapshots, cancel both rentals and verify billing stopped.
