# People and agents on one page

Read it when something on the page was done or asked by an agent. OikSys is for people and for the agents that work for them. A page where an agent did something and nobody can see it hides half of what happened.

## The sign

- **A person is a circle,** with a photo or initials.
- **An agent is a square** with the agents' piece of the OikSys mark, always the same, whatever program it is. Never a photo, initials, a human name, a robot, a star or an emoji.
- **Whose it is.** The face of its person, small, on the corner of the square, and in words: «El agente de Marta». One that works for the whole company has no face: «Agente de la empresa». The name that the program gives itself is a detail, in quotes («Claude»).

```html
<p class="x-who">
  <span class="ok-agent is-m"><svg viewBox="6 6 88 88" aria-hidden="true"><path d="…"/></svg><span class="ok-face is-s" aria-hidden="true">M</span></span>
  <span>El agente de Marta propone un cambio.</span>
</p>
```

The path is the one of `.ok-piece-agents` in `/_frame/v1/brand/oiksys-mark.svg`: copy it, do not draw another. `agentFace()` of `faces.js` draws it in a page of the portal; the styles are in `pieces.css`. The words beside it say the same for whoever does not see it.

## What it did

In the third person and the past, with its object: «El agente de Marta ha leído las tres últimas campañas». Never «yo», «he pensado», «¡Listo!», a greeting, or an opinion as if somebody held it.

## What it asks for

The exact change, not a summary: what there is now and what there would be, one beside the other, and why in one sentence, with what it read. It is a proposal until a person says yes, and it looks like one: a dashed edge and the word «Propuesta», or the whole lead on black when it is what is open in Inicio.

When somebody asked a question, what the agent hands in is the answer, written: the words, who said that and when, how many people will read it, and «Enviársela a Luis» or «Cambiarla», which lets the person correct it there.

```html
<dl class="x-change">
  <div><dt>Ahora</dt><dd>Horario: de 9 a 14</dd></div>
  <div><dt>Propuesta</dt><dd>Horario: de 9 a 14 y de 17 a 20</dd></div>
</dl>
<p class="x-do">
  <button class="ok-btn is-primary" type="button">Aceptar el cambio</button>
  <button class="ok-btn" type="button">No</button>
</p>
```

After the yes, the change belongs to the person: «Marta lo aceptó ayer. Lo propuso su agente».

## Its place

Among the people, in the same list and by the same order. It leads only if what it asks for is what matters most. Several small things of one agent are one line: «y 4 lecturas más».
