# A copy every night, outside the server

Every night the server closes the portal for one to three minutes, writes the whole company in one file, opens again, encrypts the file and sends it to another machine. The last fourteen stay there. If the server burns, the owner takes the one of last night to an empty server and goes on. What was written after that copy is lost.

| Who | Has | Can |
|---|---|---|
| **The owner** | The secret key, and the main account of the other machine | Open the copies |
| **The server** | The public key, and a login that only reaches its own folder there | Encrypt, send and delete copies. **Not open them** |
| **The other machine** | Encrypted files | Nothing with them |

**Only the owner makes and keeps the secret key.** It never goes to the server, to a chat, to a ticket or to an agent. If it is lost, the copies are lost with it, and nobody can make it again.

## 1. The owner makes the key

On the owner's own computer, not on the server, in a terminal. [age](https://github.com/FiloSottile/age) is the free program that encrypts: `brew install age` on a Mac, `sudo apt install age` on Ubuntu or Debian. On Windows use Ubuntu inside WSL, because an older PowerShell damages the files that pass through it.

```sh
age-keygen -o oiksys-key.txt
```

It writes `Public key: age1…`. **That one is for whoever installs.** The file has the secret one, a line that begins with `AGE-SECRET-KEY-1`. Now, before anything depends on it:

1. **Save that whole line** in the password manager, as «OikSys: llave de las copias».
2. **Print it,** and keep the paper in another building. It is what remains if the computer and the password manager go together.
3. **Delete the file,** `rm oiksys-key.txt`. In step 4 the key comes back from the password manager, and so what is tried is what was kept.

## 2. The place that receives them

Any machine that is not this server and takes files by SFTP, which is the file transfer of SSH. It has to offer four things:

- **A login only for this server,** which enters with a key and reaches only its own folder.
- **A copy of that folder every day that this login cannot touch,** usually called a snapshot, and that keeps at least a week. See [who can delete](#who-can-delete-the-copies).
- **The fingerprint of the machine, published,** to know that it is the one it says.
- **Another supplier, or at least another account.** If the server and the copies are in the same account, whoever loses that account loses both.

A [Storage Box](https://docs.hetzner.com/storage/storage-box/) of Hetzner offers them, according to its documentation. **Nobody has tried it yet with this program,** which was tried with an OpenSSH server that only gives SFTP. There, create a **sub-account** for this server, enable **SSH support**, use port **23** and turn on **automatic snapshots**, every day. The smallest one keeps ten. Its fingerprints are under [SSH host keys](https://docs.hetzner.com/storage/storage-box/general/#ssh-host-keys).

The password of the main account, and the one of the web where snapshots are deleted, stay with the owner. They never go on the server.

## 3. Whoever installs turns it on

On the server, with the company installed, `sudo apt install age openssh-client`. Then, from the checkout, with the login and the machine of step 2, the public key of step 1 and the hour:

```sh
sudo deploy/server/oiksys nightly set u000000-sub1@storage.workshop.example --port 23 \
  --key age1… --at 04:15 --fingerprint SHA256:…
```

- `--at` is in the time of the company. **The portal closes at that hour,** so choose one at which nobody works. An hour that does not exist on the night when the clocks change is refused.
- **How long it closes:** 73 seconds in the quickest one measured, and 2 minutes 50 seconds and 3 minutes when the same machine was very busy. It was an almost empty company, with a copy of 32 MB.
- `--fingerprint` comes from the page of whoever gives the place. Without it, the command shows what the machine answers and stops, so that you compare.
- The first time it also shows **the key of this server** and stops, because the other machine does not know it yet. Add that line there and repeat the same command. In a Storage Box it is added from any computer with `echo 'THAT LINE' | ssh -p 23 LOGIN@MACHINE install-ssh-key`, which asks for the password of the sub-account.

It ends with «Cada noche a las…» only after it has written, read and deleted a small file there. To change anything, repeat it with the new values.

## 4. The first copy, and the owner opens it

```sh
sudo deploy/server/oiksys nightly now
```

It ends with «Última copia buena» and the name of the file. **It is not finished until the owner has opened it.** On the owner's computer, fetch it with the main account. In a Storage Box, write the folder of the sub-account before `oiksys`. Then take the key out of the password manager, not from another place, and paste it when asked. **Paste one line at a time:** pasted whole, in some terminals the key ends up in the history.

```sh
sftp -P 23 LOGIN@MACHINE:oiksys/NAME .
printf 'Key: '; read -rs KEY; echo
printf '%s\n' "$KEY" | age -d -i - NAME > /dev/null && echo "The key opens it and it is whole"
unset KEY
```

Do the same with the key typed from the paper. A letter copied wrong is only found this way. Repeat it twice a year and whenever the key changes.

**If you change the key, keep the old one too,** in the password manager and on paper, while any copy made with it remains there. The new one does not open them.

## What happens every night

1. It looks for the other machine. **If it does not answer, the portal does not even close.**
2. It looks at the free space, also before closing.
3. It closes the portal, checks the database, writes the file, reads it back and opens the portal again.
4. It encrypts and sends. If the network fails it tries again for half an hour, with the portal open.
5. It brings back what arrived and compares it with what was sent. Only then does it have a name there and count as a copy.
6. It deletes the ones of this company beyond the last fourteen, counting also those made with `nightly now`. **If the one of tonight fails, it deletes nothing.** It never touches another file, nor the copies of another server or of another company. **If the dates in the names do not agree with the order in which the copies arrived, it deletes nothing:** one of the two clocks was wrong some night, or somebody copied the files there again. `status` says so, because meanwhile the other machine fills up. To mend it, check the time of both machines, wait until fourteen new ones have arrived in order, and delete there by hand every copy of this server that arrived before those fourteen, whatever its date says.

`sudo deploy/server/oiksys status` says when the last good copy was made and, if the last night failed, why. The details are in `sudo journalctl -u oiksys-nightly`. **With [the notice](fall-notice.md) on, the owner gets a mail** when the last good copy is more than 26 hours old. Without it nobody is told: look at `status` once a week.

If the server is turned off or the run is killed halfway, the portal opens again by itself, also after a restart, and that night counts as failed. If it cannot, it tries again every minute: `sudo journalctl -u oiksys-reopen` says why. No unencrypted copy is left on the disk: until it is encrypted it has no name, and Linux drops it with the program. If the server was off at that hour, there is no copy until the following night.

A portal that somebody has stopped stays stopped, and that night counts as failed. `sudo deploy/server/oiksys nightly off` ends the copies, for example in a server that the company has left. Those already sent stay.

**Another company installed on the same server sends nothing** until somebody turns it on there, with step 3, and `status` says so. [How it is told apart](weekly-count.md#when-something-fails) is the same for the notice and for the mail of every Friday. Its copies have a name of their own, so the ones of the first company are never deleted. The first one, restored on this server, goes on by itself, except in two cases that `status` shows as off: the second one turned it on in the meantime, because there is room for the settings of one company, or the first one had not started since it was updated to a release of 29 December 2026 or later. Then turn it on again. Its copies get a new name, so the ones from before stay there until you delete them by hand.

## Who can delete the copies

**Whoever gets into the server as root can delete all the ones there,** because the server deletes the old ones by itself. They cannot open them. Neither SFTP nor a Storage Box has a login that writes and does not delete, so **what protects them is the daily snapshot of the other machine**, which that login cannot touch. With ten snapshots there are ten days to notice.

- Check it once: enter with the login of the server and try to delete a snapshot. It has to be refused.
- After an intrusion, take the copy out of a snapshot of before that day, not out of the folder.
- Whoever has the server can also change the public key, and the owner would no longer open the new copies. Step 4, twice a year, finds it.

## When the server burns

1. **An empty server** with [the same programs](install.md#install). Point the names of the company at it when it works.
2. **The owner sends the program, from their computer.** The name of the copy says the version: in `oiksys-20270114T041502Z-0123456789ab-c0ffee.tar.gz.age` it is `0123456789ab`. The repository is private and that computer already gets into it, so the new server needs no login of GitHub. If the code is not there yet, begin with the first line. This is enough to restore. The next `update` needs the code with its history, as in [the installation](install.md#install).

   ```sh
   git clone https://github.com/JorgeMP-3/oiksys.git
   git -C oiksys archive 0123456789ab | ssh root@NEW-SERVER 'mkdir -p oiksys && tar -xf - -C oiksys'
   ```

3. **The owner sends the copy,** also from there. Fetch it as in step 4. It is opened on that computer and enters the new server through SSH, so the key does not leave the computer. One line at a time here too.

   ```sh
   printf 'Key: '; read -rs KEY; echo
   printf '%s\n' "$KEY" | age -d -i - NAME | ssh root@NEW-SERVER 'cd oiksys && deploy/server/oiksys restore -'
   unset KEY
   ```

   If it is cut halfway, repeat the last lines. **What was cut leaves the whole company open in a folder that only root can read,** `/var/lib/.oiksys-restore-…`, and nothing else removes it. When the restore has finished, on the new server: `rm -rf /var/lib/.oiksys-restore-*`.

4. **Sign in.** Then read [what a restore brings back](install.md#back-up-and-restore): agents have to be connected again, and whoever was removed after the copy has to be removed again.
5. **Turn on the copies of the new server,** with step 3. A restored company sends none until then, so that a rehearsal never mixes its copies with the real ones. The new server never deletes the ones of the old one. When there are fourteen new ones, the owner deletes those by hand.

## For whoever builds on it

Everything is in `/var/lib/oiksys-nightly/`, outside the installation, so that no copy carries the way into the place of the copies. `last.json` is what `status` reads. **A notice goes by the age of `good.taken`, not by `failed`.** With the disk full, or if the program does not start, the file stays as the last good night left it, with `failed` in `null`. A `good.taken` in the future is not good news either: the clock was wrong, and nobody knows of when that copy is.

| Field | What it says |
|---|---|
| `good.taken` | When the portal closed for the last good copy, in UTC. **Its age is the age of the data.** Without `good` there has never been one |
| `good.arrived`, `good.name`, `good.bytes` | When it had arrived whole, its name and its size |
| `began`, `ended` | The last run. Without `ended`, it is still going or was cut |
| `failed` | Why the last run left no copy, in Spanish, or `null` |
| `pruning` | Why not all the ones left over were deleted, or `null` |

Three units of systemd: `oiksys-nightly.timer`, `oiksys-nightly.service` and `oiksys-reopen.service`. They run the program of the installed release. After a `rollback` to a release without it, no copy leaves until you update again, and the command says so.

`sudo python3 deploy/server/test/nightly.py` tries it in a minute with the real age and a real SFTP server, on a machine for tests with `age` and `openssh-server`.
