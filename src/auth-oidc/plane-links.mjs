// Kit de relleno del vínculo con Plane (oidc-link.v1, L3 de #506), dentro del contenedor del BFF y con su
// configuración (OIKSYS_BFF_PLANE_LINK_*). Las personas que ya tienen login de OikSys y Plane antes de L3 no pasan
// por una orden de admin: este kit les crea el vínculo en Plane. Con copia, comparación antes y después y vuelta:
//
//   comparar                      lo que Plane debería tener (del mapa del BFF) frente a lo que tiene; no escribe
//   copia <fichero>               guarda lo que Plane tiene hoy (GET), 0600; es la copia previa del relleno
//   rellenar <copia> <mapa>       si Plane sigue igual que en la copia, crea los vínculos que faltan; no retira nada
//                                 (lo que sobra solo se informa)
//   deshacer <mapa>               retira exactamente los vínculos que ese relleno marcó como creados
//
// El mapa es un diario (una línea JSON por anotación, con fsync) que se abre antes de escribir nada en Plane: si
// ya existe, o no se puede crear, el relleno para sin tocar Plane (NO APTO de cx4 en #536). Por cada vínculo: GET
// (sigue faltando), «intento», POST y su resultado. Solo un 201 «created» recibido de verdad es «creado»: es lo único
// que deshacer retira. Un 200 «exists» (otro lo creó entre el GET y el POST) o una respuesta perdida o rara es
// «incierto»: puede ser de otro, y nunca se atribuye por lo que diga un GET (segundo NO APTO de cx4). deshacer no
// retira un incierto ni una intención que quedó sin resultado: los lista para que los decida una persona.
import { open, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { constants } from "node:fs";
import { pathToFileURL } from "node:url";
import { IdentityMap } from "./identity-map.mjs";
import { wanted, validLink, apply, PlaneLinkError } from "../plane-oidc-link.mjs";
import { INSTALLATION } from "../installation.mjs";

export const USO = `uso: node src/auth-oidc/plane-links.mjs comparar
       node src/auth-oidc/plane-links.mjs copia <fichero>
       node src/auth-oidc/plane-links.mjs rellenar <copia> <mapa>
       node src/auth-oidc/plane-links.mjs deshacer <mapa>`;

const key = link => `${link.subject}\n${link.plane_user_id}`;
const tidy = links => links.map(({ subject, plane_user_id }) => ({ subject, plane_user_id }))
  .sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);

// Faltan: lo que el BFF quiere y Plane no tiene. Sobran: lo que Plane tiene y el BFF no quiere (no se toca).
export function compare(want, have) {
  const has = new Set(have.map(key)), wants = new Set(want.map(key));
  return { faltan: tidy(want.filter(link => !has.has(key(link)))), sobran: tidy(have.filter(link => !wants.has(key(link)))),
    iguales: want.filter(link => has.has(key(link))).length };
}

async function writePrivate(path, value) {
  // Nuevo y 0600: ni pisa una copia anterior ni la deja legible a otros.
  const file = await open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  try { await file.writeFile(JSON.stringify(value, null, 2) + "\n"); } finally { await file.close(); }
}
// Un error del POST es seguro (Plane no escribió) si no llegó a salir o si Plane respondió con su error de contrato
// (4xx). Sin respuesta, con una respuesta rara o con un 5xx, puede que sí escribiera: incierto.
const seguro = error => error instanceof PlaneLinkError && (["token_unavailable", "invalid_link"].includes(error.code)
  || (error.status >= 400 && error.status < 500));

// El diario del relleno: nuevo y 0600 (O_EXCL: si ya existe, no se toca Plane), y cada anotación con fsync del
// fichero (y del directorio, al crearlo) antes de seguir.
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

// Lee el diario: la cabecera y, por vínculo, su última anotación. Una última línea a medias (corte al escribirla)
// se ignora; una a medias en otro sitio, no.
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
    // «existia» viene del GET previo, sin intento; lo que resuelve un POST, no.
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
    // La generación ata la foto al vínculo que sigue vigente al tomar el cerrojo.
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
          // El POST y su diario quedan dentro del mismo cerrojo que retirar/desactivar.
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
  // deshacer: solo lo que ese relleno marcó como creado (un 201 suyo), con el trío completo (un 409 link_mismatch no
  // toca el de otra persona). Un incierto o una intención sin resultado nunca se retira: se lista, y sale con error.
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
    const planeLink = await loadPlaneLinkConfig(process.env, { oidc, workspace: process.env.NEXO_WORKSPACE ?? INSTALLATION.workspace });
    const { code, out } = await run(process.argv.slice(2), { db, planeLink });
    (code ? console.error : console.log)(out);
    process.exitCode = code;
  } finally { await db.close(); }
}
