# Three people for two weeks

**Approve one month up to €10 including tax, two recovery drills and shutdown.** That authorises opening on 11 January 2027 if all checks pass. Close on 25 January unless renewed. Nothing ordered or live.

Luis confirms “Order paper by Thursday” under **La oficina**. Marta finds it on her phone without calling him. Sol checks with her desktop agent. Only ordinary office instructions. No client data, personal details in answers or secrets. Assume skills, actions, company agents and moving applications out can wait.

## What to buy

Prices checked **29 December 2026**, monthly before tax. Use [OVHcloud Spain’s catalogue](https://eu.api.ovh.com/1.0/order/catalog/public/vps?ovhSubsidiary=ES), `vps-2027-model1` and `vps-2027-model2`, default rate. Advertised minima require twelve months upfront.

| Choice | Cost |
|---|---:|
| [OVHcloud VPS-1](https://www.ovhcloud.com/es-es/vps/), France, Linux x86-64, IPv4, 2 virtual cores, 4 GB memory, 40 GB disk. [Lab measurements](installation-rehearsal.md#resources) reached 1.92 GiB memory, 5.49 GB images and cache, 134 MiB data. Recheck with agents. | €4.49 |
| Reuse the domain for `portal`, `id`, `agents`. Caddy renews [free certificates](https://letsencrypt.org/). If unavailable, pause. A [new .es](https://www.ovhcloud.com/es-es/domains/tld/es/) costs €5.99 then €6.99/year. | €0 |
| [Brevo Free](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan), 300 emails/day. Invitations, recovery and Friday totals via [encrypted relay on port 587](https://help.brevo.com/hc/en-us/articles/10905415650322-Which-SMTP-port-should-I-use-Port-587-465-or-2525). | €0 |
| [Hetzner BX11](https://www.hetzner.com/storage/storage-box/bx11/), Germany, 1 TB. Fourteen encrypted 33 MB copies plus ten daily snapshots protected from the server login. | €3.20 |
| [Healthchecks.io Hobbyist](https://healthchecks.io/pricing/), three of 20 checks. Emails owner on outage (5–10 minutes), low disk or late backup. Cannot see external access failures. | €0 |

**€7.69 monthly, €9.30 assuming 21% VAT.** Allow **€9.50 including drills** on temporary [OVHcloud d2-8](https://www.ovhcloud.com/es-es/public-cloud/prices/) servers (4 hours total at €0.0372/hour plus €0.0027/hour for IPv4). If setup fails, cancel immediately. Budget the full VPS month plus storage at €0.0051/hour before tax.

**Defer [Plane](plane-plan.md#operating-proposal-and-owner-decisions)** (estimated 2 cores, 8 GB, 40 GB). Skip its separate backup and VPS-2 (4 cores, 8 GB, 75 GB, €8.49). Save **€10.27/month including tax**. Upgrading the portal alone would need approval for €4.84 extra including tax.

### Development · separate decision

**Keep today’s 32 cores and 25 GiB.** Hosting separately preserves all three test slots. Installed `box turn` budgets 7 GiB for demos and 3.5 per test inside a 17.5 GiB limit. Six need at least 36 GiB including 8 for the host and a higher ceiling (currently four).

If queues persist, prefer a second [Hetzner CCX33, Helsinki](https://www.hetzner.com/cloud/general-purpose/) for tests (8 dedicated virtual cores, 32 GB). Run three per machine without moving sessions. €0.1891/hour, **€142.77/month extra maximum including tax**, versus €284.34 including tax for one CCX43 (16 cores, 64 GB) before subtracting today’s unknown bill. First request €0.92 for four hours. Compare six builds against two waves here. Delete server and IP afterwards. Keep three if unstable or no faster.

## From yes to the first colleague

[Earlier checklist](https://github.com/JorgeMP-3/oiksys/blob/8b0ff02e3a9dc5e69e10e1ed455f4aaf39890671/docs/first-trial.md) checked against [integration](plan.md#now). Invitations, updates, copies, alerts and counts passed in labs. Public certificates, real mail and hosted services remain untried.

One agent per part, four hours including review. A and B in parallel in separate labs, then C and D in order with human operators.

| Part | Owner can try |
|---|---|
| A · Access | Join unaided on a phone, recover and revoke a guest. |
| B · Two owners | After restart and restore either owner can remove an administrator. Other administrators cannot. |
| C · Installation | Enter over mobile data and receive both alerts. |
| D · Recovery | Read yesterday’s answer on another server and admit the three. |

1. **Owner, 15 min.** Approve opening, dates and costs. Choose operator, second owner, three Equipo members, domain and alert inbox.
2. **A and B, 4 h.** Check [release evidence](open-points.md#before-activation). Rehearse appending the second owner’s verified account ID to the [owners file](open-points.md#access-decisions). No appointment command exists. Stop on failure.
3. **Owner, 45 min.** Verify free accounts and sender. Make the [backup key](nightly-copy.md#1-the-owner-makes-the-key) locally. Keep it in a password manager and on paper elsewhere. Share only the public half. **Last free exit.**
4. **Owner buys, operator prepares, 45 min plus verification delays.** Check cap, disable renewal. Point three A records at IPv4, no AAAA. Open 80/443. Keep administration private.
5. **Operator and owners, 7 January, 45 min.** [Install](install.md#install) with agents. Owner types credentials privately. Check certificates externally and enrol both owners as rehearsed. Create La oficina, grant [client access and context read, edit and confirm](contracts/oiksys-context-v1.md#who-may) there and save a sample.
6. **Operator and owner, 45 min.** Set [nightly](nightly-copy.md) for 04:15. Run now. Test both copies of the key. Verify the server cannot delete a snapshot. Confirm [test alerts](fall-notice.md#turn-it-on) DOWN and UP on the phone.
7. **Independent operator and owner, 8 January, 2 h.** Owner decrypts locally. Restore overnight copy privately with mail blocked and local name overrides. Verify sign-in, sample, removals and update/rollback. Delete instance and IP. Repeat recovery in week two.
8. **Owner, 11 January, 20 min.** Explain [Friday totals](weekly-count.md), agent providers seeing answers and help via Ayuda. Operator enables counting. Invite three with La oficina grants only. Watch the first find the answer. Check that removing access works on phone and agent.

**[All three simulated users needed help signing up](https://github.com/JorgeMP-3/oiksys/issues/95).** Prepare a code app, use the latest link in one browser and sign in with a fresh code. Missing mail? Check spam, correct `smtp` and resend. No certificate? Check DNS and run `start`.

**Wrong access or lost work?** Operator blocks traffic immediately. Use [rollback](install.md#update-and-return) once for a bad update. For corruption [restore](nightly-copy.md#when-the-server-burns) on an empty host. Up to a day lost if copies are current. Reapply removals before reopening, reconnect agents and restart copies, alerts and counts.

Owner answers problems that day. Renew only if all three find answers unaided and return unprompted in week two. Otherwise keep a final encrypted copy and cancel both rentals.
