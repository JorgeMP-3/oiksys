---
name: oiksys-design
description: Design or change a screen of OikSys (the portal, a page of an application, a tool) so that it shows the work, says what matters first and is not a list of links. Read it before writing the HTML or CSS of a page or block, and again to judge its picture.
---

# Designing a screen of OikSys

OikSys is where a company works: account managers, designers, shop assistants. They open it twenty times a day, between two other things. They are not programmers.

**The computer comes first** (the owner, 30 December 2026). His own window measures 3440 × 1409 px, in dark. A screen is drawn for it and for 1440 × 900, then for 1280 × 720, and last for a phone of 390.

The screens before this guide passed every test and nobody liked them. **The judge is a person who looks for three seconds.**

## 1. Five lines before any code

1. **Who and when.** «Marta, account manager, two minutes before the client calls.»
2. **The lead.** What matters most to them today: a decision, something late, a change in a figure, the newest work. A fact («the poster is for tomorrow»), not a section («Pieces»).
3. **The picture.** What can be *seen*: a piece, a website, a place, a face. If the data has none, say so in the pull request.
4. **The order.** Three or four things support the lead. The rest is small, at the end.
5. **The page I refuse.** The one you would make without thinking, usually a title, a grey line and equal rows with an icon and «Abrir».

Sketch the first screen in boxes at 1440 × 900, twice, with a different lead. Build the one where it is found faster.

## 2. What is decided here, and what only opens

Nothing is built here that another program already does (the owner, 30 December 2026). Each thing is one of three:

- **Decided here:** answering a request of another area, yes or no to the exact change that an agent proposes, writing or confirming what is known of a client.
- **Decided by an application of OikSys,** in the layer of move 4: it sends the picture and the words of its buttons, «Aprobar» among them, and keeps the permission and the record.
- **Decided in an outside program:** the same picture and sentence, and **one** button that says where it goes, «Abrirla en Plane». Never «Aprobar» if it only opens another page.

## 3. Eight moves

**1. One thing leads, by a lot.** At least twice the area of anything else, on the only ground of strong colour. Its picture, its sentence and its button are seen without scrolling, also in a window 720 px high. If nothing is urgent, the newest work leads, just as large.

**2. The work is seen.** A piece, a website or a product appears as its picture wherever it is named: big where it is decided, a tile in a group, never under 60 px in a list. In its true proportion, and never cropped where somebody has to approve it. Without a picture, draw its frame ([pieces.md](pieces.md)). Never a stock photo, a gradient or an invented image.

**3. What waits stays beside what is open.** A list that does not move, 330 to 440 px wide, and what is chosen in it, large, changing in the same place. Once solved, the next one opens by itself. On the page of one thing, who it is stays still on one side, what is known of it on the other, and the work passes between.

**4. A piece opens over the page,** nearly as large as the window, with what was said of it beside. «1 de 3» and ← → pass through the series, the version before is seen in the same place, and Esc leaves everything where it was. What was decided stays, with the next one a press away.

**5. People have faces.** Who made it, who has it, who is waiting: a photo if there is one, initials for whoever prefers them, in a circle of 32 px or more, beside a sentence: «Nora espera tu respuesta desde ayer».

**6. The answer, not the door.** «Campañas · Abrir» fails when the data says «Cartel de Reyes, para mañana». Ask of every link: could what is behind it be here, in one line? Then that line is the link.

**7. Different things look different.** Pieces are rows of one height and mixed proportions. One figure is large, with its change in words. A day is a ruler of hours, with now marked. What somebody said is a face, a sentence and a time. A thing with neither picture nor face is its date, as the leaf of a calendar. Neighbouring blocks never share a form.

**8. A button is a decision.** The whole row or tile is the link, without «Abrir», «Ver» or an arrow. A button is for what changes something, and for the lead, and has its key written on it. What it sends waits six seconds with «Deshacer», instead of asking «¿Seguro?», and says «Aprobado» only once it is. A double click decides once, nothing written is lost, and what is put off can be brought back.

**An empty place offers the next thing,** in the words of their work: «Nadie ha escrito aún qué le gusta a este cliente. **Escribirlo**». If they can do nothing there, leave the block out. What could not be read is not empty: say so, with «Reintentar».

## 4. How it looks

Lines are the last resort.

- **Ground, not boxes.** A column or a band of colour that reaches the edges, not a card. No border round a group, and no box in a box.
- **The whole width.** On a computer, two or three unequal columns, with the lead in the widest. From 2200 px, what was below goes beside, and all is seen without scrolling: larger work, not larger margins. Never rows beside an empty half.
- **Uneven space.** 8 or 12 px inside a group, 48 between groups.
- **What is read is 16 px,** and its second line 14, in `--ok-fg-2`. Small grey text is explaining: delete it.
- **One strong voice.** The heavy, wide Archivo is for the name of the page and the lead: 40 to 110 px on a computer, up to 44 on a phone. The titles of sections stay under 30. No labels in capitals. JetBrains Mono for hours, dates in a column, keys and codes.
- **It looks like OikSys** (the owner, 30 December 2026: «que se mantenga el estilo original»). The ground of the lead is `--ok-hero`: in light the brand blue, large and once; in dark the night, where every ground is neutral and cyan is only a thin line or a small mark. None in a form or Administración.
- **The colour of a client stays in its logo and its pieces.** It is never a ground.
- **Little colour besides.** The links of a row have the colour of the text. Green, amber and red only say how something is, with the word beside. Icons, only where there is no picture, face or figure.
- **Square corners, and no colour, font or shadow by hand.** They come from the tokens, which a page reads and never defines. Changing them is for the owner.

## 5. People and agents

Which of the two did it must be plain before reading. **A person is a circle,** with a face. **An agent is a square** with the agents' piece of the OikSys mark: never a photo, a human name, a robot or a star. It carries the small face of its person, and in words, «El agente de Marta».

What it did goes among what people did, not in a section «IA». What it asks for comes ready: the answer already written, with who said it and when, to send or change in place; or what there is beside what there would be. As the lead of Inicio, on black.

## 6. Words

In Spanish, short, as one colleague would say it to another.

- The fact, not the category: «Nora espera tu respuesta», not «Responsable: Nora · Estado: pendiente».
- Dates as people say them: «mañana», «el jueves». The exact one, in `<time datetime title>`.
- A figure with what it is compared with. Unknown is «—», never zero.
- No sentence that explains the title above it, and no word of the inside: module, installation, permission, synchronise.
- Only what the data says. Never an invented figure, quote or urgency to fill the lead. A title written by a rule is the name as given and the date: «Cartel de Reyes, para mañana».

## 7. Look before you deliver

Open it with data that looks real in those four windows, the owner's first. Look at *the picture*, not the code. Then use it with the keyboard alone.

1. **Three seconds.** Reduce it to a quarter. Is what you see first the lead of your five lines?
2. **Without reading.** Blur it. Can you still tell what this company does? All grey bars: the pictures and the forms are missing.
3. **Another client.** Change the name at the top. If the page is still true, it says nothing about this one.
4. **Take one away:** the weakest icon, grey sentence, line or box.
5. **Would they turn the screen towards their client?** Change what would embarrass them.

Then the floor: light and dark, movement that only answers a press, focus in sight, 44 px to touch, `alt` that says what is seen, contrast, long names, no picture, and none, one and forty things.

Correct the worst and take the picture again, **at least once.**

## Only when you need it

- [screens.md](screens.md), to lay out a whole page: four first screens.
- [pieces.md](pieces.md), to write its CSS: sizes, classes and the pieces that the frame lacks.
- [people-and-agents.md](people-and-agents.md), if something on it was done or asked by an agent.

**Keeping it.** Whoever changes how OikSys looks changes this guide in the same pull request. When the owner does not like something, the rule that avoids it comes in here and a weaker one goes out, to stay under 1,650 words.

**Where it comes from.** Ideas, not text, of [`frontend-design`](https://github.com/anthropics/skills/tree/main/skills/frontend-design), Anthropic, Apache-2.0, and [`interface-design`](https://github.com/Dammyjay93/interface-design), Damola Akinleye, MIT.
