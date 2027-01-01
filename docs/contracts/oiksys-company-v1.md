# What a company makes its own: `oiksys-company.v1`

In Administración › Empresa, an administrator edits the name, logo and client noun. The page returns `menus` unchanged on `PUT`. The per-role order of Aplicaciones is still editable with `oiksys company` on the server.

- **None of it is a permission.** An entry of a menu that somebody may not open is left out, as always, and whoever put
  their own menu in order in Mi perfil keeps it.
- **The portal is the only owner.** The four are saved together, as one version, in its database. The site folder gives the
  first version, and `oiksys company` on the server changes the same thing that the page does.
- **Going back** is saving the content of an earlier version as a new one.

## Who

Only a session with `can_manage_roles` that is not a guest: 401 without a session, 403 to anybody else, also to read. A
write carries `X-CSRF-Token` and the exact `Origin` of the installation, in JSON.

| Request | Answer |
|---|---|
| `GET /api/company/v1` | The company, its last change, the versions it can go back to, and what each role may open |
| `PUT /api/company/v1` `{ revision, request_id, company }` | The same, once it is saved and the portal serves it |
| `POST /api/company/v1/back` `{ revision, request_id, version }` | The same, with the content of that version |

| Refusal | When |
|---|---|
| 409 `version_conflict`, `by` | `revision` is not the current one: somebody saved first, and `by` is their name |
| 413 | More than 600 kB |
| 422 `company_invalid`, `part`, `problem` | The name or the word is not right |
| 422 `logo_invalid` | The logo is not a PNG that opens |
| 422 `invalid_request` | A field is missing, or a menu has an entry that does not exist |
| 503 `pages_unavailable` | The pages could not be written. Nothing was saved |

`request_id` is of one press of the button. A browser may send again on its own what got no answer: the same one, with the
same content, is answered with what was saved and not with a conflict.

The answer is described field by field in [`bff.v1.json`](../../openapi/bff.v1.json). Two that need explaining:

- **`versions`**: the newest first, 19 at most. `parts` is what would change on going back to it now, `changed`, what was
  changed after it, at `until`, by `by`.
- **`sign_in`**: whether the sign-in page and the mails already say the name of now. `yes`; `later`, the accounts did not
  answer yet and are told again; `never`, their gateway does not take it, or refused this name, and is not asked again;
  `null`, this portal has no accounts of its own. The page says `later` and `never` in plain words.

## Two people at once

The second one to save gets a 409, and the page reads what the first one left. What only one of them touched is kept from
both. Where both touched the same thing, the page says which and waits until the person has chosen. A menu is one thing per
role.

## The company

```json
{
  "name": "Empresa Ejemplo",
  "logo": { "id": "3f0c…", "width": 640, "height": 137, "on": "light" },
  "noun": { "singular": "paciente", "plural": "pacientes", "gender": "m" },
  "menus": { "studio": ["home", "studio", "clients"], "admin": null }
}
```

`public/_frame/v1/company-model.js` holds the rules, and the page and the server both use it.

- **`name`**: up to 60 characters: letters that can be seen, numbers, spaces and `. , · - ’ ( )`. An `&` goes with a space
  after it. It starts with a letter or a number. A letter and its accent are one character (NFC), and the apostrophe of a
  keyboard is kept as `’`, because the name goes as it is into pages and scripts. Signs apart from their letter, as Hindi and
  Thai write them, are not accepted. The installer and the connector have the same rule, with the Unicode of their Python.
- **`logo`**: an image, or `null` in an installation that never had one. It is sent as `{ png, on }`, with the file in base64,
  or as `{ id }` for the one it has. It can be changed and not taken away.
  `on` says over which ground it is seen: `light`, `dark` or `any`. One of `light` gets a light ground also at night.
- **`noun`**: `null` for «cliente», or the three fields of the [installation vocabulary](installation-vocabulary.md).
- **`menus`**: for each role of the team, entries in order with Inicio first, or `null` for the order OikSys brings.

## The logo

One person sends it and everybody loads it, also before signing in, so it is never served as it came:

- the browser draws it again as a PNG of at most 640 × 320, whatever the format, so a script inside an SVG goes no further;
- the server takes PNG only, up to 300,000 bytes. It checks each part and its checksum, bounds the inflation, decodes the
  image, clears the colour under what is fully transparent and writes a new PNG;
- it is served as an SVG that only holds that PNG, at `/brand/company/<content>.svg` and, for the sign-in page and the
  mails, at `/brand/logo.svg`, with `nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`. The dark pages of an
  invitation ask for `/brand/logo-on-dark.svg`: the same logo, over a white ground when its `on` is `light`.

Only `oiksys company --logo`, from whoever has the server already, may put an SVG as it is, as in the site folder.

## How a save becomes pages

The pages of the portal are written with the name, the logo and the word in them. A save checks, writes those pages again
beside the ones in use (about a second), saves, and turns to them. What cannot be written is never saved. A change of menus
alone writes no pages. What a person was reading goes on until they load the next one.

The pages of before stay a minute for who was reading them, and only of the last two changes, so that saving without end does
not fill the disk.

`oiksys company` runs in the container of the portal and saves in the same way. The portal looks every three seconds for
versions saved by another process, one look at a time. No save waits for it. If the pages it finds cannot be written, it waits
twice as long after each failure, up to a minute. The command ends with 0 when the portal shows the change, 3 when it is saved
and not shown yet, and 1 otherwise. Then it says whether nothing has changed or nobody knows.

The accounts, which show the name on the sign-in page and in the mails, are told by the order `company { name }`, only where
`OIKSYS_BFF_IAM_COMPANY=1` says that their gateway takes it. Nobody waits for their answer: a save usually says `later`, and
the page asks once more after a moment. There is one order at a time, so the last name is the last to arrive. After a
failure the wait doubles, up to a minute. The connector for agents gets the name with each person it asks
about ([`oiksys.mcp-person.v1`](oiksys-mcp-person-v1.md)).

## Storage, updates and copies

- `settings` keeps the current version and the 19 before it under `company.current` and `company.previous`, and each
  uploaded logo under `company.logo.<digest>` while a version uses it. There is no migration. The copy of the database takes
  them along, and restoring brings them back.
- **The portal always opens.** If the version in use is missing or cannot be read, it is the company of the site folder, after
  the earlier versions that are left. If its logo is missing or is not the one its digest says, it is the logo of the folder.
  The log names the rows, nothing is written over until somebody saves, and that save leaves all of it readable again.
- An installation without those rows is at version 1, which is what its site folder says: one that updates keeps its name,
  its logo and its word.
- A release without this page leaves the rows alone and shows its site folder. What `oiksys company` of that release
  changes there enters as one more version when the newer one comes back: only the parts that changed in the folder.
- A role or an entry that an update takes away is not shown, and stays saved for a release that has it.
