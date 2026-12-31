# Making a page

The short version of the kit, for this folder. The long one is `AGENTS.md`: open it only for what is not here.

Every command by its whole path, wherever you are: `/home/dev/oiksys/notes/ask-a-page/devkit`, and the same with `show` and `inside`. Below, `./devkit` and `./show` for short.

## 1. Create it

| What he needs | Command |
|---|---|
| Nothing is kept: it works something out, or writes a text or a sheet | `./devkit crear <name> --titulo "<Title>"` |
| Something is kept, and the whole team sees the same | the same, with `--completo --alcance herramienta` |
| Something is kept about a client, and only who has that client sees it | the same, with `--completo --alcance cliente` |

**A page that keeps nothing, and now he wants it kept:** the same command, with the name it has and `--completo --alcance …`. It adds what is missing and leaves your screen, your words and your tests as they were. Then the screen reads and writes with part 3.

`<name>` in lower case with hyphens. The page is `herramientas/<name>/`. Change only:

- `oiksys-modulo.json`: `titulo`, `descripcion` (one sentence: what it solves, with the words of whoever would look for it), `dueno` (`Jorge`, `jorge@tejado.test`), and in a page that keeps something `datos_propios.que`, `datos_personales` and `retencion_dias`: each row is deleted by itself that many days after it was written. It is a year if you say nothing, and 3650 at most. Telephones or accepted offers need more than a year; who closed the office, less. If it does not read the clients, `capacidades` and `permisos` are `[]`, and in a page made without `--completo` the example that reads them goes away: `src/data.ts`, `src/home-block.tsx`, `blocks/`, and the tests of `src/App.spec.tsx`, where yours go.
- `src/App.tsx`, the screen, and `src/es.ts`, every word that is read on it. The title of the tab is in `index.html`.
- `src/logic.ts`, if it works something out, with one test of it.
- `steps.mjs`, what somebody does with it (part 6).

## 2. The clients of whoever is looking

```tsx
const clients = useCapability("bff.my-clients", {});   // idle | loading | error (error.noAccess) | ready
clients.status === "ready" && clients.data.clients   // [{ id, name }]: only the ones that person sees
```

A page that offers clients to choose from takes them from here, never written by hand. A page made without `--completo` comes with `bff.clientes`, which gives the same: leave it.

**Who is looking, and the team:** `useCapability("bff.my-name", {})` gives `{ id, name }`, and `useCapability("bff.my-team", {})`, `{ people: [{ id, name }] }`: whoever is looking and their colleagues. So never ask «¿Quién eres?», nor write the names of the team by hand.

Each one that the page uses is in `capacidades` of `oiksys-modulo.json`, as `{ "id": "bff.my-name", "version": "1" }`, and needs nothing in `permisos`. These are all that a page can read of the company today.

## 3. What people write

`useRecords<T>()` of `src/records.ts` gives `records` (`null` while they load), `error`, `retry`, `add(row)`, `change(id, { only what changes })` and `remove(id)`. Each row is a small object of up to 4,000 characters. What one person writes appears to the others within seconds. Do not touch `server/`, `records.ts` nor their tests.

With `--alcance cliente`, `useClientRecords<T>(clients)` of the same file gives the rows of all the clients together: `clients`, the ones of part 2, or `null` until they are known. `records`, each with its `client`; `missing`, the clients whose rows this person may not see here (say which: without them a total is not a total); `error`, if they could not be read now: what was there stays; `retry`, `add(client, row)`, `change(id, values)` and `remove(id)`.

- What is written stays if saving fails, and the page says so: `add`, `change` and `remove` throw.
- `change` takes only the fields that change: if two people touch the same row at once, what each one wrote stays.
- A `<form>` with `onSubmit` and `event.preventDefault()`, so that Enter saves too. Without an `action`.
- Deleting asks first, in the same place.
- Dates as `2026-12-31` in the row, and «mañana» or «31 de diciembre» on the screen.

## 4. The pieces

All from `@oiksys/ui`. Icons from `lucide-react`. Nothing else is installed.

```tsx
<Button variant="primary|secondary|ghost|danger" size="md|sm|icon">   // one primary in each screen
<Label>Día<Input type="date" value onChange /></Label>   <Textarea />   <Checkbox checked onCheckedChange />
<Select value onValueChange><SelectTrigger><SelectValue placeholder="Elige un cliente" /></SelectTrigger>
  <SelectContent><SelectItem value="…">…</SelectItem></SelectContent></Select>
<Segmented label="Tipo" options={[{ value, label }]} value onValueChange />   // two to five choices: better than a Select
<FilterSearch value onValueChange placeholder="Buscar" />   // from fifteen rows on
<Table><TableHeader><TableRow><TableHead>…</TableHead></TableRow></TableHeader><TableBody>…<TableCell numeric>
<Badge tone="neutral|good|warn|bad" dot>Con retraso</Badge>   <Avatar><AvatarFallback>NV</AvatarFallback></Avatar>
<Lead>…</Lead>   // the ground of what leads the page: one in each screen
<Card padding="md|sm|none">   <Skeleton className="h-40" />   <Dialog><DialogContent><DialogHeader><DialogTitle>
<EmptyState icon={<X />} title description action={<Button/>} tone="empty|error" />
<Toaster />   toast({ title: "Copiado" })
```

Classes: grounds `bg-bg` `bg-surface` `bg-surface-2`; ink `text-fg` `text-fg-2` `text-bad` `text-good`; sizes `text-hero` (the name of the page) `text-h1` `text-lead` (sections) `text-base` (16 px, what is read) `text-b` (14 px, its second line); `px-page` at the sides. The rest, the classes of Tailwind. Hours, and dates in a column, in `font-mono`. Never a colour, a font or a shadow by hand: light and dark come by themselves.

**It looks like OikSys,** as Jorge asked today. In light, what leads is on the blue of the brand. In the dark every ground is black or grey, and the cyan is only a thin line. `<Lead>` already does both: put no colour of your own under anything.

The first lines of every page: `<div className="mx-auto grid max-w-[1240px] min-[1600px]:max-w-[1800px] gap-8 px-page pt-10 pb-16"><h1 className="text-hero leading-tight font-bold tracking-tight [font-stretch:115%]">{es.title}</h1>…`. What leads: `text-[clamp(32px,5vw,56px)] leading-[1.02] font-extrabold tracking-tight [font-stretch:115%]` inside a `<Lead>`. Fields and buttons, `h-11`.

**The page runs in a closed frame, the same as in OikSys.** What that means:

| He wants | Do this |
|---|---|
| Copy a text | `navigator.clipboard.writeText(text)` in the `onClick`, then say «Copiado» in the same button |
| Take a table to a spreadsheet | The same, with the columns separated by tabs. A file to download is refused |
| Print, or a PDF | `window.print()` in the `onClick`, with `print:hidden` on everything that does not go on the paper |
| Remember something | `useRecords()` (part 3). `localStorage` is lost when the page is closed |
| Ask «¿Seguro?», or say something | `Dialog` or the page itself. `confirm()` and `alert()` do not open |
| Go to another page | Refused: write the address as text, with a button that copies it |

If the page does something of the ones that are refused, he reads why under it, and `./show` prints a line with «⚠» and what to use instead: correct it before you show it.

## 5. How it has to look

The judge is a person who looks for three seconds. **The page you would make without thinking is a title, a grey line and equal rows. Do not make that one.**

- **One thing leads, by a lot:** what he came for, on top, at least twice as large as anything else, in the `<Lead>`, with the only primary button. In a page that writes a name, the name. In a list of what is lent, what is late.
- **The whole width of a computer.** Two unequal columns, about 2 to 1: what he does on one side and what comes of it on the other, changing while he writes. Never a narrow column beside an empty half. `lg:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]`. **Jorge looks at it at 3440 × 1409 px and in the dark:** from `min-[1600px]:` on, what was below goes beside, in a third column, and what leads grows (`min-[1600px]:text-[80px]`).
- **Space instead of boxes.** `gap-2` or `gap-3` inside a group and `gap-12` between groups. No box inside a box, no line between rows that already have air.
- What is read is `text-base`, its second line `text-b text-fg-2`. No labels in capitals, no small grey text that explains.
- **People have a face:** an `Avatar` with their initials beside a sentence, «Luis la tiene desde el lunes».
- It is useful from the first second: something is already chosen, and the result is in sight. If it is still empty, it offers the first step with its button, not a grey sentence.
- Different things look different: a figure large, dates by day, what somebody said as a sentence with its time.

**Words:** as one colleague would say it. «Nora espera tu respuesta», not «Estado: pendiente». No sentence that explains the title over it. Unknown is «—», never zero.

## 6. Its tests, and its steps

The page comes with tests that already pass. Keep them passing instead of writing them again: with clients, leave `View({ state })` exported from `App.tsx` and the texts `none`, `noAccess` and `down` of `es.ts`. Add only one, for what the page works out.

**`steps.mjs` is somebody using it,** in every page, also in one that keeps nothing. Five or ten lines: choose, write, press, see what comes of it. `./show` does them on a copy of the data, so nothing of yours stays, and takes the pictures afterwards. The copy has what people have already written, and tomorrow it has more: write with names of your own, look only for those, and never count on an empty page or on a total. A change of the page changes its steps too.

```js
export default async function (page, as) {   // Playwright. as("luis") opens it as another person
  await page.getByRole("button", { name: "Nora", exact: true }).click();
  await page.getByLabel("Horas").fill("1,5");
  await page.getByRole("button", { name: "Apuntar" }).click();
  await page.getByText("1,5 h").first().waitFor();
}
```

## 7. Before showing it

`./show <name>` tries the types, the tests, the page as each person and the steps, in about 10 seconds. If something fails, it says what, and he goes on seeing the version before. If not, look at `pictures/<name>/jorge.png`, which is his screen, and, if the page reads the clients, `luis.png`. In each one: is the first thing you see what he came for? Is there an empty half, a cut word, a grey page? Is it still true for Luis, who sees three clients and not five? Correct the worst, once, and show it to him.

An example of each kind to look at, if you need it: `herramientas/mis-clientes-de-diseno/src/App.tsx` and `herramientas/material-prestado/src/App.tsx`.
