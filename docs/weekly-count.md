# How much it is used, every Friday

At 18:00 every Friday, by the clock of the company, each owner gets this mail. It is for knowing whether people come back to OikSys without being told.

> **Cuánto se ha usado OikSys esta semana**
>
> ```text
> Del viernes 8 de enero al viernes 15 de enero, a las 18:00.
> Entre paréntesis, la semana anterior, desde el martes 5 de enero.
>
> Respuestas escritas: 9 (4)
> Veces que las leyó un agente: 14 (2)
> Preguntas hechas: 5 (1)
> Preguntas contestadas: 4 (1)
>
> Personas que entraron: 3 (3)
> Y en dos días distintos o más: 2 (1)
>
> En las personas no contamos a quien es propietario.
>
> Son solo totales. Lo que cada persona lee en la página no se apunta, así que aquí no sale.
> ```

## Turn it on

It is off. **The people of the company have to know it first,** so the command shows some words to tell them and asks whether they do:

```sh
sudo deploy/server/oiksys weekly on
```

Nothing from before that moment is counted, so the first mail can be of a few days, and says from which one. `sudo deploy/server/oiksys status` says whether it is on, when the last one left and, if one did not, why. `weekly off` ends it.

## What each figure is

| | Counted | Not counted |
|---|---|---|
| **Respuestas escritas** | A new text, by hand or by approving the draft of a question, on the day of the approval | A correction, and a text that has been deleted since |
| **Veces que las leyó un agente** | Each time that an agent was given one or more texts | A list of clients, or a client without texts |
| **Preguntas** | Asked, and approved with an answer, also if they were deleted later | A draft |
| **Personas** | Who signed in, and on how many days of the company | The owners, and whoever only used their agent |

A sign-in lasts eight hours, so each day of use has its own. The week before is counted again each time: if one of its texts is deleted, its figure goes down.

## What it reads and what it leaves

It asks both databases for totals, without being able to change them, and for the address of the owners who are still active. No name, text or question comes out. The mail goes through the relay of the invitations. In `/var/lib/oiksys-weekly/` stay only since when it counts, the identifiers of the owners, the date of the last mail and, if one failed, why, without the address. The totals are only in the mail. **With three people a total can still point at one of them:** it is for deciding about OikSys, not about a person.

## When something fails

`oiksys-weekly.timer` runs the program of the installed release every hour, and it does nothing if the mail of the last Friday has already left. So a server that was off, a closed portal or a relay that does not answer only make it late, with the same figures. If the relay goes quiet when it already has the message, it is not sent again, and `status` says that nobody knows whether it arrived. If it refuses the address of one owner, the others get it, and both `status` and the last line of their mail say so.

- **An update** goes on. **A rollback** to a release without it says that the mail stops.
- **Another company installed on the same server** begins with it off, because nobody has told its people. It is another one when it shares no owner with the one that turned it on, and each installation makes its first owner anew, also for the same person. A second owner changes nothing. Changing all of them at once turns it off. If the other company turns it on, the first one has to turn it on again when it comes back.
- **A restore on the same server** goes on, and never repeats a Friday. **On another server** nothing is sent until somebody turns it on there, because these settings are outside the installation. `restore` says it when it ends. A clone of the whole disk does write: run `weekly off` in it.

`python3 deploy/server/test/weekly.py` tries the mail, and `tests/weekly-count.test.mjs` what is counted.
