// Two invented companies made from the example: one that only drops a role, and one with its own roles and sections.
import { cpSync, readFileSync, writeFileSync } from "node:fs";
const base = "/srv/new/deploy/example", read = f => JSON.parse(readFileSync(f, "utf8")), write = (f, v) => writeFileSync(f, JSON.stringify(v, null, 1));
for (const name of ["fewer", "shop", "legacy"]) cpSync(base, `/srv/company/${name}`, { recursive: true });
const agency = read(`${base}/roles.json`), plugins = read(`${base}/roles-plugins.json`);
// The agency without Agile Coach.
write("/srv/company/fewer/roles.json", { ...agency, roles: agency.roles.filter(r => r.id !== "agile"), departments: agency.departments.filter(d => d !== "agile"), departmentLabels: { management: "Gerencia" } });
{ const p = structuredClone(plugins); delete p.manifest.roles.agile; write("/srv/company/fewer/roles-plugins.json", p); }
// A shop with a workshop. It has Plane, and sells on line.
const levels = o => Object.fromEntries(Object.entries({ home: "full", plan: "full", results: "full", paid: "full", orders: "full", webs: "full", ...o }).filter(([, v]) => v));
const shop = { version: 1, departments: ["repair", "sales"], administrators: ["admin"],
  areas: [{ id: "taller", label: "Taller", entries: ["orders"] }, { id: "tienda", label: "Tienda", entries: ["paid", "results", "webs"] }],
  sections: [
    { id: "home", label: "Inicio", group: "general", status: "ready", icon: "home", description: "El día." },
    { id: "plan", label: "Agenda", group: "general", status: "ready", icon: "plan", description: "Las citas." },
    { id: "orders", label: "Órdenes", group: "general", status: "module", href: "/ordenes/", icon: "boards", description: "Las reparaciones." },
    { id: "paid", label: "Publicidad", group: "general", status: "ready", icon: "paid", description: "Los anuncios de la tienda." },
    { id: "results", label: "Ventas", group: "general", status: "ready", icon: "results", description: "Las ventas." },
    { id: "webs", label: "Tienda en línea", group: "applications", status: "ready", icon: "webs", description: "La web." },
  ],
  roles: [{ id: "admin", label: "Dirección", access: levels({}) }, { id: "sales", label: "Ventas", access: levels({}) },
    { id: "repair", label: "Reparación", access: levels({ paid: "none", results: undefined, webs: "none" }) }, { id: "client", label: "Cliente", access: {} }] };
write("/srv/company/shop/roles.json", shop);
{ const p = structuredClone(plugins); p.manifest.roles = Object.fromEntries(shop.roles.map(r => [r.id, { install: [], pending: [] }])); write("/srv/company/shop/roles-plugins.json", p); }
// The installation of before: the same folder with no roles.json.
import { rmSync } from "node:fs"; rmSync("/srv/company/legacy/roles.json");
