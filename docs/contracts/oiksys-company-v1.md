# What a company makes its own: `oiksys-company.v1`

> The installed portal provides this API and reads it on each new page. The examples
> use their own in-memory adapter.

Whoever administers changes the name, the logo, the colour, the word for its clients, the name and the menu of each role
and the applications in use. Two rules hold everywhere:

- **None of it is a permission.** The name of a role and its menu change what is read and its order. What a person may open
  goes on being decided where it was, on each request.
- **Everything is saved together,** as one version. Going back is saving the content of an earlier version as a new one.

Only the examples answer `trial: true`: there a role has an invented person, whose name the page shows, and what is
saved lasts as long as the example. An installation does not send it.

## Who

Only a session with `can_manage_roles` that is not a guest: 401 without a session, 403 to anybody else, also to read. A
write carries `X-CSRF-Token` and the exact `Origin` of the installation. Both are required. Send JSON with `Content-Type: application/json`.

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
answered with what was saved, not with a conflict. Receipts belong to the actor, operation and JSON payload
(including key order). Use a fresh UUID for each press. A different payload with the same ID conflicts.
Receipts expire with their revision. A stale revision can never overwrite the new one.

`versions` are what it can go back to, the newest first: `{ id, name, parts, changed, until, by }`. `parts` is what would
change on going back to it now, `changed`, what was changed after it, at `until`, and `name`, the name of the company then. `by` names the person who ended that version. The current
change is `last: { at, by, parts }` or null for the installation. Dates are UTC ISO strings.
`entries` describes the presentation catalogue. OikSys supplies `label` and `about` with its base
word «cliente», so the editor can apply the draft noun once. Published tools keep their own copy.
`people` contains one model per team role, with the role
label as its name and the role template as `may`. It never lists individuals, projects or exceptions.
Individual access and service availability still determine each real page.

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
- **`noun`**: `null` for «cliente», or the three fields of the installation vocabulary (lowercase singular and plural up to 40 characters, gender `m` or `f`).
- **`roles`**: `label`, up to 40 characters and not repeated, and `menu`, entries in order with Inicio first. `null` is the
  order OikSys brings. An active personal view takes precedence over that role's menu, in the frame and Todo.
  An entry the person may not open is left out when their page is written.
- **`off`**: applications nobody sees: not in a menu, in Todo, in Inicio or in the page of a client. Their address leads to
  Todo. Nothing of theirs is deleted.

## The logo

In the proposal the company name stays as text under OikSys. The logo appears on the sign-in page, and nowhere else.

One person sends it and everybody loads it, so it is never served as it came:

- the browser draws it again as a PNG of at most 640 × 320, whatever the format, so a script inside an SVG goes no further;
- the server admits PNG only. It checks each part and its checksum, bounds inflation, decodes the 8-bit non-interlaced image,
  clears RGB under fully transparent pixels and writes a new PNG. The upload limit is 300,000 bytes;
- its address carries its content, and it goes with `nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`.

## Preview and pages

The company editor embeds `/next/?vista=<draft>.<role>` in the company page. Drafts are held only in
the serving process, for the creating administrator session, for five minutes from the last use or until displaced
by 32 newer drafts. The frame shows Home with sample rows, the chosen role menu and draft branding.
`/next/?vista=<draft>`, without a role, is the sign-in page of the draft, the only one with its logo.
With the original colour it keeps the installation theme. The editor can append `&modo=dark` to
match a dark browser. The preview defaults to light and cannot read browser preferences.
It has no scripts, live links or forms, uses only the editor's session, and sends no cookie.
A draft upload is served as a sanitized PNG at `/brand/company/preview.png?vista=<draft>`.
It needs the same administrator session and expires with the draft. The frame and image
both use `private, no-store`. A restart discards drafts. A preview is never a version.

## Live rendering

The build records company-name offsets in `_frame/v1/company-slots.json` before writing
the original site name, together with that name, so that a site folder edited later cannot move them. Only these
positions are substituted in the template. The server
inserts the person's data afterwards. Each changed document carries a presentation digest
in its page data. Script and stylesheet URLs include the build version plus a company key
(`&c=`) that is propagated through module imports and preload links. A concurrent save does
not change which vocabulary an already requested module graph receives. The same key covers
role names in profile choices. Updated labels in the profile model and role directory
require a team session. Admin settings, access and permissions keep the same identifiers
and grants when their labels change.

Hidden applications are filtered from each person's authorized catalogue, menu, client
blocks and home sources. A navigation to their portal page redirects to the full menu.
Service credentials, direct data permissions and existing records are unaffected.

## Storage and recovery

Until the first save the installation files determine version 1. The first save snapshots that
version too. The portal keeps the current and 19 previous versions in PostgreSQL under
`settings` keys `company.current` and `company.previous`. Each version records the actor ID,
display name, time, changed parts and whole presentation. Uploaded logos have their own
`company.logo.<digest>` keys. Only the image is public for sign-in. Its address depends on
the sanitized bytes and background choice. The last reference expires with the version.
The installation logo (`first`) still comes from the site folder.

Only the roles of the current installation are projected. Saved versions retain temporarily
absent roles, so a software rollback can display them again. A reference to the original logo
always resolves against the current site folder. Existing menu entries, hidden applications
and inherited labels may outlive their catalogue. New references must be known, and an edited
menu is normalized to put Home first. Unedited menus keep the order in the installation.

The settings lock serializes changes with revocations. These keys are outside the ordinary
settings descriptor and version. A software rollback keeps the rows. A release without this
feature displays its installation defaults. The installer's physical backup includes both
the database and the site folder. Restore them together.
