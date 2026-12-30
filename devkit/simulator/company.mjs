// The company the simulator plays: its people and its clients. Without a file it is the one of the kit (people.json and
// es.mjs). A company that wants its own puts a company.json beside installation.json, or names it in
// OIKSYS_SIM_COMPANY: { name, default, people: [{ alias, name, from, role, clients }], clients: [{ alias, name }] }.
// `clients` of a person is a list of aliases, or "*". Only invented names: the simulator is for trying.
//
// The people the checks and the templates use (ana, bruno, carla, ines and invitado) are always there, with the clients
// of that company, and `listed: false`: they answer, and no list for a person shows them.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import es from "./es.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ALIAS = /^[a-z]{2,20}$/;
const read = (file) => JSON.parse(readFileSync(file, "utf8"));

const KIT = read(path.join(HERE, "people.json"));
const KIT_CLIENTS = [
  { alias: "norte", mode: "ads", brands: ["marca-a", "marca-b"], cl: "01", sources: [{ complete: true }] },
  { alias: "sur", mode: "ads", brands: ["marca-c"], cl: "02", sources: [{ complete: true }, { complete: false }] },
  { alias: "levante", mode: "ads", brands: ["marca-d", "marca-e"], cl: null, sources: [], empty_totals: true },
  { alias: "centro", mode: "shadow", brands: ["marca-f"], cl: "04", sources: [] },
].map((c) => ({ ...c, name: es.data.clients[c.alias] }));

function kitCompany() {
  return {
    name: null, default: KIT.default, clients: KIT_CLIENTS, brands: es.data.brands, ad: es.data.ad, workItem: es.data.workItem,
    people: KIT.people.map((p) => ({ ...p, ...es.people[p.alias], listed: true })),
  };
}

/** The company of a file. Whatever it does not say right stops the start: a permission read half way is worse. */
export function companyOf(value) {
  const fail = (why) => { throw new Error(es.companyWrong(why)); };
  const { name, people, clients } = value ?? {};
  const text = (x) => typeof x === "string" && x.trim() !== "" && x.length <= 80;
  if (!text(name)) fail("name");
  for (const [list, what] of [[people, "people"], [clients, "clients"]]) {
    if (!Array.isArray(list) || list.some((x) => !ALIAS.test(x?.alias ?? "") || !text(x.name))) fail(what);
    if (new Set(list.map((x) => x.alias)).size !== list.length) fail(what);
  }
  if (!people.length || clients.length < 2 || clients.length > 99) fail("clients");
  const all = clients.map((c) => c.alias);
  const reserved = new Set([...KIT.people.map((p) => p.alias), "nadie"]);
  const own = people.map((p, i) => {
    const sees = p.clients === "*" ? all : p.clients;
    if (reserved.has(p.alias) || !text(p.from) || !Array.isArray(sees) || sees.some((c) => !all.includes(c))) fail(p.alias);
    const scope = p.clients === "*" ? "*" : sees;
    return {
      alias: p.alias, name: p.name, from: p.from, explanation: p.from, id: `00000000-0000-4000-8000-00000000b${String(i + 1).padStart(3, "0")}`,
      member_type: "team", role: p.role ?? null, clients: sees, listed: true,
      permissions: { clientes: { leer: scope }, anuncios: { leer: scope }, crm: { leer: scope }, plane: { leer: "*" } },
    };
  });
  const chosen = value.default ?? own[0].alias;
  if (!own.some((p) => p.alias === chosen)) fail("default");
  // The same places of the kit's list: whoever sees every client there sees every one here.
  const place = (list) => (list.length === KIT_CLIENTS.length ? all : list.map((alias) => all[KIT_CLIENTS.findIndex((c) => c.alias === alias)]).filter(Boolean));
  const tests = KIT.people.map((p) => ({
    ...p, ...es.people[p.alias], listed: false, clients: place(p.clients),
    permissions: Object.fromEntries(Object.entries(p.permissions).map(([app, actions]) => [app,
      Object.fromEntries(Object.entries(actions).map(([action, scope]) => [action, scope === "*" ? "*" : place(scope)]))])),
  }));
  return {
    name, default: chosen, people: [...own, ...tests], ad: es.data.companyAd, workItem: es.data.companyWorkItem,
    brands: Object.fromEntries(clients.map((c) => [c.alias, c.name])),
    clients: clients.map((c, i) => ({ alias: c.alias, name: c.name, mode: "ads", brands: [c.alias], cl: String(i + 1).padStart(2, "0"), sources: [{ complete: i !== 1 }] })),
  };
}

const file = process.env.OIKSYS_SIM_COMPANY || path.join(HERE, "..", "company.json");
export const COMPANY = process.env.OIKSYS_SIM_COMPANY || existsSync(file) ? companyOf(read(file)) : kitCompany();
