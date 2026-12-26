# What a company makes its own: `oiksys-company.v1`

> **State: proposed.** It is what «Tu empresa» (`/next/empresa/`) reads and writes. Only the server of the examples answers
> it, from memory (`deploy/example/company-data.mjs`). In a real installation the name, the word and the theme still come
> from `site.json`, and the roles from `roles.json`.

Whoever administers changes the name, the logo, the colour, the word for its clients, the name and the menu of each role
and the applications in use. Two rules hold everywhere:

- **None of it is a permission.** The name of a role and its menu change what is read and its order. What a person may open
  goes on being decided where it was, on each request.
- **Everything is saved together,** as one version. Going back is saving the content of an earlier version as a new one.

## Who

Only a session with `can_manage_roles` that is not a guest: 401 without a session, 403 to anybody else, also to read. A
write carries `X-CSRF-Token` and, when the browser sends it, the `Origin` of the installation.

| Request | Answer |
|---|---|
| `GET /api/company/v1` | The company, its last change, the versions it can go back to, and what each role may open |
| `PUT /api/company/v1` `{ revision, request_id, company }` | The same, once saved |
| `POST /api/company/v1/back` `{ revision, request_id, version }` | The same, with the content of that version |
| `POST /api/company/v1/preview` `{ company }` | `{ id, company }`: a draft to look at. Nothing is saved |

| Refusal | When |
|---|---|
| 409 `version_conflict`, `by` | `revision` is not the current one: somebody saved first, and `by` is their name |
| 413 `too_large` | More than 600 kB |
| 422 `company_invalid`, `part`, `role`, `problem` | Something is not right, and where |
| 422 `logo_invalid` | The logo is not a PNG that opens |

`request_id` is of one press of the button. A browser may send again on its own what got no answer: the same one is
answered with what was saved, not with a conflict.

Only the examples answer `trial: true`: there a role has an invented person, whose name the page shows, and what is
saved lasts as long as the example. An installation does not send it.

`versions` are what it can go back to, the newest first: `{ id, name, parts, changed, until }`. `parts` is what would
change on going back to it now, `changed`, what was changed after it, at `until`, and `name`, the name of the company then.

## The company

```json
{
  "name": "Empresa Ejemplo",
  "logo": { "id": "3f0c…", "src": "/brand/company/3f0c….png", "width": 640, "height": 137, "on": "light" },
  "colour": "#0f766e",
  "noun": { "singular": "paciente", "plural": "pacientes", "gender": "m" },
  "roles": { "studio": { "label": "Recepción", "menu": ["home", "studio", "clients"] } },
  "off": ["crm"]
}
```

`public/_frame/v1/company-model.js` holds the rules, and the page and the server both use it.

- **`name`**: up to 60 characters. It starts with a letter or a number and has none of `< > { } " \` and the backtick.
- **`logo`**: `null`, or an image. It is sent as `{ png, on }`, with the file in base64, or as `{ id }` when it is one the
  server already has. `on` says over which ground it can be seen: `light`, `dark` or `any`.
- **`colour`**: `null` for the colour of OikSys, or six hexadecimal digits that reach 4.5:1 over the grounds of OikSys. The
  page offers the nearest one that does. The mark of OikSys does not take it.
- **`noun`**: `null` for «cliente», or the three fields of the [vocabulary of an installation](installation-vocabulary.md).
- **`roles`**: `label`, up to 40 characters and not repeated, and `menu`, entries in order with Inicio first. `null` is the
  order OikSys brings. An entry the person may not open is left out when their page is written.
- **`off`**: applications nobody sees: not in a menu, in Todo, in Inicio or in the page of a client. Their address leads to
  Todo. Nothing of theirs is deleted.

## The logo

In the proposal the company name stays as text under OikSys. A logo appears at sign-in and in the company preview.

One person sends it and everybody loads it, so it is never served as it came:

- the browser draws it again as a PNG of at most 640 × 320, whatever the format, so a script inside an SVG goes no further;
- the server admits PNG only. It checks each part and its sum, inflates the picture with a limit and keeps only what draws
  (`IHDR`, `PLTE`, `tRNS`, `IDAT`, `IEND`);
- its address carries its content, and it goes with `nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`.

## The preview

`/next/?vista=<draft>.<role>` inside a frame of «Tu empresa»: the real pages, written with the draft for that role.

- The page of the company allows `frame-src 'self'`, and a preview `frame-ancestors 'self'`. No other page changes.
- Nothing is written from a preview: any request that is not a read gets 503 `preview`. It sets no cookie.
- **The examples read it with the session of an invented person of that role. A real server must not do that:** it would
  show one person's work to another. It writes the page for a role, with sample rows, and never with somebody's session.

## What a real server needs

- To keep each version whole: revision, date, who and content, with the logo as a file beside it.
- To write the name, the word and the menus on each request. Today the build writes the first two into the pages and the
  scripts, so changing them means building and starting again.
- Scripts and styles whose address changes with what they say (`&c=` in the examples). Safari keeps a script it has
  already loaded, whatever its headers, and would mix the words of before with those of now.
