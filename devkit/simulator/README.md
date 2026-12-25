# The simulator

What a tool touches of OikSys, on your computer and with **invented data**:

1. **The page around it:** the styles and the scripts OikSys serves (`/_shell/v1/…`, `/styles.css`), and a small bar with the test person.
2. **The identity.** On each request to `/api/<application>/…` it signs a test pass in the shape of [`oiksys.identity.v1`](../../docs/contracts/oiksys-identity-v1.md): RS256, 15 seconds, for that application only. It is checked as in OikSys. The key is made on start and is good for nothing else.
3. **The applications.** They answer the capabilities of the catalogue with the shape of their contracts and the same errors (400, 401, 403, 404, 409, 503). What is not in the catalogue is 404, except a few reads it keeps for trying what is not published yet (`unpublished-capabilities.openapi.json`).
4. **The server of a full module,** with a database that lives in memory: each start is a new one.

`pnpm dev`, in a tool, starts it by itself. To serve it alone, or with the build of one or several tools:

```sh
./devkit simular [folder …] [--puerto 4810]
```

The page of a build served like this shows no data: outside OikSys its reads are refused. To see data, `pnpm dev`. A block does show them, because the simulator puts it in a frame as OikSys would.

| Address | What it is |
|---|---|
| `/_sim/` | Change the test person or make something fail |
| `/_sim/identidad` | The pass an application receives now. In OikSys it never reaches the browser |
| `/__bloques/<tool>/<lugar>/<id>` | A block, with its size and, in one for a client, its client. With a single tool, its name can be left out |

| File | What it has |
|---|---|
| `people.json` | The test people and their permissions |
| `data.mjs` | The clients, ads and figures. They come from a seed: the same for the same date on any computer |
| `es.mjs` | Everything it writes on the screen, and the names of the invented people and clients |
| `ads.mjs`, `comment-action.mjs` | The answers |
| `block-relay.mjs`, `blocks.js` | The page that shows a block, and which reads it lets through |
| `real.mjs` | Reads with real data. **Not usable yet:** it needs a portal in service that gives personal keys ([AGENTS.md](../AGENTS.md), «Real data») |
