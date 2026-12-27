# Installation vocabulary in Spanish

`site.json` may set a noun under `installation`, alongside `name` and `theme`.

```json
{
  "installation": {
    "clientNoun": { "singular": "comunidad", "plural": "comunidades", "gender": "f" }
  }
}
```

Omit `clientNoun` for the original cliente/clientes wording. Both forms are required, in lower case,
up to 40 characters each, with single spaces or hyphens between words. Gender is `m` or `f`.
Invalid settings stop the build and server. Use the same installation for both and rebuild and
restart when it changes.

The Spanish string catalogues of the frame and the server menu use
`public/_frame/v1/client-words.js`. Write ordinary text such as `"Nuevo cliente"` and
`"Nombre del cliente"` in those catalogues. They become “Nueva comunidad” and “Nombre de la comunidad”.
The helper covers the articles, contractions and adjectives used by the frame. Use `agree(m, f)` for a
pronoun or adjective that stands alone. For a template containing the noun, use the `phrase` tag
so that only its literal parts change. Where “cliente” is a person from outside who signs in, and not one of the list,
use `invited("Los clientes pueden entrar", "Las personas invitadas pueden entrar")`: a work does not sign in, so a
company with a noun reads the second text. Expressions, names from the directory, text supplied by an
application, routes, keys and permissions retain their original meaning.

The rest of the texts of OikSys get the same word, each where it is written:

- **The settings of Administración and the contents** (`content/`: the guides, the sheets of the applications and
  “What lives where”) pass through `clientText` on the server or in the build.
- **The pages of a module** take `clientText`, `phrase`, `agree` and `invited` from `globalThis.oiksysWords`, which
  `/_shell/v1/marca.js` gives only when the installation has a noun ([`oiksys-shell.v1`](oiksys-shell-v1.md)).
  `modulos/equipo/web/words.js` is how Administración asks for them.
- **A script outside the frame** marks the whole text, `"Clientes y ventas"/*installation.clientNoun*/`, and the
  build writes it with the noun. It is for a constant with nothing put in; anything else uses the functions. A second
  text after the mark, `/*installation.clientNoun "Persona de fuera"*/`, is the one for a person who signs in.

This is a vocabulary setting for the interface. It does not change the schema, the IDs of clients
or the access an application requires. What the installation writes itself keeps the words it was written with: the
names and descriptions of `roles.json`, its news and its own pages. A role called “Cliente” may be the person who
pays for the work in a company whose noun is “obra”. Independent applications supply their own wording. “Cliente” as a
technical term (the registration of an OAuth client) is not the company's word and stays.

Run `OIKSYS_WORDS_PREVIEW=/tmp/words.md node --test tests/installation-vocabulary.test.mjs`
for a Markdown table of all affected phrases with “paciente” and “comunidad” side by side.
`tests/work-words.test.mjs` opens every page of three companies as each of their people, and fails where “cliente” is
still said.

## Directory and application icons

The optional `installation.clientIcon` and `installation.applicationIcons` in `site.json` choose
icons by name from `src/icons.mjs`, for example `"clientIcon": "paw", "applicationIcons": {"appointments": "calendar"}`.
An unknown or absent name leaves the directory folder or the generic application grid.
These are names from the shipped set. The installation cannot provide SVG markup in a menu.
