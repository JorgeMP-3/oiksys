# The list «Clientes» as the limit: design, not built

Notes of 28 December 2026, 18:35, for part 1 of «One answer». The order changed before any code was written. Read in the code, nothing of this was run, except the baseline: 20 nearby test files pass today with 248 tests, before any change.

## The rule

In `PermissionsStore.person()`, for each application by client except `clientes`: what it gives, cut to the effective `clientes · leer`.

- Both `"*"`: `"*"`. Application `"*"` and a list: the clients of the list, and no project that belongs to no client.
- Two lists: the clients in both. A Plane project of a client counts as that client (`oiksys_plane_owners`). One written there that belongs to nobody goes on as its application says.
- The probe (`sonda_principales`) returns earlier and is not touched. The agents of the company neither.

## The migration cannot be only SQL

SQL does not know which installed applications are by client (`"*"` in one that is not would open every name), which roles each one admits, or that an owner without a role has the template of `admin`. So: migration with a table of one row as a mark, already set when nothing was given, and the portal writes the lists once when it starts, before it listens, in one transaction under `bff.ajustes`. `membership.prepare()` is the precedent. It must never run twice: applications keep what was given, and a second run would give back what was taken away.

- Role: its list, plus every client that its template reaches.
- Person with an exception in an application by client: what they reach today, with their role. It is written as their own list unless it is the same as the new one of the role. **Without it the names of what was taken from them would open.** Example: the role has Anuncios for all, and Marta everything but the bakery.
- It counts rows whatever the state of the person (left, guest, not seen yet), and skips what does not count today: application not installed, role not admitted, scope that cannot be read.
- What cannot be read adds nothing. An unreadable list is only rewritten when there is something to keep.

**What does change, and cannot be avoided:** `clientes · leer` grows with the clients that the person already reached in another application. So the name of a client that was only in Tableros, Plane or an installed application appears in «Clientes».

## Found on the way

- **The connector refuses an answer of more than 65,536 bytes** (`oiksys_permissions.py`, `snapshot`) and then denies everything. Today `"*"` is short. With one client taken away, each application and action carries the whole list: about 160 clients with 13 lists pass it. Raise it, and the 500 for each list.
- **More than 500:** a higher limit only for `clientes`, and the 64 KiB of `PUT /api/admin/permisos` with it, or nobody could take a client from a long list. Raising it for every application would open rows that today are unreadable for being too long.
- **Going back to the previous version gives back** what was only taken from the list, because that version does not look at it. `docs/install.md` has to say it.
- **The page starts «Algunos clientes» empty** (`choiceValue`), so taking one from forty means ticking thirty-nine. For this list it has to start with what the person has now.
- **Citas with no client:** today whoever has the permission opens it and reads that a client is missing. Without the list it would not open. The table of `docs/install.md` has to put «Clientes → Leer» in every row.
- `deploy/example/directory.mjs` gives applications without the list. The installer gives nothing, and the workshop already gives the list.
- `myClients` keeps listing whoever is a member of the Plane project: that waits for the step of Plane.
