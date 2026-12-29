# From an earlier release to this one

[`earlier-release.mjs`](earlier-release.mjs) takes a company that already works with an earlier release to the commit of this checkout, goes back, updates again, takes Citas out and in, copies everything and restores it in an empty place. After every step it checks that four people find what they had. It is a rehearsal for a disposable `--lab` host with invented data. **It moves the installation out of the way, so never run it anywhere else.**

## Run it

For the unattended check, install the earlier release in a fresh disposable lab as below. From the new checkout run
`sudo node deploy/server/test/earlier-release.mjs night` instead of `company` and `trial`. It keeps the four accounts
in memory, gives one person every client and then limits them to two. It checks the visible lists, appointments,
roles, grants, profiles and branding after updating, restoring a private backup without the installation directory,
the stopped containers or the current portal image, and going back to the earlier release. A restore must also
invalidate the previous agent connections. This path
skips the screenshots, broken upgrade and removal and reinstallation of Citas in the longer manual trial.
With `night --cancel`, it also runs [cancel.py](cancel.py) with `--night` once the new release is up and the browser is idle.
It reports slow responses. Missing pages, a worker timeout or an abort fail the check.
If that minute fails or an answer takes more than five seconds at a load above 32, the last idle minute on the
restored candidate repeats the check once before rollback. The report keeps both measurements. A missing page or
stopped worker in the repeat fails the check even if the backup, restore and rollback succeed.

It takes about 25 minutes. Two checkouts on the lab host, with the test dependencies and Chromium of the [README](../../../README.md#test-it) in the new one:

```sh
git worktree add --detach ../earlier EARLIER_COMMIT
(cd ../earlier && sudo deploy/server/oiksys install portal.workshop.test id.workshop.test "Taller Azul" \
  owner@workshop.test deploy/server/test/workshop.svg --owner-name "Olmo Ejemplo" --lab)
sudo node deploy/server/test/earlier-release.mjs company   # fills it and stops it: the moment for a snapshot of the host
sudo node deploy/server/test/earlier-release.mjs trial     # from here on it can be repeated from that snapshot
sudo node deploy/server/test/earlier-release.mjs look      # the pictures again, of the company as it is
```

`company` leaves an owner, two members, a guest, five clients (one archived), Citas with permissions for one member and four appointments, another logo and an invitation that nobody has opened. The earlier release has to be able to host applications (from [PR 76](https://github.com/JorgeMP-3/oiksys/pull/76)).

Each line that starts with `RESULT` is what the report needs, and they are repeated at the end. The output of each command and the pictures stay in `test-results/earlier-release/`. The copy and, for the two-step manual trial, the passwords of the invented people stay in `/var/lib/oiksys-trial`, for root only, and go away with the host.

In the new release a member tells [a problem](../../../docs/contracts/oiksys-problems-v1.md) with a picture, and the owner answers and solves it. Both have to be there, for the same people, after going back and updating again, and in the restored copy.

**It does not cover** a real certificate, real mail, or a server that loses its power half way.

## What only a person sees

Look at the pictures of `0-earlier`, `1-updated` and `2-restored`, each one at the size of a computer (1440 × 960) and of an iPhone 13. Then open the pages in bold by hand, on both.

| As | Page | What to look for |
|---|---|---|
| Owner | **Inicio**, `/next/` | Today's appointments with the name of the client. Nothing cut or covered. After updating, does the change explain itself? |
| Owner | **Clientes**, `/next/clientes/` | Four clients, not the archived one. Open Nogal: its last and its next appointment |
| Owner | **Citas**, `/citas/` | The week, «Nueva cita» within reach of the thumb, and the menu around it |
| Owner | Ayuda, `/next/guias/` | It names only what this company has. «Contar un problema» and «Problemas», with the one of the trial, only in `1-updated` and `2-restored` |
| Owner | Administración, `/equipo/`, and in it **Puestos** | Who has come in and who has not. The permissions of Citas, by their names, in the page of Sol |
| Member (Sol) | **Inicio**, Clientes, Citas | Two clients and only their appointments. «Mover» and «Anular» only in those of Nogal. Change to dark in the menu under the name: is everything readable? |
| Member (Sol) | Mi perfil, `/next/perfil/` | Her name, her role, what she can see and the way out |
| Guest (Luz) | `/` and `/citas/` | A page of her own, with no menu of the team. The refusal says whom to ask |
| Nobody | **The entry**, `/`, and **the sign-in** it opens | The green logo of «Taller Verde», which is only in these two pages. Spanish everywhere |
| Nobody | **An invitation**, from the mail to Inicio | On an iPhone: the keyboard does not cover the button, and the key can be copied without a second phone |

And on all of them: no text in English, nothing that moves by itself, and nothing that stays loading. **The browser of the rehearsal is on the server,** where Docker changes the network after each command and Chromium drops what it was loading. A page of the rehearsal that stays empty right after a command is that, and the script loads it again.
