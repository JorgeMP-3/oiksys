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
Invalid settings stop the build and server.

**Whoever administers changes the noun in Administración › Empresa**, or with
[`oiksys company --client-noun`](../install.md#change-the-name-the-logo-or-the-word-for-clients) on the server
([`oiksys-company.v1`](oiksys-company-v1.md)). The one in `site.json` is the first one, and `install --client-noun` chooses
it. The three refuse the same.

**The pages have the noun written since they were written**, and the build leaves it in `client-noun.json`, beside them. The
server puts that one in the menu and in everything else it writes, so a portal never says two words. A change in the portal
writes the pages again and turns to them at once. With a noun written by hand in `site.json`, the portal writes them when it
starts, before it answers anybody. If they cannot be written it opens with the ones it has, says so in its log and goes on
trying.

The Spanish string catalogues of the frame and the server menu use
`public/_frame/v1/client-words.js`. Write ordinary text such as `"Nuevo cliente"` and
`"Nombre del cliente"` in those catalogues. They become “Nueva comunidad” and “Nombre de la comunidad”.
The helper covers the articles, contractions and adjectives used by the frame, and what changes with the sound of
the noun: “Trabajo e inquilinos”, “webs u obras”, and “el aula”, “del aula”, “un aula” but “las aulas”. Use `agree(m, f)` for a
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
  `deploy/appointments/server/es.mjs` is how Citas asks for them.
- **A script outside the frame** marks the whole text, `"Clientes y ventas"/*installation.clientNoun*/`, and the
  build writes it with the noun. It is for a constant with nothing put in; anything else uses the functions. A second
  text after the mark, `/*installation.clientNoun "Persona de fuera"*/`, is the one for a person who signs in.

This is a vocabulary setting for the interface. It does not change the schema, the IDs of clients
or the access an application requires. **What the installation writes itself is read letter by letter:** its name, its
addresses, the names and descriptions of `roles.json`, its news and its own pages. A company called “El Cliente Azul”,
at `portal.cliente.example`, is read so with any noun. For that, the noun goes into a text of ours first, while it
still says `{company}` and `{installation.origin}`, and the name and the addresses go in after it: never pass a text
through `clientText` once they are in place. The noun is not put inside an address either. A role called “Cliente” may be the person who
pays for the work in a company whose noun is “obra”. An application this repository does not include supplies its own wording. “Cliente” as a
technical term (the registration of an OAuth client) is not the company's word and stays.

Run `OIKSYS_WORDS_PREVIEW=/tmp/words.md node --test tests/installation-vocabulary.test.mjs`
for a Markdown table of all affected phrases with “paciente” and “comunidad” side by side.
The same file reads every text written with the noun, also the ones that are hardly ever seen, and fails where something
beside it does not agree. `tests/work-words.test.mjs` opens every page, menu and dialog of three companies called “El
Cliente Azul” as each of their people, in one of them with Citas. It fails where “cliente” is still said, where something does not agree, where the
noun got into what the company wrote, and where a portal built with one noun and started with another still says the first. Only
the question of Administración › Empresa, where the word is chosen, and its answers are known to say the others.

## Directory and application icons

The optional `installation.clientIcon` and `installation.applicationIcons` in `site.json` choose
icons by name from `src/icons.mjs`, for example `"clientIcon": "shop"` or `"paw"`, and `"applicationIcons": {"appointments": "calendar"}`.
An unknown or absent name leaves the directory folder and, for an application, the drawing it already has.

Each application that comes with OikSys has its own, given by its identifier in `APP_ICONS` of the same file: `plane-tasks`
a clipboard, `appointments` a calendar, `campaigns` a picture, `adverts` a megaphone, `mail` an envelope, `slack` the sign of a channel and `canva` two shapes. Any other has the generic grid until its
company chooses. It is the same drawing wherever the application is named: «Aplicaciones»,
its rows in Inicio and Administración › Empresa. The manifest of an application does not say it, so a company
gets the drawings by updating the portal alone, and the applications it has installed keep the package they had.
These are names from the shipped set. The installation cannot provide SVG markup in a menu.
