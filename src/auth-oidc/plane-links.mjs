// Kit that fills in the link with Plane (oidc-link.v1), inside the BFF's container and with its configuration
// (OIKSYS_BFF_PLANE_LINK_*). People who had both an OikSys login and Plane before it do not go through an
// administrator's order: this kit creates their link in Plane. With a copy, a comparison before and after, and a way
// back.
// `comparar`: what Plane should have (from the BFF's map) against what it has; it writes nothing.
// `copia <file>` saves what Plane has today (GET), 0600; it is the copy before filling in.
// `rellenar <copy> <map>`: if Plane is still as in the copy, it creates the missing links; it withdraws nothing (what
// is left over is only reported).
// `deshacer <map>` withdraws exactly the links that that filling marked as created.
// The map is a journal (one JSON line per entry, with fsync) that is opened before anything is written in Plane: if it
// already exists, or cannot be created, the filling stops without touching Plane. For each link: GET (it is
// still missing), `intento`, POST and its result. Only a 201 «created» really received is `creado`: it is the only
// thing that `deshacer` withdraws. A 200 «exists» (somebody else created it between the GET and the POST) or a lost or
// odd answer is `incierto`: it may be somebody else's, and it is never attributed from what a GET says. `deshacer` does
// not withdraw an uncertain one or an intention left without a result: it lists them for a person to decide.
import { open, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { constants } from "node:fs";
import { pathToFileURL } from "node:url";
import { IdentityMap } from "./identity-map.mjs";
import { wanted, validLink, apply, PlaneLinkError } from "../plane-oidc-link.mjs";
import { INSTALLATION } from "../installation.mjs";
import { currentSettings } from "../settings.mjs";

export const USAGE = `usage: node src/auth-oidc/plane-links.mjs comparar
         node src/auth-oidc/plane-links.mjs copia <file>
         node src/auth-oidc/plane-links.mjs rellenar <copy> <map>
         node src/auth-oidc/plane-links.mjs deshacer <map>`;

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
const notWritten = error => error instanceof PlaneLinkError && (["token_unavailable", "invalid_link"].includes(error.code)
  || (error.status >= 400 && error.status < 500));

// The journal of the filling: new and 0600 (O_EXCL: if it already exists, Plane is not touched), and each entry with an
// fsync of the file (and of the directory, when creating it) before going on.
async function openJournal(path, header) {
  const file = await open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW | constants.O_APPEND, 0o600);
  const append = async value => { await file.write(JSON.stringify(value) + "\n"); await file.sync(); };
  try {
    await append(header);
    const dir = await open(dirname(path), constants.O_RDONLY);
    try { await dir.sync(); } finally { await dir.close(); }
  } catch (error) { await file.close(); throw error; }
  return { append, close: () => file.close() };
}

// Reads the journal: the header and, for each link, its last entry. A last line cut short (a stop while writing it) is
// ignored; one cut short elsewhere is not.
async function readJournal(path) {
  const lines = (await readFile(path, "utf8")).split("\n");
  if (lines.at(-1) === "") lines.pop();
  const values = [];
  for (const [i, line] of lines.entries()) {
    try { values.push(JSON.parse(line)); }
    catch { if (i === lines.length - 1) break; throw new Error(`${path}: line ${i + 1} is broken`); }
  }
  const [header, ...entries] = values;
  if (header?.schema !== "oiksys.plane-links.v1" || header?.tipo !== "mapa") throw new Error(`${path}: it is not a map of the kit`);
  const states = new Map();
  for (const entry of entries) {
    if (!validLink(entry) || !["intento", "creado", "existia", "incierto", "fallo"].includes(entry.paso)) throw new Error(`${path}: unexpected entry`);
    const k = key(entry);
    // «existia» comes from the earlier GET, with no attempt; what a POST resolves does not.
    if (entry.paso !== "intento" && entry.paso !== "existia" && states.get(k)?.paso !== "intento") throw new Error(`${path}: a result with no attempt`);
    states.set(k, { subject: entry.subject, plane_user_id: entry.plane_user_id, persona: entry.persona ?? states.get(k)?.persona, paso: entry.paso });
  }
  return { header, links: [...states.values()] };
}

const includesLink = (links, link) => links.some(l => key(l) === key(link));

async function readLinks(path, field) {
  const value = JSON.parse(await readFile(path, "utf8"));
  const links = value?.[field];
  if (value?.schema !== "oiksys.plane-links.v1" || !Array.isArray(links) || !links.every(validLink)) throw new Error(`${path}: it is not a file of the kit`);
  return value;
}

export async function run(argv, { db, planeLink }) {
  const [order, ...args] = argv;
  const arity = { comparar: 0, copia: 1, rellenar: 2, deshacer: 1 };
  if (!Object.hasOwn(arity, order) || args.length !== arity[order]) return { code: 2, out: USAGE };
  if (!planeLink) return { code: 2, out: "no OIKSYS_BFF_PLANE_LINK_TOKEN_FILE: the link with Plane is off" };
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
    return { code: 0, out: `copia: ${links.length} links in ${args[0]}` };
  }
  if (order === "rellenar") {
    const copy = await readLinks(args[0], "links"), now = tidy(await client.list());
    if (copy.issuer !== client.issuer || copy.workspace !== client.workspace || JSON.stringify(tidy(copy.links)) !== JSON.stringify(now)) {
      return { code: 1, out: "Plane has changed since the copy: make another copy and compare again. Nothing was written." };
    }
    const rows = await new IdentityMap({ db }).list();
    const desired = [...wanted(rows, appIssuer).values()], { faltan: missing, sobran: extra } = compare(desired, now);
    // The generation ties the snapshot to the link that is still in force when the lock is taken.
    const people = new Map(rows.filter(r => r.status === "active" && r.issuer === appIssuer)
      .map(r => [key(r), { id: r.id, generation: r.generation }]));
    let d;
    try { d = await openJournal(args[1], { ...meta, tipo: "mapa" }); }
    catch (error) { return { code: 1, out: `cannot open the map ${args[1]} (${error.code ?? error.message}): nothing was written in Plane` }; }
    const tally = { creados: 0, ya_estaban: 0 }, failures = [], uncertain = [];
    try {
      for (const wantedLink of missing) {
        const expected = people.get(key(wantedLink));
        const link = { ...wantedLink, persona: expected?.id ?? null };
        const present = includesLink(await client.list(), link);
        await new IdentityMap({ db }).tx(async tx => {
          const [current] = await tx.query(`SELECT 1 FROM oiksys_identities i JOIN oiksys_users u ON u.id=i.user_id
            WHERE i.issuer=$1 AND i.subject=$2 AND i.user_id=$3 AND i.generation=$4
              AND u.status='active' AND u.plane_user_id=$5`,
            [appIssuer, link.subject, expected?.id ?? null, expected?.generation ?? null, link.plane_user_id]);
          if (!current) { failures.push({ plane_user_id: link.plane_user_id, error: "identidad_cambiada" }); return; }
          // The POST and its journal stay inside the same lock as withdrawing or deactivating.
          if (present) { await d.append({ paso: "existia", ...link }); tally.ya_estaban++; return; }
          await d.append({ paso: "intento", ...link });
          let step, error = null;
          try { step = (await client.create(link)) === "created" ? "creado" : "incierto"; }
          catch (e) { error = e instanceof PlaneLinkError ? e.code : "unexpected"; step = notWritten(e) ? "fallo" : "incierto"; }
          await d.append({ paso: step, ...link, ...(error ? { error } : {}) });
          if (step === "creado") tally.creados++;
          else if (step === "fallo") failures.push({ plane_user_id: link.plane_user_id, error });
          else uncertain.push({ persona: link.persona, subject: link.subject, plane_user_id: link.plane_user_id, motivo: error ?? "exists" });
        });
      }
    } finally { await d.close(); }
    const afterwards = compare(await want(), await client.list());
    return { code: failures.length || uncertain.length ? 1 : 0, out: JSON.stringify({ ...tally, fallos: failures, inciertos: uncertain, sobran: extra.length,
      despues: { faltan: afterwards.faltan.length, sobran: afterwards.sobran.length, iguales: afterwards.iguales } }) };
  }
  // deshacer: only what that filling marked as created (a 201 of its own), with the whole trio (a 409 link_mismatch
  // does not touch another person's). An uncertain one or an intention with no result is never withdrawn: it is listed,
  // and the command exits with an error.
  const { header, links } = await readJournal(args[0]);
  if (header.issuer !== client.issuer || header.workspace !== client.workspace) return { code: 1, out: "the map belongs to another issuer or workspace" };
  const created = links.filter(v => v.paso === "creado");
  const undecided = links.filter(v => v.paso === "incierto" || v.paso === "intento")
    .map(({ persona: person, subject, plane_user_id, paso: step }) => ({ persona: person ?? null, subject, plane_user_id, motivo: step === "intento" ? "sin_resultado" : "incierto" }));
  const results = await apply(client, created.map(link => ({ op: "remove", user_id: link.plane_user_id, link: { subject: link.subject, plane_user_id: link.plane_user_id } })));
  const failures = results.filter(r => !r.ok).map(({ user_id, error }) => ({ plane_user_id: user_id, error }));
  return { code: failures.length || undecided.length ? 1 : 0, out: JSON.stringify({ retirados: results.filter(r => r.ok && r.result === "deleted").length,
    ya_no_estaban: results.filter(r => r.ok && r.result === "absent").length, fallos: failures, decidir: undecided }) };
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
