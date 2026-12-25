// Kit that fills in the link with Plane (oidc-link.v1, #506), inside the BFF's container and with its configuration
// (OIKSYS_BFF_PLANE_LINK_*). People who had both an OikSys login and Plane before it do not go through an
// administrator's order: this kit creates their link in Plane. With a copy, a comparison before and after, and a way
// back.
// `comparar`: what Plane should have (from the BFF's map) against what it has; it writes nothing.
// `copia <file>` saves what Plane has today (GET), 0600; it is the copy before filling in.
// `rellenar <copy> <map>`: if Plane is still as in the copy, it creates the missing links; it withdraws nothing (what
// is left over is only reported).
// `deshacer <map>` withdraws exactly the links that that filling marked as created.
// The map is a journal (one JSON line per entry, with fsync) that is opened before anything is written in Plane: if it
// already exists, or cannot be created, the filling stops without touching Plane (#536). For each link: GET (it is
// still missing), «intento», POST and its result. Only a 201 «created» really received is «creado»: it is the only
// thing that `deshacer` withdraws. A 200 «exists» (somebody else created it between the GET and the POST) or a lost or
// odd answer is «incierto»: it may be somebody else's, and it is never attributed from what a GET says. `deshacer` does
// not withdraw an uncertain one or an intention left without a result: it lists them for a person to decide.
import { open, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { constants } from "node:fs";
import { pathToFileURL } from "node:url";
import { IdentityMap } from "./identity-map.mjs";
import { wanted, validLink, apply, PlaneLinkError } from "../plane-oidc-link.mjs";
import { INSTALLATION } from "../installation.mjs";
import { currentSettings } from "../settings.mjs";

export const USO = `uso: node src/auth-oidc/plane-links.mjs comparar
       node src/auth-oidc/plane-links.mjs copia <fichero>
       node src/auth-oidc/plane-links.mjs rellenar <copia> <mapa>
       node src/auth-oidc/plane-links.mjs deshacer <mapa>`;

const key = link => `${link.subject}\n${link.plane_user_id}`;
const tidy = links => links.map(({ subject, plane_user_id }) => ({ subject, plane_user_id }))
  .sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);

// Missing: what the BFF wants and Plane does not have. Left over: what Plane has and the BFF does not want (not
// touched).
export function compare(want, have) {
  const has = new Set(have.map(key)), wants = new Set(want.map(key));
  return { faltan: tidy(want.filter(link => !has.has(key(link)))), sobran: tidy(have.filter(link => !wants.has(key(link)))),
    iguales: want.filter(link => has.has(key(link))).length };
}

async function writePrivate(path, value) {
  // New and 0600: it neither overwrites an earlier copy nor leaves it readable to others.
  const file = await open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  try { await file.writeFile(JSON.stringify(value, null, 2) + "\n"); } finally { await file.close(); }
}
// An error of the POST is safe (Plane did not write) if it never went out or if Plane answered with its error of the
// contract (4xx). With no answer, an odd answer or a 5xx, it may have written: uncertain.
const seguro = error => error instanceof PlaneLinkError && (["token_unavailable", "invalid_link"].includes(error.code)
  || (error.status >= 400 && error.status < 500));

// The journal of the filling: new and 0600 (O_EXCL: if it already exists, Plane is not touched), and each entry with an
// fsync of the file (and of the directory, when creating it) before going on.
async function diario(path, cabecera) {
  const file = await open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW | constants.O_APPEND, 0o600);
  const anotar = async valor => { await file.write(JSON.stringify(valor) + "\n"); await file.sync(); };
  try {
    await anotar(cabecera);
    const dir = await open(dirname(path), constants.O_RDONLY);
    try { await dir.sync(); } finally { await dir.close(); }
  } catch (error) { await file.close(); throw error; }
  return { anotar, cerrar: () => file.close() };
}

// Reads the journal: the header and, for each link, its last entry. A last line cut short (a stop while writing it) is
// ignored; one cut short elsewhere is not.
async function leerDiario(path) {
  const lineas = (await readFile(path, "utf8")).split("\n");
  if (lineas.at(-1) === "") lineas.pop();
  const valores = [];
  for (const [i, linea] of lineas.entries()) {
    try { valores.push(JSON.parse(linea)); }
    catch { if (i === lineas.length - 1) break; throw new Error(`${path}: línea ${i + 1} rota`); }
  }
  const [cabecera, ...notas] = valores;
  if (cabecera?.schema !== "oiksys.plane-links.v1" || cabecera?.tipo !== "mapa") throw new Error(`${path}: no es un mapa del kit`);
  const estado = new Map();
  for (const nota of notas) {
    if (!validLink(nota) || !["intento", "creado", "existia", "incierto", "fallo"].includes(nota.paso)) throw new Error(`${path}: anotación rara`);
    const k = key(nota);
    // «existia» comes from the earlier GET, with no attempt; what a POST resolves does not.
    if (nota.paso !== "intento" && nota.paso !== "existia" && estado.get(k)?.paso !== "intento") throw new Error(`${path}: resultado sin intento`);
    estado.set(k, { subject: nota.subject, plane_user_id: nota.plane_user_id, persona: nota.persona ?? estado.get(k)?.persona, paso: nota.paso });
  }
  return { cabecera, vinculos: [...estado.values()] };
}

const esta = (links, link) => links.some(l => key(l) === key(link));

async function readLinks(path, field) {
  const value = JSON.parse(await readFile(path, "utf8"));
  const links = value?.[field];
  if (value?.schema !== "oiksys.plane-links.v1" || !Array.isArray(links) || !links.every(validLink)) throw new Error(`${path}: no es un fichero del kit`);
  return value;
}

export async function run(argv, { db, planeLink }) {
  const [order, ...args] = argv;
  const arity = { comparar: 0, copia: 1, rellenar: 2, deshacer: 1 };
  if (!Object.hasOwn(arity, order) || args.length !== arity[order]) return { code: 2, out: USO };
  if (!planeLink) return { code: 2, out: "sin OIKSYS_BFF_PLANE_LINK_TOKEN_FILE: el vínculo con Plane está apagado" };
  const { client, appIssuer } = planeLink;
  const want = async () => [...wanted(await new IdentityMap({ db }).list(), appIssuer).values()];
  const meta = { schema: "oiksys.plane-links.v1", issuer: client.issuer, workspace: client.workspace };

  if (order === "comparar") {
    const result = compare(await want(), await client.list());
    return { code: 0, out: JSON.stringify({ ...meta, ...result, cuenta: { faltan: result.faltan.length, sobran: result.sobran.length, iguales: result.iguales } }) };
  }
  if (order === "copia") {
    const links = tidy(await client.list());
    await writePrivate(args[0], { ...meta, links });
    return { code: 0, out: `copia: ${links.length} vínculos en ${args[0]}` };
  }
  if (order === "rellenar") {
    const copia = await readLinks(args[0], "links"), now = tidy(await client.list());
    if (copia.issuer !== client.issuer || copia.workspace !== client.workspace || JSON.stringify(tidy(copia.links)) !== JSON.stringify(now)) {
      return { code: 1, out: "Plane ha cambiado desde la copia: haz otra copia y vuelve a comparar. No se ha escrito nada." };
    }
    const rows = await new IdentityMap({ db }).list();
    const quiere = [...wanted(rows, appIssuer).values()], { faltan, sobran } = compare(quiere, now);
    // The generation ties the snapshot to the link that is still in force when the lock is taken.
    const personas = new Map(rows.filter(r => r.status === "active" && r.issuer === appIssuer)
      .map(r => [key(r), { id: r.id, generation: r.generation }]));
    let d;
    try { d = await diario(args[1], { ...meta, tipo: "mapa" }); }
    catch (error) { return { code: 1, out: `no se puede abrir el mapa ${args[1]} (${error.code ?? error.message}): no se ha escrito nada en Plane` }; }
    const cuenta = { creados: 0, ya_estaban: 0 }, fallos = [], inciertos = [];
    try {
      for (const faltante of faltan) {
        const expected = personas.get(key(faltante));
        const link = { ...faltante, persona: expected?.id ?? null };
        const presente = esta(await client.list(), link);
        await new IdentityMap({ db }).tx(async tx => {
          const [vigente] = await tx.query(`SELECT 1 FROM oiksys_identities i JOIN oiksys_users u ON u.id=i.user_id
            WHERE i.issuer=$1 AND i.subject=$2 AND i.user_id=$3 AND i.generation=$4
              AND u.status='active' AND u.plane_user_id=$5`,
            [appIssuer, link.subject, expected?.id ?? null, expected?.generation ?? null, link.plane_user_id]);
          if (!vigente) { fallos.push({ plane_user_id: link.plane_user_id, error: "identidad_cambiada" }); return; }
          // The POST and its journal stay inside the same lock as withdrawing or deactivating.
          if (presente) { await d.anotar({ paso: "existia", ...link }); cuenta.ya_estaban++; return; }
          await d.anotar({ paso: "intento", ...link });
          let paso, error = null;
          try { paso = (await client.create(link)) === "created" ? "creado" : "incierto"; }
          catch (e) { error = e instanceof PlaneLinkError ? e.code : "unexpected"; paso = seguro(e) ? "fallo" : "incierto"; }
          await d.anotar({ paso, ...link, ...(error ? { error } : {}) });
          if (paso === "creado") cuenta.creados++;
          else if (paso === "fallo") fallos.push({ plane_user_id: link.plane_user_id, error });
          else inciertos.push({ persona: link.persona, subject: link.subject, plane_user_id: link.plane_user_id, motivo: error ?? "exists" });
        });
      }
    } finally { await d.cerrar(); }
    const despues = compare(await want(), await client.list());
    return { code: fallos.length || inciertos.length ? 1 : 0, out: JSON.stringify({ ...cuenta, fallos, inciertos, sobran: sobran.length,
      despues: { faltan: despues.faltan.length, sobran: despues.sobran.length, iguales: despues.iguales } }) };
  }
  // deshacer: only what that filling marked as created (a 201 of its own), with the whole trio (a 409 link_mismatch
  // does not touch another person's). An uncertain one or an intention with no result is never withdrawn: it is listed,
  // and the command exits with an error.
  const { cabecera, vinculos } = await leerDiario(args[0]);
  if (cabecera.issuer !== client.issuer || cabecera.workspace !== client.workspace) return { code: 1, out: "el mapa es de otro issuer o workspace" };
  const creados = vinculos.filter(v => v.paso === "creado");
  const decidir = vinculos.filter(v => v.paso === "incierto" || v.paso === "intento")
    .map(({ persona, subject, plane_user_id, paso }) => ({ persona: persona ?? null, subject, plane_user_id, motivo: paso === "intento" ? "sin_resultado" : "incierto" }));
  const results = await apply(client, creados.map(link => ({ op: "remove", user_id: link.plane_user_id, link: { subject: link.subject, plane_user_id: link.plane_user_id } })));
  const fallos = results.filter(r => !r.ok).map(({ user_id, error }) => ({ plane_user_id: user_id, error }));
  return { code: fallos.length || decidir.length ? 1 : 0, out: JSON.stringify({ retirados: results.filter(r => r.ok && r.result === "deleted").length,
    ya_no_estaban: results.filter(r => r.ok && r.result === "absent").length, fallos, decidir }) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { loadDatabaseConfig, loadOidcConfig, loadPlaneLinkConfig } = await import("../config.mjs");
  const { connect } = await import("../db.mjs");
  const db = connect(await loadDatabaseConfig());
  try {
    const oidc = await loadOidcConfig();
    const planeLink = await loadPlaneLinkConfig(process.env, { oidc, workspace: currentSettings().OIKSYS_WORKSPACE ?? INSTALLATION.workspace });
    const { code, out } = await run(process.argv.slice(2), { db, planeLink });
    (code ? console.error : console.log)(out);
    process.exitCode = code;
  } finally { await db.close(); }
}
