# Proposing and publishing a tool

The kit prepares a proposal. An administrator publishes the reviewed build with the portal's command.
The example agency supports the full publication cycle locally. For a full module, the installation
also supplies the API server, database and proxy configuration.

## 1. Check it and propose it

In `oiksys-modulo.json`, write the description, who answers for the tool (`dueno`) and who it is for:

| `publicacion` | Who it is for |
|---|---|
| `{ "nivel": "personal" }` | Only you, on your computer. It cannot be proposed |
| `{ "nivel": "grupo", "roles": ["studio"] }` | The people with one of those roles |
| `{ "nivel": "general" }` | The whole team |

The roles are the ones of your company, without `client`. If one is not, `comprobar` prints the list. `studio` is a role of the invented company.

Ask for only the capabilities it uses. Writing a permission does not grant it.

Remove any `<meta http-equiv="X-DNS-Prefetch-Control" content="off">` from the HTML and from templates that generate it. The portal sends `X-DNS-Prefetch-Control: off` as a response header and refuses pages that set it themselves, even to `off`.

Then, from the folder of the tool:

```sh
../../devkit comprobar .
../../devkit proponer . --seco    # shows the text, leaves no file and sends nothing
../../devkit proponer .
```

`proponer` checks everything again and leaves **one file**, `devkit/propuestas/<name>-<version>.zip`, with the tool and its text (`PROPUESTA.md`). It says where the file is and who to send it to: the `administrator` of `installation.json`, or, without one, whoever administers the OikSys of your company. Sending it is all that whoever made the tool has to do.

Only what a tool is made of goes in the file: its known files, and `src/`, `public/`, `blocks/`, `server/`, `migrations/` and `oiksys/`. `node_modules/`, `dist/`, `.git`, hidden files and anything else in the folder stay on your computer, and it names what it left out. A secret, a `.env` or the address of your folder written in a file stops it. What it checks is a copy with only what goes in the file.

If the installation of the kit names a repository for proposals and you have GitHub's `gh` with a session, it also asks and opens the issue for you. The kit of this repository names none.

## 2. Its repository and its first pull request

This part is for a company that keeps each tool in a repository. Without one, whoever administers OikSys unpacks the file in `devkit/herramientas/` of their copy and goes on in section 3.

Whoever maintains OikSys creates the repository, `oiksys-mod-<name>`, and gives you access. The folder of the tool can stay where it is, next to the kit. From it:

```sh
git init -b first-version
git remote add origin <address of the repository>
git fetch origin main
git reset origin/main
git add -A
git commit -m "First version"
git push -u origin first-version
```

Then open a pull request against `main`. `oiksys/` and `pnpm-lock.yaml` go in it; `node_modules/`, `dist/`, secrets and real data do not.

In another folder, or on another computer, the tool looks for the kit where `OIKSYS_DEVKIT` says: `OIKSYS_DEVKIT=<path of devkit/> pnpm dev`.

## 3. Review and publication

1. Somebody who did not write the tool reviews it and runs `devkit comprobar` again. They look above all at whether it shows nothing without permission, and whether it says so when OikSys does not answer.
2. **Merging neither approves nor publishes.** Whoever maintains OikSys approves a `grupo` tool. Whoever administers it approves a `general` one, any full module and any tool with personal data.
3. From the portal checkout, the reviewer runs `node deploy/herramientas/tool.mjs check DIR` on the fresh build and records the name, version and SHA-256 digest in the review. Send the original manifest and the complete `dist/` separately.
4. The administrator runs the [publication command](../deploy/herramientas/README.md) with the recorded digest and keeps the UUID it returns. A standalone kit does not contain this command.
5. The administrator grants access in Administración. To open `/m/<name>/`, a person needs that grant and, for a `grupo` tool, one of the eligible roles. Each API checks the data it returns separately.

The portal gives each tool an identity when it is first published. It is not written in the manifest: `id`, `uuid` and `identidad` are refused.

## After the first version

Raise `version` in the manifest, try it and open another pull request. The administrator runs `update`
with the same UUID and the new reviewed digest to keep grants, or `withdraw` to retire it.

- **If the kit has changed,** `devkit preparar .` renews `oiksys/`, and `devkit comprobar .` says whether the tool still passes.
- **Changing `nombre` or `ruta`, or using the name of a retired tool, does not keep the tool:** its permissions and its data stay with the old one. `comprobar` refuses the change against `origin/main`; `--renombrar` lets you see the rest of the checks, and warns. Ask whoever maintains OikSys.
