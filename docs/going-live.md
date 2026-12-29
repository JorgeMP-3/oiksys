# Three people for two weeks

**Approve up to €10 for one month, including tax and recovery drills.** Prepare on 7–8 January 2027, open on Monday 11 and close on 25 unless renewed. Nothing ordered or live. The owner’s yes covers spending **and** opening only after the checks below. Name a second owner and three colleagues who often answer each other’s questions.

Luis confirms “Order paper by Thursday” in **La oficina**. Marta finds it on her phone without calling him. Sol checks the same answer with her own desktop agent. Use ordinary office instructions only. No client data, personal details in answers or secrets. Assume the other plans can ship independently. No skills, actions, company agents or applications needed.

## What to buy

Supplier prices checked **29 December 2026**. Monthly euros before tax, assuming 21% VAT at checkout. Use [OVHcloud Spain’s catalogue](https://eu.api.ovh.com/1.0/order/catalog/public/vps?ovhSubsidiary=ES) under `vps-2027-model1/2`, default monthly rate. The headline prices require a year upfront.

| Choice | Cost |
|---|---:|
| [OVHcloud VPS-1](https://www.ovhcloud.com/es-es/vps/), France, Linux x86-64, 2 virtual cores, 4 GB memory, 40 GB disk, IPv4 included. [Installed lab](installation-rehearsal.md#resources) peaked at 1.92 GiB, with about 5.5 GB of images and cache plus 134 MiB of state. Check again with agents enabled. | €4.49 |
| Add `portal`, `id`, `agents` under the existing domain. Caddy renews [free certificates](https://letsencrypt.org/). If unavailable, pause. A [new .es](https://www.ovhcloud.com/es-es/domains/tld/es/) costs €5.99 the first year, €6.99 to renew. | €0 |
| [Brevo Free](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan), 300 messages/day for invitations, recovery and Friday totals. Verify sender and [encrypted SMTP on 587](https://help.brevo.com/hc/en-us/articles/10905415650322-Which-SMTP-port-should-I-use-Port-587-465-or-2525). | €0 |
| [Hetzner BX11](https://www.hetzner.com/storage/storage-box/bx11/), Germany, 1 TB, separate supplier. Fourteen encrypted 33 MB copies fit in half a GB. Keep ten daily snapshots beyond the server login’s reach. | €3.20 |
| [Healthchecks.io Hobbyist](https://healthchecks.io/pricing/), three of 20 checks. Emails the owner about downtime, low disk or a missing copy. External access still needs a phone check. | €0 |

**€7.69 monthly, about €9.30 with tax.** Allow four hours total on an empty [OVHcloud d2-8](https://www.ovhcloud.com/es-es/public-cloud/prices/) at €0.0372/hour plus €0.0027/hour for IPv4. About **€9.50 all in**. Delete each drill machine and address immediately.

**Skip [Plane](plane-plan.md#operating-proposal-and-owner-decisions).** It needs 2 cores, 8 GB and 40 GB. A separate VPS-2 (4/8/75) adds €8.49, saving **€10.27 with tax** by waiting, plus a separate backup drill. If the portal runs short, moving it to VPS-2 adds €4.84 with tax. Pause for approval.

### Development only · outside that yes

**Keep the current machine.** Its 32 cores and 25 GiB give three heavy tests. Installed `box turn` reserves 7 GiB for demos inside the 17.5 GiB container limit, budgets 3.5 per test and caps each machine at four. Six need about 36 GiB including 8 for the host, plus a reviewed limit change.

If queues persist, prefer a second [Hetzner CCX33 in Helsinki](https://www.hetzner.com/cloud/general-purpose/) for tests only (8 dedicated virtual cores, 32 GB). Three tests each, no migration. €0.1891/hour, **€142.77/month extra with tax** at most, versus €284.34 for one CCX43 (16 cores, 64 GB) before retiring the current bill. First spend at most €0.92 with tax on four hours. Compare identical batches of six against two waves here. Delete it if slower or unstable. No test of six here.

## From yes to the first colleague

Each part allows one agent about four hours including review. A and B run together in separate labs. C and D follow in order with a human operator. Keep installation details private.

| Part | What the owner can try |
|---|---|
| A · Access | On a phone, join unaided, recover access and revoke a guest. Reuse [installation evidence](open-points.md#before-activation). |
| B · Two owners | After restart and restore, either owner can remove an administrator. A regular administrator cannot. |
| C · Public installation | Open the invitation over mobile data and receive both test alerts. |
| D · Recovery and invitation | Read yesterday’s answer on a clean server, then admit the three. |

1. **Owner, 15 min.** Confirm names, dates, domain, phone inbox and operator. Approve the package and nominate the second owner for cover.
2. **A and B, 4 h before purchase.** Check the reviewed release. Rehearse adding the verified second user ID to the [private owners list](open-points.md#access-decisions), original first. No appointment command exists. Stop if either lab fails.
3. **Owner with operator, 45 min.** Verify free accounts and sender. Make the [age key](nightly-copy.md#1-the-owner-makes-the-key) on your computer. Keep it in a password manager and on paper elsewhere. Share only the public half. **Last free exit.**
4. **Owner buys, operator prepares, 45 min.** Check cap and disable renewal. Allow a day for approval and names to settle. Point three A records directly at IPv4, no AAAA. Open 80/443.
5. **Operator and owners, 45 min.** [Install](install.md#install) with agents. Check all three certificates externally. Both owners enrol and repeat B. Grant yourselves [client access and context read, edit and confirm](contracts/oiksys-context-v1.md#who-may) only for La oficina. Save a sample.
6. **Operator and owner, 45 min.** Set [nightly](nightly-copy.md) at 04:15 local time, run it now and verify both key copies. Run [watch test](fall-notice.md#turn-it-on). Confirm DOWN and UP on the phone.
7. **Independent operator and owner next morning, 2 h.** Restore overnight data privately with mail blocked and names overridden locally. Owner decrypts locally and signs in. Check sample, removal and update/rollback. Repeat recovery in week two.
8. **Owner, 20 min.** Explain [Friday totals](weekly-count.md), agent providers seeing answers and help via Ayuda. Operator enables counting. Invite three as Equipo with the same limited client and context grants. Watch the first find the sample.

**If stuck**, start with sign-up. [All three needed help](https://github.com/JorgeMP-3/oiksys/issues/95). Prepare a code app, use the newest link in one browser and sign in with a fresh code. For missing mail check spam and sender, correct `smtp` and resend. For certificate errors fix the records and run `start`.

**Stop immediately on wrong access or lost work.** Operator closes traffic. Roll back a bad update once. For damaged data restore on an empty host, lose changes since the last good copy, reapply removals before reopening, reconnect agents and re-enable copies, alerts and counts. Owner answers that day. Continue only if all three find an answer unaided and return unprompted in week two. Otherwise stop, retain an encrypted final copy and cancel both rentals.
