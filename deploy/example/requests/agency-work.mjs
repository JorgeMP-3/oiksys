// The rest of the agency while Peticiones is on. The people of the case sit at desks the example already has, so nobody
// has two jobs, and the work around them tells the same story: the carousel is ready to go out with last week's price,
// and nothing in the portal says yet that it has changed. Only this process sees it; the example keeps its own.
import { PEOPLE, START } from "../../work-demo.mjs";

export async function agencyWork({ people, clients, change }) {
  const desks = Object.fromEntries(Object.values(people).filter(one => one.desk).map(one => [one.desk, one]));
  for (const entry of PEOPLE.agency) if (desks[entry[0]]) entry[1] = desks[entry[0]].name;
  const name = key => PEOPLE.agency.find(([id]) => id === key)[1].split(" ")[0];
  function start(client) {
    const world = START.agency(client), hotel = client(0), author = people[change.from].desk;
    const piece = world.pieces.find(one => one.n === 1);
    // Its number is another one because the news of the example hang from the first one, and they tell the change.
    Object.assign(piece, { n: 101, state: "approved", approvedAgo: 20, author, note: "Tres tarjetas, con el precio en la primera." });
    world.tasks.unshift({ id: "carousel", title: "Publicar el carrusel de la escapada Salina", client: hotel, due: 0, who: author,
      text: "Está aprobado y sale hoy. Lleva el precio de 239 € que dio Paid media la semana pasada." });
    const upload = world.tasks.find(one => one.id === "t2");
    upload.text = "Las fotos y el carrusel están aprobados. La campaña empieza el lunes.";
    const music = world.notices.find(one => one.id === "n2");
    music.text = `El cliente pide por correo cambiar la música del cierre. Avisa a ${name("marta")} antes de dar el visto bueno.`;
    // A message about the hotel is of the hotel: without a client, whoever sorts them would read it.
    world.conversations.find(one => one.id === "rcp_1").client = hotel;
    return world;
  }
  const only = new Map(Object.values(people).filter(one => one.only).map(one => [one.id, one.clients.map(key => clients[key].name)]));
  return { fixtures: { people: PEOPLE.agency, start },
    projects: (id, all) => only.has(id) ? all.filter(project => only.get(id).includes(project.name)) : all };
}
