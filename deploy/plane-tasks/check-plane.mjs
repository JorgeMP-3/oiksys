// Before a Plane is updated: whether another version of it still answers everything that Tareas asks («Another version of Plane»,
// docs/contracts/oiksys-plane-tasks-v1.md). It is run against a Plane for tests that already has that version. It makes a project of its own there, with
// invented tasks, does in it what Tareas does, with the same code, and takes it away. The key comes by the standard input, and is never shown.
//   printf %s "$KEY" | node deploy/plane-tasks/check-plane.mjs https://plane.example.test/demo
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { planeReader } from "./server/plane.mjs";

const MANIFEST = JSON.parse(readFileSync(new URL("oiksys-modulo.json", import.meta.url), "utf8")), TIME = 15_000, TIMES = { change: TIME, after: TIME };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const fails = (what) => { throw Error(what); };
const expect = (right, what) => { if (!right) fails(what); };

/**
 * Does everything and says each thing as it goes.
 * @param {{ address: string, key: string, say?: (line: string) => void, manifest?: object }} o  `address`, the one of Plane with its workspace
 * @returns {Promise<{ version: string | null, failed: string[] }>}
 */
export async function checkPlane({ address, key, say = () => {}, manifest = MANIFEST }) {
  const { origin, pathname } = new URL(address), space = pathname.split("/").filter(Boolean)[0], { rutas: routes, clave: { cabecera: header, quien: who } } = manifest.servidor.salida;
  const projects = `/api/v1/workspaces/${space}/projects/`, failed = [], used = new Set(), foreign = new Set();
  async function raw(path, { method = "GET", body, signal = AbortSignal.timeout(TIME), key: with_ = key } = {}) {
    const response = await fetch(origin + path, { method, signal, redirect: "manual", headers: { accept: "application/json", ...(with_ ? { [header]: with_ } : {}), ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const text = await response.text();
    let said;
    try { said = JSON.parse(text); } catch { /* it is not what was expected, and whoever asked says so */ }
    if (response.status === 429) limited = true;
    return { status: response.status, body: said };
  }
  let limited = false, project = null, account = null;
  // What the way out lets through is what the manifest says: the same is asked for here, and what is used of it is written down.
  const shape = (route) => new RegExp("^" + route.split("*").map((part) => part.replace("{espacio}", space).replace("{proyecto}", "[0-9a-f-]{36}").replace(/[.]/g, "\\.")).join("[^/]+") + "$");
  const declared = routes.map(({ metodo, ruta, campos = {} }) => ({ name: `${metodo} ${ruta}`, method: metodo, is: shape(ruta), fields: Object.keys(campos) }));
  const ask = async (path, signal, change, method = change ? "PATCH" : "GET") => {
    const route = declared.find((one) => one.method === method && one.is.test(projects + path.split("?")[0])), fields = Object.keys(change ?? {}), more = fields.filter((name) => !route?.fields.includes(name));
    if (!route || more.length) foreign.add(`${method} ${path.split("?")[0].replace(/[0-9a-f-]{36}/g, "*")}${more.length && route ? ": " + more.join(", ") : ""}`);
    const answer = await raw(projects + path, { method, body: change, signal });
    if (route && answer.status < 300) for (const one of ["", ...fields]) used.add(route.name + " " + one);
    return answer;
  };
  /** One thing that Tareas needs. What fails is said, and the rest goes on. */
  async function check(name, work) {
    try { await work(); say("ok    " + name); return true; }
    catch (error) { const why = limited ? "Plane admits no more requests for now (API_KEY_RATE_LIMIT)" : error.name === "TimeoutError" ? "it did not answer in time" : error.message; failed.push(`${name}: ${why}`); say(`FAIL  ${name}: ${why}`); return false; }
  }
  const instance = await raw("/api/instances/", { key: null }).catch(() => null), version = instance?.body?.instance?.current_version ?? null;
  say(`Plane ${version ?? "of a version that it does not say"}`);

  const known = await check("whose a key is", async () => {
    const { status, body } = await raw(who.ruta);
    expect(status === 200 && typeof body?.[who.id] === "string" && typeof body[who.correo] === "string" && typeof body[who.nombre] === "string", `status ${status}, or without its fields`);
    account = body[who.id];
  });
  await check("a key that does not work is refused with the words that the manifest has", async () => {
    const { status, body } = await raw(who.ruta, { key: "plane_api_00000000000000000000000000000000" });
    expect([401, 403].includes(status) && Object.entries(who.rechazo).every(([field, words]) => body?.[field] === words), `status ${status}, ${JSON.stringify(body)?.slice(0, 120)}`);
  });
  if (!known) return { version, failed };
  try {
    // This is what Tareas does not do: the place where the rest is looked at.
    const ready = await check("a project for this check, with its labels", async () => {
      const mark = Date.now().toString(36).toUpperCase(), made = await raw(projects, { method: "POST", body: { name: "OikSys check " + mark, identifier: ("CK" + mark).slice(0, 12) } });
      expect(made.status === 201, `status ${made.status}. The key has to be of somebody who may create projects in this workspace`);
      project = made.body.id;
      for (const name of ["Vídeo", "Sale en: web"]) { const { status } = await raw(`${projects}${project}/labels/`, { method: "POST", body: { name, color: "#60646C" } }); expect(status === 201, `a label: status ${status}`); }
    });
    if (!ready) return { version, failed };
    const reader = () => planeReader({ time: TIME }), end = () => AbortSignal.timeout(TIME), at = (more = {}) => ({ project, ask, end: end(), ...more });
    const list = async (fresh = false) => (await reader().list({ person: "check", account, fresh, projects: new Map([["client", project]]), ask }))[0];
    const create = (n, body) => reader().create({ project, ask, times: TIMES, body: { ...body, external_source: "oiksys", external_id: "check:" + n } });
    const made = (said) => { expect(said?.task, said?.code ?? String(said)); return said.task; };
    let labels = new Map(), piece, first, second;
    await check("who may have a task, and the labels", async () => {
      const people = await reader().members(at());
      expect(people.has(account), "whoever created the project is not among its people");
      labels = await reader().labels(at());
      expect(labels.has("Vídeo") && labels.has("Sale en: web"), "the labels are not there");
    });
    if (await check("creating a piece", async () => { piece = made(await create(0, { name: "Anuncio", assignees: [account], labels: [...labels.values()], target_date: "2030-01-07", description_html: "<p>Un <strong>texto</strong></p>" })); })) {
      await check("the same piece asked for twice is one, and it is found by its identifier", async () => {
        expect((await create(0, { name: "Anuncio", assignees: [account] })).task === piece, "a second one was created");
        expect(await reader().find({ project, external_id: "check:0", ask, wait: TIME }) === piece, "it was not found");
        expect(await reader().find({ project, external_id: "check:none", ask, wait: TIME }) === null, "one that is not there was found");
      });
      await check("creating its steps", async () => { [first, second] = [made(await create(1, { name: "Diseño · Anuncio", parent: piece, target_date: "2030-01-07" })), made(await create(2, { name: "Publicar · Anuncio", parent: piece, assignees: [account] }))]; });
      await check("giving a step to somebody", async () => {
        expect(same(await reader().assigned({ project, id: first, ask, wait: TIME }), []), "a step that was created without anybody has somebody");
        expect(await reader().assign({ project, id: first, people: [account], ask, times: TIMES }) === "done", "it was not saved");
        expect(same(await reader().assigned({ project, id: first, ask, wait: TIME }), [account]), "it is not theirs");
      });
      await check("moving the day of a task", async () => {
        const day = "2030-01-08", said = await reader().change({ project, id: first, body: { target_date: day }, ask, times: TIMES, is: ({ target_date }) => target_date === day, read: "target_date" });
        expect(said === "done" && (await reader().one({ account, client: "client", project, id: first, ask }))?.due === day, "it was not saved");
      });
      await check("reading a piece and its steps, to copy it", async () => {
        const one = await reader().piece(at({ id: piece }));
        expect(one?.name === "Anuncio" && one.text.includes("<strong>texto</strong>") && same([...one.labels].sort(), [...labels.keys()].sort()) && same(one.people, [account]) && one.parent === null, "something of it is missing");
        expect(same((await reader().steps(at({ id: piece }))).map(({ name }) => name), ["Diseño · Anuncio", "Publicar · Anuncio"]), "its steps are not there, or not in their order");
        expect(same([...await reader().unfinished(at())], [[piece, ["Diseño · Anuncio", "Publicar · Anuncio"]]]), "it is not known which of its steps are open");
        const called = await reader().called(at({ id: piece }));
        expect(called?.title === "Anuncio" && /^CK.+-1$/.test(called.short) && same((await reader().marks(at({ id: piece })))?.sort(), [...labels.keys()].sort()), "its name, its short name or its labels are missing");
      });
      await check("the list of a person, and the one of an agent", async () => {
        const mine = await list(), agent = await list(true), names = (one) => one.tasks.map(({ title }) => title).sort();
        expect(!mine.why && same(names(mine), ["Anuncio", "Diseño · Anuncio", "Publicar · Anuncio"]), mine.why ?? "tasks are missing");
        expect(mine.tasks.find(({ title }) => title === "Anuncio").due === "2030-01-07", "without its day");
        expect(same(mine.tasks.find(({ title }) => title.startsWith("Publicar")).around.map(({ name, over }) => [name, over]), [["Diseño · Anuncio", false]]), "it is not known of which piece a step is");
        expect(!agent.why && same(names(agent), names(mine)), "the agent does not get the same");
      });
      await check("finishing a task", async () => {
        const before = await reader().one({ account, client: "client", project, id: first, ask }), states = await reader().endings(at());
        expect(before?.open && typeof before.revision === "string", "it is not open, or it does not say when it changed");
        expect(states.length === 1 && states[0].name, `there are ${states.length} states in which a task is finished in a new project, and not one with its name`);
        const [{ id: over }] = states, said = await reader().change({ project, id: first, body: { state: over }, ask, times: TIMES, is: ({ state }) => state === over }), after = await reader().one({ account, client: "client", project, id: first, ask });
        expect(said === "done" && after && !after.open, "it was not saved");
        expect(after.revision !== before.revision, "the moment of its last change is the same");
      });
      await check("since when a step is finished, and what is open comes first", async () => {
        const said = await reader().ended(at({ id: first }));
        expect(said?.over && said.at, "it does not say since when");
        const rows = await list(), seen = rows.tasks.find(({ title }) => title.startsWith("Publicar"))?.around[0];
        expect(!rows.why && same([seen?.over, seen?.at], [true, said.at]), rows.why ?? "the list does not say it");
        const all = (await raw(`${projects}${project}/work-items/?order_by=state__group&expand=state&fields=id,state`)).body?.results ?? [];
        expect(all.length === 3 && all.at(-1).id === first, "the finished one does not come last");
      });
    }
    await check("a project where one is not is closed", async () => {
      const [{ why }] = await reader().list({ person: "check", account, projects: new Map([["client", "00000000-0000-4000-8000-000000000000"]]), ask });
      expect(why === "outside", why ?? "it was opened");
    });
    // A route that nobody called was not looked at, and that is not the same as working.
    await check("everything that the manifest declares was asked for, and nothing else", async () => {
      const left = declared.flatMap(({ name, fields }) => ["", ...fields].filter((one) => !used.has(name + " " + one)).map((one) => name + (one && ": " + one)));
      expect(!left.length && !foreign.size, [left.length && `nobody got an answer from ${left.join("; ")}`, foreign.size && `not declared: ${[...foreign].join("; ")}`].filter(Boolean).join(". "));
    });
    return { version, failed };
  } finally {
    if (project) await check("the project of this check is taken away", async () => { const { status } = await raw(`${projects}${project}/`, { method: "DELETE" }); expect(status === 204, `status ${status}. Take it away by hand: «OikSys check …»`); });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  let key = "";
  if (!process.stdin.isTTY) for await (const chunk of process.stdin) key += chunk;
  if (!key.trim() || !/^https?:\/\/[^/]+\/[^/]+\/?$/.test(process.argv[2] ?? "")) { console.error('printf %s "$KEY" | node deploy/plane-tasks/check-plane.mjs https://plane.example.test/demo'); process.exit(2); }
  const { version, failed } = await checkPlane({ address: process.argv[2], key: key.trim(), say: console.log }).catch((error) => ({ version: null, failed: [error.cause?.code ?? error.message] }));
  console.log(failed.length ? `Plane ${version ?? "?"} does NOT do everything that Tareas needs:\n${failed.map((one) => "- " + one).join("\n")}` : `Plane ${version ?? "?"} does everything that Tareas ${MANIFEST.version} needs.`);
  process.exitCode = failed.length ? 1 : 0;
}
