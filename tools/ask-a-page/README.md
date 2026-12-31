# Ask a page

A trial, not part of the product. The owner asks an agent for a page in a chat, opens it in the browser, sees it as two people of an invented agency, asks for a change and sees it in the same tab. What any company would want is in the kit: [its simulator](../../devkit/simulator/README.md). Here is only what this trial needs on our machine.

```sh
tools/ask-a-page/make.sh    # makes the folder, the container and the address, or brings them up to date. It keeps what the pages have
tools/ask-a-page/try.sh     # tries it whole in a browser at the real address, in two to three minutes
```

It needs `box`, Incus and Tailscale, and the address is only for the tailnet, on port 8475.

**To change the place without closing it,** with a new container beside the one in use:

```sh
tools/ask-a-page/beside.sh make    # a copy of the folder, the pages and what people wrote, with the kit of this worktree, on port 8476
tools/ask-a-page/try.sh            # tries that one whole
tools/ask-a-page/beside.sh move    # brings again what the one in use has, and puts the new one at 8475
tools/ask-a-page/beside.sh back    # the one before, as it was. What was made or written after the move stays in the new one
```

**A page runs in its frame,** as in OikSys (`docs/contracts/oiksys-caja-v1.md`), with the bar in the page around it. In `steps.mjs`, `page` is what is in the frame, and `page.around` is the page with the bar.

## For the agent in the chat, in `~/oiksys/notes/ask-a-page`

| Command | What it takes | Seconds |
|---|---|---|
| `./devkit crear NAME --titulo "…" [--completo --alcance persona\|herramienta\|cliente]` | Makes a page, ready to show, without the network | 4 to 9 |
| `./devkit crear NAME --completo --alcance persona\|herramienta\|cliente` | On an existing light page, adds storage and keeps the screen and its tests. Connect the screen to `src/records.ts` when needed. A second conversion is refused | 4 to 9 |
| `./show NAME` | On a copy: the types, the page's own tests, its `steps.mjs` and how it looks as each person. If all is well, puts it in the address, prints one link for each person and leaves the pictures in `pictures/NAME/`. If not, it says why and what is seen stays | 5 to 14 |
| `./show --back NAME` | Restores the previous version in the browser and the working folder. Keeps what people wrote and prints how to recover the discarded folder | 5 to 20 |
| `./show --look NAME` | Only the pictures, of the version that is seen | 4 |
| `./inside COMMAND…` | Any other command, in the container | |
| `./reset` | Leaves only the two first pages. What there was goes to a copy | 11 |

They work from any folder with their whole path, `~/oiksys/notes/ask-a-page/show NAME`.

**`steps.mjs`**, in the folder of a page, does what somebody would do with it, in five or ten lines of Playwright: `export default async function (page, as) { … }`. `./show` runs it with a copy of the data, before the pictures, so nobody sees what it writes. If a step fails, it prints the line, what was on the screen and where its picture is. Without the file, the page is only opened. `./devkit crear --completo` leaves one to change only for a new page.

**The browser** is one Chromium, always open in the container, for one `./show` at a time and with 1.3 GB at most. It does not wait for `box turn`. `try.sh` opens another one, and does.

`jorge.png` is taken at 3440 × 1409 and in dark, as he has it. The others, at 1280 × 800 and in light.

## What is where

| Folder | What it has |
|---|---|
| `host/` | The commands above. They only call the container: nothing of a page runs outside it |
| `place/` | What runs in the container: the server, the browser, how a page is built and shown, and what `try.sh` does |
| `pages/` | The two first pages |
| `guide/` | What the agent of the chat reads: `agent.md`, which is the `CLAUDE.md` of the folder, how a page is made, and the list of what the agency already has. `beside.sh` puts the first two there. The list has what was made since: copy it by hand, also to `ask-a-page-brief`, from where `./reset` takes it |
| `company.json` | Agencia Tejado, invented |

The kit goes into the container read only. The versions shown and what people write are outside it, so a restart or a new container loses nothing. Each container has its own folder for them: `incus config device get CONTAINER place source`.
