// What the portal itself answers to a tool (bff.*), in the shape of its contracts and with invented data. A person here is
// one of the simulator, or one of the two that whoever administers tries a tool as (src/invented.mjs of the portal).
import { ACTIONS } from "../modules/catalogue.mjs";
import { ApiError, can } from "./ads.mjs";
import { CLIENTS } from "./data.mjs";
import es from "./es.mjs";

// The OikSys client id of each invented client (bff.clientes and bff.my-permissions agree).
export const idOf = (c) => c.oiksys_id ?? `cl_${"0".repeat(25)}3`;
const linkedToPlane = (person) => person.plane_linked !== false;
const nothingAsked = (search) => { if ([...search].length) throw new ApiError(400, "invalid_request"); };

/** By capability id. `people`: those of the team, with their name. `tools`: the manifests this person can open. `apps`: those of oiksys.permisos.v1 with a name on the screen. */
export const HANDLERS = {
  "bff.clientes": ({ person, search }) => {
    nothingAsked(search);
    return { schema_version: "oiksys.bff-clientes.v1", clients: CLIENTS.filter((c) => person.clients.includes(c.alias) && can(person, "anuncios", "leer", c)).map((c) => ({ id: idOf(c), name: c.name })) };
  },
  // Self-reads: only the caller's own data, no app permission and no person identifiers.
  "bff.my-clients": ({ person, search }) => {
    nothingAsked(search);
    const linked = linkedToPlane(person);
    const clients = CLIENTS.flatMap((c) => {
      const member = linked && person.clients.includes(c.alias);
      const throughApp = member || can(person, "anuncios", "leer", c) || can(person, "crm", "leer", c);
      if (!throughApp && !can(person, "clientes", "leer", c)) return [];
      return [{ id: idOf(c), name: c.name, plane_project_id: member ? c.id : null, ...(!throughApp ? { directory_only: true } : {}) }];
    })
      .sort((a, b) => a.name.toLocaleLowerCase("es").localeCompare(b.name.toLocaleLowerCase("es")) || a.id.localeCompare(b.id));
    return { schema_version: "oiksys.bff-my-clients.v1", plane_membership_known: linked, clients };
  },
  "bff.my-pieces": ({ person, search }) => {
    for (const [key, value] of search) if (!["cursor_pending", "cursor_to_review"].includes(key) || !value || search.getAll(key).length !== 1) throw new ApiError(400, "invalid_request");
    return { schema_version: "oiksys.bff-my-pieces.v1", alcance: "estudio-piezas", vinculado: linkedToPlane(person),
      pending: person.has_piece ? [{ id: "00000000-0000-4000-8000-000000000001", identifier: "DEMO-1", name: es.data.piece, plane_url: "https://plane.example.test/demo/browse/DEMO-1/", phase: "briefing", client_id: idOf(CLIENTS[0]), due_date: null }] : [],
      to_review: [], next_cursor: { pending: null, to_review: null } };
  },
  "bff.my-tools": ({ search, tools }) => {
    nothingAsked(search);
    // There are no permissions for each tool here: a person of the team can use every one that there is.
    return { schema_version: "oiksys.bff-my-tools.v1", tools: tools.map((m) => ({ name: m.nombre, title: m.titulo, description: m.descripcion, path: `/m/${m.nombre}/` })) };
  },
  "bff.my-name": ({ person, search }) => {
    nothingAsked(search);
    return { schema_version: "oiksys.bff-my-name.v1", id: person.id, name: person.name };
  },
  // Nobody administers here, and there is no permission to write what is known of a client: whoever has one in common.
  "bff.my-team": ({ person, search, people }) => {
    nothingAsked(search);
    const reads = (one) => CLIENTS.filter((c) => can(one, "clientes", "leer", c)).map((c) => c.alias), mine = reads(person);
    return { schema_version: "oiksys.bff-my-team.v1", people: people.filter((one) => one.id === person.id || reads(one).some((alias) => mine.includes(alias)))
      .map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "es")) };
  },
  "bff.my-permissions": ({ person, search, apps }) => {
    nothingAsked(search);
    return { schema_version: "oiksys.bff-my-permissions.v1", apps: apps.filter((app) => !app.roles || app.roles.includes(person.role))
      .map(({ id, perClient: per_client = false, actions = ACTIONS, label, labels }) => ({
        id, per_client, ...(labels ? { label, action_labels: labels } : {}),
        // Installed applications have their own actions. Built-ins keep the three historical scope fields.
        actions: Object.fromEntries((labels ? actions : ACTIONS).map((action) => {
          if (!actions.includes(action)) return [action, { all: false, clients: [] }];
          const scope = person.permissions?.[id]?.[action];
          if (!per_client) return [action, { all: scope === "*", clients: [] }];
          return [action, { all: scope === "*", clients: CLIENTS.filter((c) => can(person, id, action, c)).map(idOf).sort() }];
        })),
      })) };
  },
};
/** The apps of a list of modules that bff.my-permissions shows. */
export const shownApps = (modules) => modules.filter((m) => m.label && m.id !== "agente");
