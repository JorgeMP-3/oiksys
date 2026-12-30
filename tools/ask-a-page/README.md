# Ask a page

A trial, not part of the product. The owner asks an agent for a page in a chat, opens it in the browser, sees it as two people of an invented agency, asks for a change and sees it in the same tab. What any company would want is in the kit: [its simulator](../../devkit/simulator/README.md). Here is only what this trial needs on our machine.

```sh
tools/ask-a-page/make.sh    # makes the folder, the container and the address, or brings them up to date. It keeps what the pages have
tools/ask-a-page/try.sh     # tries it whole in a browser at the real address, in about 45 seconds
```

It needs `box`, Incus and Tailscale, and the address is only for the tailnet, on port 8475.

## For the agent in the chat, in `~/oiksys/notes/ask-a-page`

| Command | What it takes | Seconds |
|---|---|---|
| `./devkit crear NAME --titulo "…" [--completo --alcance persona\|herramienta\|cliente]` | Makes a page, ready to show, without the network | 4 to 9 |
| `./show NAME` | Checks the types and the page's own tests. If all is well, puts it in the address and prints one link for each person. If not, it says why and what is seen stays | 4 to 10, or 13 if its server changed |
| `./show --back NAME` | Puts the version before. What people wrote stays | 2 |
| `./show --look NAME` | Waits for a turn and takes a picture as each person | depends on the queue |
| `./inside COMMAND…` | Any other command, in the container | |
| `./reset` | Leaves only the two first pages. What there was goes to a copy | 11 |

`./show` also leaves pictures if this machine has a turn free for a browser.

## What is where

| Folder | What it has |
|---|---|
| `host/` | The commands above. They only call the container: nothing of a page runs outside it |
| `place/` | What runs in the container: the server, how a page is built and shown, and `try.mjs` |
| `pages/` | The two first pages |
| `company.json` | Agencia Tejado, invented |

The kit goes into the container read only. The versions shown and what people write are in `~/oiksys/notes/ask-a-page-place`, outside it, so a restart or a new container loses nothing.
