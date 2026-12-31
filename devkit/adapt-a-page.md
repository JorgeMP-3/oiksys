# Bringing a page that is already made

Read this when the person has a page that already works, made with any AI, and wants it in OikSys. Read [`AGENTS.md`](AGENTS.md) too: its rules are the same. Work on a copy and leave their file as it is.

## 1. Look at the page and decide

| Where its data is today | What you make |
|---|---|
| The person types it, and it stays in the browser (`localStorage`) or in the page | A full module, `--completo` |
| The page only shows figures that OikSys has (`./devkit catalogo`) | A light tool |
| It asks another service or needs a key | Stop. Write the request to whoever maintains OikSys, and bring the rest |

For a full module, whose is each row? «Each one sees their clients» is `--alcance cliente`. «Only me» is `persona`. «The whole team sees all of it» is `herramienta`. Ask the person only if the page and their words do not say it.

## 2. Tell the person before you build

In four sentences: what stays the same, what changes (their data stops being in their browser, and colleagues with the same client can see and change it), that it is tried with invented clients, and that somebody else publishes it. Ask only this, in one message: who answers for the tool (name and mail) and who it is for.

If it keeps data, ask one thing more: how long the data is kept. Say that it is deleted after that, also what is still pending, and write the answer in days in `retencion_dias`. Do not choose it for them.

## 3. What changes in the code

- **Keep** the words, the order, the columns, the filters and the look. The person knows this page. Put its CSS in a file under one class of its own, and do not redesign it with `@oiksys/ui`. This is the exception to «never write a colour by hand».
- **A list of clients written in the page** goes away. The clients come from `readCapability("bff.my-clients", {})`, already limited to whoever looks. It needs no permission, so it also works in a company without Anuncios. Keep each row with the `cl_…`, never with the name.
- **`localStorage`** becomes the module's own data: `useRecords()` or, with `--alcance cliente`, `useClientRecords()`, in `src/records.ts`. Most pages need nothing else. If one does, `callOwnApi()`, with columns in `migrations/0002_….sql`, with one statement in each file, and keep `GET` and `POST /notes` working, because the check uses them.
- **Example rows** inside the page do not go to the database. They go in the tests.
- **Printing, copying and forms** go on working. Check them in `pnpm dev`: it is the frame of OikSys.
- **These do not work inside OikSys:** `alert`, `confirm`, `prompt`, sending a `<form>` to an address, opening windows, links to other sites, downloads, inline `<script>` and `style=""`, anything from another address. What to use instead: [`AGENTS.md`](AGENTS.md), «What the frame lets through».
- Add the states that such a page never has: loading, no clients, no access, OikSys does not answer, not saved.

## 4. The data they already have

It is in one browser, and nobody else can read it. Ask whether they want to keep it. If so, add «Traer mis datos»: a box where they paste a list, with a preview, which matches each client by its name among the ones they see and shows apart what does not match. Tell them how to copy the list from the old page: select the table and copy it. Never ask them to open the tools of the browser, and never put that data in the code, the tests or the examples.

## 5. Before you say it is done

- Two people with different clients: what one writes about a client appears only to who sees that client. Read and write.
- The old page and the new one side by side, with the same rows.
- `../../devkit comprobar .` without a failure.
