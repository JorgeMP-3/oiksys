# The simulator

What a tool touches of OikSys, on your computer and with **invented data**:

1. **The page around it:** the frame that OikSys puts a tool in ([`oiksys-caja.v1`](../../docs/contracts/oiksys-caja-v1.md)), with the same policy and scripts (`../frame/`), and a small bar with the test person. What stops in it is said on the page and in the terminal.
2. **The identity.** On each request to `/api/<application>/…` it signs a test pass in the shape of [`oiksys.identity.v1`](../../docs/contracts/oiksys-identity-v1.md): RS256, 15 seconds, for that application only. It is checked as in OikSys. The key is made on start and is good for nothing else.
3. **The applications.** They answer the capabilities of the catalogue with the shape of their contracts and the same errors (400, 401, 403, 404, 409, 503). What is not in the catalogue is 404, except a few reads it keeps for trying what is not published yet (`unpublished-capabilities.openapi.json`).
4. **The server of a full module,** with a database that lives in memory: each start is a new one.

`pnpm dev`, in a tool, starts it by itself. To serve it alone, or with the build of one or several tools:

```sh
./devkit simular [folder …] [--puerto 4810]
```

| Address | What it is |
|---|---|
| `/_sim/` | Change the test person or make something fail |
| `/_sim/identidad` | The pass an application receives now. In OikSys it never reaches the browser |
| `/__bloques/<tool>/<lugar>/<id>` | A block, with its size and, in one for a client, its client. With a single tool, its name can be left out |

| File | What it has |
|---|---|
| `people.json` | The test people and their permissions |
| `company.mjs` | The company it plays: the one of the kit, or yours (below) |
| `data.mjs` | The clients, ads and figures. They come from a seed: the same for the same date on any computer |
| `es.mjs` | Everything it writes on the screen, and the names of the invented people and clients |
| `ads.mjs`, `comment-action.mjs` | The answers |
| `bar.mjs`, `shell/bar.js`, `shell/bar.css`, `shell/writing.js` | The bar over a page that somebody is trying (below), and what tells it from the frame that something is half written |
| `page.mjs`, `page.js` | The page around a tool, and what it asks before each request |
| `block-relay.mjs`, `blocks.js` | The page that shows a block, and which reads it lets through |
| `real.mjs` | Reads with real data. **Not usable yet:** it needs a portal in service that gives personal keys ([AGENTS.md](../AGENTS.md), «Real data») |

## Your own invented company

Put a `company.json` beside `installation.json`, or name the file in `OIKSYS_SIM_COMPANY`:

```json
{
  "name": "Taller Roldán",
  "default": "sara",
  "people": [
    { "alias": "sara", "name": "Sara Roldán", "from": "Dirección", "role": "admin", "clients": "*" },
    { "alias": "pablo", "name": "Pablo Gil", "from": "Taller", "clients": ["faro"] }
  ],
  "clients": [{ "alias": "duna", "name": "Bodega Duna" }, { "alias": "faro", "name": "Hotel Faro" }]
}
```

Only invented names. Each alias is 2 to 20 lower case letters, and there are between 2 and 99 clients. A file that is wrong anywhere stops the start and says where. `ana`, `bruno`, `carla`, `ines` and `invitado` keep answering, because the tests of the tools use them, but no list shows them.

## To show a page to somebody who does not program

From code, `start({ bar: true, isolateServers: true })` serves the pages in their frame, with one thin bar on top: whom the page is seen as, the other people one press away, and that the data is invented. Each tab keeps its own person, in `?persona=`.

`mount(folder, { version, dataDir, keepData, restoreData })` puts a page, or another version of it, without stopping:

- What is asked meanwhile waits for the new one, and the open tabs change by themselves. If somebody has written something, the bar offers the new version instead.
- With `dataDir` the data of a full module stays there. The server before stops first, so the folder has one owner at a time. `keepData` runs in between, to make a copy.
- If the new version does not start, `restoreData` runs, the one before goes back and `mount` fails with the reason.

`OIKSYS_SIM_DATABASE` names a folder with an empty database already made. The simulator copies it instead of making one each time, which takes several seconds.

[`tools/ask-a-page`](../../tools/ask-a-page/README.md) is built with this.
