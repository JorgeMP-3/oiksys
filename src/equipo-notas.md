# Who else sees a client: notes for the builder

`cliente-equipo.html` is the page of a client that Jorge accepted, with one thing more in its left column: the colleagues who see that client. Drawn on 31 December, because Nora looked for one to pass them a call and neither the page nor her agent could say it.

States: `#tres` (as it opens), `#uno`, `#nueve`, `#solo`, and with the list open, `#tres.luis` (Luis pressed) or `#tres.lista` (the line pressed). Look at 3440 × 1409 dark first, then 1440 × 900 and 390.

## What it says

- **Who:** everybody of the team who sees that client now, without whoever looks (rule of the Home chat, 31 December, 19:18). The words are «lo ven», never «lo llevan»: a permission does not say who is in charge. Not a guest, nor whoever has left.
- **The order is what helps to choose:** first whoever did something here last, then the rest by name. What they did is only what this page already has for whoever looks: who uploaded or answered a piece, who confirmed a text, who asked, who moved an appointment. No new reading for it, and nothing that whoever looks may not see. Without anything, only the name.
- «También lo ven» · «También lo ve» · «Solo lo ves tú. Marta puede dárselo a alguien más.» (whoever administers, by their name). If the list could not be read, nothing is drawn: never «Solo lo ves tú».

## Where it goes

Between whom to call there and the next appointments. **Nothing of the accepted page moves** on a computer, and `equipo-uso.mjs` measures it: the group takes the room that is empty. On a phone there is one column, so what comes after goes down by one line.

| Window | Form |
|---|---|
| With height (over 960 px, or 1200 from five people) and two or more | «También lo ven» and faces of 58 px, 66 in the window of 2200 or more, four in a row, with the first name under each one. Up to 12; with more, 11 and «y N más», which opens the list |
| Without that room, a phone, or only one | One line that is a single button: up to three faces and «Nora, Luis y Marta», or the first two and «y 7 más». One colleague, with name and surname |

The drawing has a bar of 32 px at the top that the product does not have, so there is more room than here at 1280 × 720.

## When a face is pressed

The list of all opens beside the column, with that person marked. On a phone, from below. Each row has the face, the name and the last thing they did here: that is what says to whom the call goes. The line opens the same list with nobody marked. There is nothing to press in it.

- The focus goes to the row of whoever was pressed, or to the list when the line was pressed. Esc or a press outside closes it, and the focus goes back to the face.
- **No address and no telephone of a colleague** (Home chat, 31 December, 19:43: the contract of the team says «one line, never an address», and Jorge has not been asked). When a company has Slack connected, a button in the row will open the conversation with that person there. Nothing is built for it now.

## What is needed

| | Today | |
|---|---|---|
| Names and faces | `request-areas` gives whom one may ask, that is fewer people than the ones who see the client. `people?ids=` gives the photo | One reading for each client with the rule above |
| The last thing that each one did | The page already reads it: pieces, texts, questions and appointments | Nothing new |

## Not worth building

Who had it before, who is in charge, a page of who sees what, and whether somebody is at their desk.

## Added on the night of 31 December: its folder, and to ask

Both come from the day of Bea and Nora (`~/oiksys/notes/night-0101/bea-nora.md`): four times in a day they needed a file and nobody knew where it was, and Bea passed «Preguntar» three times before seeing it.

- **«Su carpeta»,** beside the logo. There is room there in the four windows, and nothing of the column moves. In the page that is built, the three dots are above, at the right: the link goes at the foot of the logo.
  - It is the address of the last confirmed note of this client called «Su carpeta». Only if it begins with `https://`. The title of the link says where it goes, so that it is seen before pressing.
  - OikSys stores nothing and asks the store nothing: whoever has no access there sees it there.
  - With no note, nothing comes out. «Su carpeta» is one more of «Aún no sabemos», with «Escribirlo», and that is how it is learned that it can be put.
- **«Preguntar»,** beside the search of «Lo que sabemos». One asks what one has looked for and not found, and there it is always in sight. What was written in the search goes into the question. The question itself, and to whom, is the one that exists.
