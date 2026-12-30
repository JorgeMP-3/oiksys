import { randomBytes } from "node:crypto";
import { CLIENTS } from "../deploy/adverts/server/agency.mjs";
import { addDays } from "../deploy/campaigns/server/pieces.mjs";
import pages from "../public/_frame/v1/pages.js";
import { frameRoute, usualLocation } from "../src/frame-entry.mjs";
import { chooser, profiles } from "./agency.es.mjs";
import { task, uuid } from "./invented-plane.mjs";

const ALL = CLIENTS.map(one => one.id);
const CLIENT_LIST = { admin: ALL, accounts: ALL, studio: ["lumbre", "timon"], paid: ["brizal", "lumbre"] };
const PROJECTS = Object.fromEntries(ALL.map((id, i) => [id, uuid(3, i + 1)]));

/** The same people in the directory and in Plane, with membership of their own projects. */
export async function agency(day, apps) {
  const { OWNER, ANA, BEA, GUEST } = await import("./tools.mjs");
  const team = profiles.map(([job, name], i) => ({
    job, name, subject: ["dueno", "empleado", "studio", "paid"][i], id: [OWNER, ANA, BEA, uuid(1, 4)][i],
    membership: "team", clients: CLIENT_LIST[job],
    plane: { id: uuid(2, i + 1), name, email: job + "@example.test", key: "plane_api_" + randomBytes(16).toString("hex") },
  }));
  const people = Object.fromEntries(team.map(person => [person.subject, person]));
  // Only for the frame test of a guest.
  people.invitado = { id: GUEST, name: "Clara Valle", membership: "client" };
  const [owner, accounts, studio, paid] = team;
  const roles = { admin: owner, management: owner, administration: owner, accounts, member: accounts, agile: accounts, client: accounts,
    sin: accounts, studio, nora: studio, paid };
  const installed = new Set([...Object.values(apps).map(([path]) => path), "/equipo/"]);
  const absent = new Set([pages.plan, pages.results, pages.studio, pages.paid, pages.webs, pages.tray]);
  function destination(path) {
    if (installed.has(path)) return path;
    const canonical = usualLocation(path) ?? path;
    const route = frameRoute(canonical, { live: true });
    return route?.file && !absent.has(route.file.slice(0, -"index.html".length)) ? canonical : pages.home;
  }
  async function choose(req, res, url, current) {
    if (req.method !== "GET") return false;
    const role = url.searchParams.get("rol");
    if (role && (role === "si" || Object.hasOwn(roles, role)) && !url.pathname.startsWith("/api/")) {
      url.pathname = destination(url.pathname);
      return false;
    }
    const home = ["/", "/next", pages.home, "/next/index.html"].includes(url.pathname);
    if (url.pathname === "/__entrar" && !Object.hasOwn(people, url.searchParams.get("quien")) || home && !((await current())?.expires > Date.now())) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store",
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'" })
        .end(chooser(destination(url.searchParams.get("next") ?? pages.home)));
      return true;
    }
    return false;
  }
  const projects = {};
  for (const id of ALL) {
    const members = Object.fromEntries(team.filter(person => person.clients.includes(id)).map(person => [person.plane.id, person === owner ? 20 : 15]));
    projects[PROJECTS[id]] = { members, tasks: [] };
  }
  let sequence = 0;
  const give = (client, who, name, days = 0, priority = "none") => projects[PROJECTS[client]].tasks.push(task(++sequence,
    { name, assignees: [who.plane.id], target_date: addDays(day, days), priority }));
  give("brizal", owner, "Revisar el presupuesto de la exposición", 0, "high");
  give("lumbre", owner, "Factura de noviembre", -1, "urgent");
  give("timon", owner, "Pedir las fotos nuevas", 2);
  give("brizal", accounts, "Llamar al transportista");
  give("timon", accounts, "Confirmar el horario de enero");
  give("lumbre", accounts, "Preparar la reunión del viernes", 1);
  give("lumbre", studio, "Adaptar el cartel de Reyes a la web");
  give("timon", studio, "Diseñar el horario de las clases", 1);
  give("brizal", paid, "Revisar el coste por contacto de las cocinas");
  give("lumbre", paid, "Ajustar el presupuesto de las tartas", 1);
  return { team, projects, entry: { people, roles, choose } };
}

/** One client per advertiser and one Plane project per client. Later additions have no invented campaigns. */
export async function registerClients(company) {
  const { ClientRegistry } = await import("../src/clients.mjs");
  const registry = new ClientRegistry(company.db);
  for (const sample of CLIENTS) {
    const { id } = await registry.create(company.team[0].id, { name: sample.name, plane_project_id: PROJECTS[sample.id] }, async () => true);
    company.advertisers.set(id, sample);
  }
  return Object.fromEntries([...company.advertisers].map(([id, sample]) => [sample.id, id]));
}

export function grants(team, clients) {
  const changes = [];
  for (const role of ["admin", "member"]) {
    const grant = (app, ...actions) => actions.forEach(action => changes.push({ kind: "rol", role, app, action, clients: "*" }));
    grant("plane-tasks", "leer", "terminar", "pasar", "crear");
    grant("appointments", "leer");
    grant("campaigns", "leer");
    grant("adverts", "leer");
    grant("context", "leer");
    if (role === "admin") {
      grant("appointments", "editar", "llegada");
      grant("campaigns", "editar", "aprobar");
    }
  }
  for (const person of team.slice(1)) {
    const grant = (app, actions, scope = "*") => actions.forEach(action => changes.push({ kind: "persona", user_id: person.id, app, action, clients: scope }));
    grant("clientes", ["leer"], person.job === "accounts" ? "*" : person.clients.map(id => clients[id]));
    if (person.job === "accounts") {
      grant("context", ["editar", "confirmar"]);
      grant("appointments", ["editar", "llegada"]);
      grant("campaigns", ["aprobar"]);
    }
    if (person.job === "studio") grant("campaigns", ["editar"]);
  }
  return changes;
}
