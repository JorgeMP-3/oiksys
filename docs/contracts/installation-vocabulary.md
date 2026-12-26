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
restart when changing these installation files. Once the administrator saves
[company settings](oiksys-company-v1.md), the saved noun takes precedence, including
an explicit reset to the original wording. Changes through the page need no rebuild or restart.
Each new document keys its module graph with the current vocabulary. The server serves
previous versions of that vocabulary while their revisions are retained.

The Spanish string catalogues of the frame, the server menu and local administration use
`public/_frame/v1/client-words.js`. Write ordinary text such as `"Nuevo cliente"` and
`"Nombre del cliente"` in those catalogues. They become “Nueva comunidad” and “Nombre de la comunidad”.
The helper covers the articles, contractions and adjectives used by the frame. Use `agree(m, f)` for a
pronoun or adjective that stands alone. For a template containing the noun, use the `phrase` tag
so that only its literal parts change. Expressions, names from the directory, text supplied by an
application, routes, keys and permissions retain their original meaning.

This is a vocabulary setting for the interface. It does not change the schema, the IDs of clients
or the access an application requires. Independent applications supply their own wording.

Run `OIKSYS_WORDS_PREVIEW=/tmp/words.md node --test tests/installation-vocabulary.test.mjs`
for a Markdown table of all affected phrases with “paciente” and “comunidad” side by side.

## Directory and application icons

The optional `installation.clientIcon` and `installation.applicationIcons` in `site.json` choose
icons by name from `src/icons.mjs`, for example `"clientIcon": "paw", "applicationIcons": {"appointments": "calendar"}`.
An unknown or absent name leaves the directory folder or the generic application grid.
These are names from the shipped set. The installation cannot provide SVG markup in a menu.
