// Names, guide excerpts and work for one invented day. Only seed() grants access.
import { ANA, BEA, OWNER, GUEST } from "../../../test-support/herramientas.mjs";
import { Membership, seedMembership } from "../../../src/membership.mjs";
import { ClientRegistry } from "../../../src/clientes.mjs";

export const people = { video: ANA, paid: BEA, accounts: "00000000-0000-4000-8000-000000000006",
  colleague: "00000000-0000-4000-8000-000000000007" };
export const names = { [ANA]: "Lucía Prado", [BEA]: "Marta Gil", [people.accounts]: "Hugo Sáez",
  [people.colleague]: "Inés Río", [OWNER]: "Olga Ejemplo", [GUEST]: "Cliente invitado" };
const agents = { video: "ag_vvvvvvvvvvvvvvvvvvvv", paid: "ag_pppppppppppppppppppp", accounts: "ag_cccccccccccccccccccc" };
const labels = { video: "Agente de Lucía", paid: "Agente de Paid media", accounts: "Agente de Cuentas" };
export const roles = { video: "studio", paid: "paid", accounts: "accounts" };

export function actor(key, agent = false) {
  const person_id = people[key], area = key === "colleague" ? "video" : key;
  return { id: agent ? agents[key] : person_id, name: agent ? labels[key] : names[person_id], area, agent, person_id };
}

const sur = "cl_00000000000000000000000001", north = "cl_00000000000000000000000002";
export const guides = [
  { client_id: sur, source: "Ficha de invierno · Vídeo vertical · §2",
    text: "Para la campaña de invierno de Grupo Ejemplo Sur, preparar vídeos de 15 segundos en 9:16. Mostrar la oferta en los primeros 3 segundos." },
  { client_id: north, source: "Manual de marca Norte · §3",
    text: "En las piezas de taller, usar el logotipo azul sobre fondo blanco." },
];

export async function seed({ db, roleStore, permisosStore: store }) {
  const registry = new ClientRegistry(db);
  for (const [id, name] of [[sur, "Grupo Ejemplo Sur"], [north, "Concesionario Norte"]])
    await registry.create(OWNER, { name }, () => true, () => id);

  const owner = { id: OWNER, ...await roleStore.effective({ id: OWNER, is_guest: false }) };
  const changes = [];
  for (const [key, user_id] of Object.entries(people)) {
    const { area } = actor(key), clients = area === "accounts" ? [north] : [sur];
    await roleStore.seen({ id: user_id, display_name: names[user_id], is_guest: false });
    const assignment = await roleStore.confirm(owner, user_id, roles[area]);
    if (assignment.status !== 200) throw new Error("Cannot seed request roles");
    const actions = ["leer", "ask", "close"];
    if (key === "video" || key === "paid") actions.push("answer", "approve");
    for (const action of actions) changes.push({ kind: "persona", user_id, app: "requests", action, clients });
    if (agents[key]) {
      await store.setAgent(agents[key], labels[key], "active");
      changes.push({ kind: "agente", agent_id: agents[key], app: "requests", action: "leer", clients });
      for (const action of ["leer", "editar"]) changes.push({ kind: "persona", user_id, app: "mcp", action, clients: "*" });
    }
  }
  await seedMembership(db);
  await new Membership(db, "1").prepare();
  const result = await store.update(owner, { version: await store.version(), changes }, () => owner);
  if (result.status !== 200) throw new Error("Cannot seed request permissions");
}

// kind, subject, context, optional draft and source. Times are relative to startup.
const work = [
  ["question", "¿Qué oferta destacamos en el cierre?", "Estoy montando la última cartela del carrusel."],
  ["assignment", "Preparar una portada sin precio", "Para la versión sin promoción del anuncio de taller."],
  ["problem", "Se corta la línea legal", "En el móvil la última línea queda debajo del botón."],
  ["question", "¿Podemos usar la foto de la feria?", "Nos falta una imagen para la cabecera.",
    "Sí, solo en la cabecera de la web hasta enero.", "Cesión de imágenes · Feria · p. 2"],
  ["assignment", "Adaptar el vídeo al formato cuadrado", "Hace falta una versión para el catálogo.",
    "La prueba cuadrada ya está en la carpeta de revisión.", "Catálogo · Prueba 04"],
  ["problem", "La ficha de la oferta no abre", "El enlace de la pieza del lunes devuelve un error.",
    "El destino correcto figura en la segunda fila de la hoja.", "Plan de medios · Destinos · fila 2"],
  ["question", "¿Cuál es el color de la campaña?", "Para el marco de las fotos de equipo.",
    "Usamos azul oscuro sobre blanco.", "Guía de marca · Paleta de invierno"],
  ["assignment", "Separar las pistas de voz y música", "Hay que preparar una versión sin locución.",
    "Hay dos pistas independientes en el proyecto.", "Proyecto de radio · Mezcla 03"],
  ["problem", "El mapa apunta al taller antiguo", "La vista previa muestra otra calle.",
    "La segunda versión de la ficha ya incluye la sede nueva.", "Directorio de sedes · revisión 2"],
  ["question", "¿Dónde colocamos el precio?", "Para la pieza vertical de financiación.",
    "Encima del botón, con el plazo debajo en la misma cartela.", "Guía de financiación · Ejemplo B"],
  ["assignment", "Guardar una copia sin rótulos", "Para que el equipo pueda reutilizar las tomas.",
    "La copia limpia está en el archivo de diciembre.", "Archivo de vídeo · Diciembre · máster 2"],
  ["problem", "No se lee el teléfono", "En pantallas pequeñas se pierde el contraste.",
    "La plantilla clara ya incluye una banda oscura detrás del número.", "Plantillas · Contacto · v3"],
];

export function samples(now) {
  const time = ms => new Date(ms).toISOString();
  return work.map(([kind, subject, text, reply, source], i) => {
    const state = ["open", "waiting", "answered", "closed"][Math.floor(i / 3)];
    const to = i % 2 ? "video" : "paid", from = to === "video" ? "paid" : "video";
    const start = now - (i + 1) * 3600000;
    const draft = reply ? { text: reply, source, author: actor(to, true), created_at: time(start + 300000) } : null;
    const answer = i >= 6 ? { text: reply, source, author: actor(to), created_at: time(start + 900000) } : null;
    return { id: `sample-${i + 1}`, client_id: sur, to, kind, subject, text,
      due: time(now + (i % 4) * 86400000).slice(0, 10), state, requester: actor(from, i % 3 !== 0),
      created_at: time(start), draft, answer, closed_by: i >= 9 ? actor(from) : null,
      closed_at: i >= 9 ? time(start + 1800000) : null, sample: true };
  });
}
