# Probes of the review of PR 27

Not for merging. They ran inside a container, with `9ee0cf6` in `/srv/m` and `integration` before it (`866a116`) in `/srv/i`. All data is invented.

| File | What it does |
|---|---|
| `h27.mjs` | The real portal, with or without Plane, with seven people and eight clients. `ROOT` says which version; `OIKSYS_INSTALLATION_DIR=deploy/workshop` takes Plane away |
| `leak.mjs`, `cmp27.mjs` | What each person gets from every route that names clients, before and after; then the permission is given and taken away |
| `conn.mjs`, `conn.py`, `conn2.mjs` | The connector's own client against the real portal, and what it does with an application it does not know |
| `emg27.mjs` | Who gets an emergency code, one use, eight at once, and what happens if the role, the membership or the account changes first |
| `inv27.mjs` | Inviting a guest: who can, what is stored, and what the guest gets later |
| `pages27.mjs` | 48 or so saved addresses, opened by each person of a running demo |
| `look27.mjs`, `ws27.mjs`, `sheet27.mjs` | The agency and the workshop in a browser, and the pictures |
| `join27.mjs` | The join `15bebaf`: two invented applications from a manifest next to `clientes · leer`, in the portal, the simulator and the connector |
| `real27.sh`, `entry.mjs`, `again27.mjs` | An installation made with `docs/without-plane.md` on PostgreSQL, and the emergency link opened there twice. Needs `review/pr-14/idp.mjs`, and `entry.js` and `menu-model.js` as Git joins them from PR 20 |
