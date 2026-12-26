// What the sample proposes. The words are for the owner, who reads them on a phone: every one has to be true on the
// version that is being touched, with that change alone.
//
// ORDER is the order they are read in, and their numbers. Moving an id moves the change everywhere; taking it out takes it
// out of the guide, of «Qué cambia» and of the new side, where that part is again as it is today.
const ORDER = ["rows", "client", "figures", "write", "find", "people", "pieces", "who", "said", "beside", "plan", "where", "menu"];
/** Faults that are being corrected anyway: they can be seen, and nobody is asked about them. */
const FAULTS = ["kept", "turned"];
//   (key)   the name better.js asks for: with it off, that part is as it was
//   where   the addresses it changes, with the company before when it is only of one. Without it, every page
//   gain, lose, base   what is won, what goes away and what it leans on
//   note    what does not really work in the sample, or what somebody could expect and is not so
//   piece   the one of docs/interface-plan.md, section 6, it would go in: number and name
//   go      where it is best seen: [company, address, what to do there]; more, another place: [company, address, its name]
//   only    "phone" or "computer" when the other one does not change
//   state   of a fault: who is correcting it
const ALL = {
  rows: { name: "Inicio de un vistazo", short: "Caben más tareas, cada pieza lleva su imagen y lo tuyo se acaba con una casilla.", where: ["^/next/($|\\?)"],
    gain: "En el iPhone se ven seis tareas enteras sin bajar. Hoy, cuatro.",
    lose: "Se van los botones de la derecha, como «Revisar» o «Abrir»: se toca el nombre de la tarea. La casilla la acaba al momento, y se puede deshacer.",
    base: "En la prueba, el mensaje que más costó encontrar estaba en «Te toca», más abajo de lo que se veía.",
    piece: [0, "Inicio, Clientes y Menú"], go: ["example", "/next/", "Abre una tarea. Después acaba otra con su casilla."] },
  client: { name: "La ficha del cliente empieza por lo pendiente", short: "Lo que hay que hacer con ese cliente, lo primero. Y un índice para ir a cada parte.", where: ["^/next/clientes/"],
    gain: "Antes de llamar se ve qué está pendiente. Hoy la ficha puede decir «Nada pendiente» y tener una tarea atrasada.",
    lose: "Las cifras quedan más abajo, a un toque en el índice.",
    base: "En la prueba, la ficha de la óptica decía «Nada pendiente» y su tarea atrasada seguía en Inicio. Ese encargo no se pudo terminar.",
    piece: [0, "Inicio, Clientes y Menú"], go: ["example", "/next/clientes/", "Abre Óptica Nortelia."] },
  figures: { name: "Meta y Google, por separado", short: "Cada plataforma con sus cifras. Y si faltan días, no sale una bajada que quizá no existe.", where: ["example:^/next/resultados/"],
    gain: "Se lee qué va bien en Meta y qué va mal en Google. Si de un mes solo han llegado siete días, lo dice, en vez de enseñar una caída del 75 %.",
    lose: "Un cliente con dos plataformas ya no tiene un porcentaje único en la lista.",
    note: "Si faltan días y aun así ha subido, la subida sí sale, y puede quedarse corta. Google y los días que faltan se han puesto para verlo, iguales en el antes y en el después.",
    base: "Es uno de los tres fallos que ya conoces. En la prueba, el titular decía 48 menos y la lista 11 menos, sin explicar la diferencia.",
    piece: [6, "Resultados y Plan"], go: ["example", "/next/resultados/", "Mira los anuncios del hotel, y después los de la panadería."] },
  write: { name: "Pedir cambios sin dudar qué se envía", short: "Mientras escribes no está «Aprobar», solo el botón que envía.", where: ["^/next/($|\\?)", "example:^/next/estudio/"],
    gain: "No se puede aprobar por error lo que se quería corregir. En el iPhone, el botón que envía está abajo, donde hoy está «Aprobar».",
    lose: "Para aprobar hay que pulsar antes «Cancelar». Lo escrito se conserva.",
    note: "Con el teclado abierto, el botón de enviar sigue donde está hoy.",
    base: "En la prueba hubo que parar: se buscaba enviar abajo y allí seguía «Aprobar».",
    piece: [5, "Piezas"], also: [0, "Inicio, Clientes y Menú"], go: ["example", "/next/estudio/", "Abre la primera y pulsa «Pedir cambios»."] },
  find: { name: "Buscar, antes de escribir", short: "Al abrir el buscador salen lo último que has abierto y lo que puedes crear.",
    gain: "Volver a una de las cuatro últimas cosas son dos toques, sin escribir. Desde ahí también se empieza un pendiente, un cliente o una invitación.",
    lose: "Nada. Al escribir, busca como hoy.",
    note: "En el iPhone, con un cliente o una pieza abiertos no hay lupa, como hoy.",
    base: "Hoy el buscador vacío solo dice «Escribe al menos dos letras». Slack y Linear dejan crear desde cualquier pantalla.",
    piece: [2, "El buscador"], go: ["example", "/next/estudio/", "Abre una pieza, vuelve y pulsa la lupa."] },
  people: { name: "Lo que falta de cada persona, en su fila", short: "Dar un puesto o repetir una invitación sin abrir su ficha. Y buscar por puesto.", where: ["^/equipo/"],
    gain: "Quien espera algo tiene un botón que dice qué hace, y pregunta antes de hacerlo. Al escribir «Cuentas» sale quien está en Cuentas.",
    lose: "En el iPhone, esas filas son más altas.",
    base: "En la prueba, buscar «Cuentas» respondía «Nadie se llama así», y costó siete toques saber quién era.",
    piece: [3, "Administración y Mi perfil"], go: ["example", "/equipo/", "Pulsa «Dar un puesto». Después busca «Cuentas»."] },
  pieces: { name: "Las piezas, en imágenes", short: "Se reconocen sin abrirlas. Con un toque se vuelve a la lista de hoy.", where: ["example:^/next/estudio/"],
    gain: "Lo que está en revisión se ve en grande.",
    lose: "Caben menos en cada pantalla. Quién la hizo y «Revisar» están al abrirla.",
    base: "Es mi criterio, no sale de la prueba: es trabajo visual, y hoy la imagen mide poco más que un icono.",
    piece: [5, "Piezas"], go: ["example", "/next/estudio/", "Cambia entre «Imágenes» y «Lista»."] },
  who: { name: "A quién se lo pasas, con su puesto", short: "Al asignar se lee «Bea Ejemplo · Cuentas», y no solo el nombre.", where: ["^/next/($|\\?|clientes)"],
    gain: "Quien acaba de llegar sabe a quién pasarle algo sin mirarlo en Administración.",
    lose: "Nada. Las líneas son algo más largas.",
    note: "Lo asignado no llega a Plane. En una empresa de verdad, el puesto lo tiene que dar el servicio de tareas.",
    base: "En la prueba hubo que mirar antes quién llevaba Cuentas: la lista solo tenía nombres.",
    piece: [9, "«Más tarde» y los pendientes"], go: ["example", "/next/", "Abre la tarea atrasada y pulsa «…»."] },
  said: { name: "Lo que se pulsa y lo que ha pasado", short: "En Citas, «Marcar llegada» es el botón y «Ha llegado» es lo que ya pasó. La lista de cortes dice que se guarda sola.", where: ["clinic:^/citas/", "clinic:^/next/($|\\?)", "workshop:^/m/cortes/"],
    gain: "En recepción se lee quién ha llegado. En el taller no se busca un botón de guardar que no existe.",
    lose: "La cita que ya ha llegado ocupa algo más.",
    base: "En la prueba, «Ha llegado» era un botón en una pantalla y un estado en otra. Y se buscó cómo guardar la lista.",
    piece: [12, "Los ejemplos: clínica y taller"], go: ["clinic", "/citas/", "Pulsa «Marcar llegada»."], more: ["workshop", "/m/cortes/", "La lista de cortes del taller"] },
  beside: { name: "En el ordenador, siempre una tarea abierta", short: "La lista a un lado y la tarea al otro. Al acabar una, se abre la siguiente.", where: ["^/next/($|\\?)"], only: "computer",
    gain: "Se empieza a trabajar sin elegir. Las flechas del teclado pasan de una a otra.",
    lose: "La lista es más estrecha y los títulos ocupan más líneas. Con la equis vuelve a ocupar todo el ancho.",
    base: "Es la que más depende del gusto, y no sale de la prueba. Así funcionan las aplicaciones de correo.",
    piece: [0, "Inicio, Clientes y Menú"], go: ["example", "/next/", "Usa las flechas del teclado."] },
  plan: { name: "Plan, con marcas", short: "Los cuatro pasos de cada campaña son marcas, y se ve cuál falta.", where: ["example:^/next/planificador/"],
    gain: "De un vistazo se ve dónde está parada cada campaña. En el iPhone salen los cuatro pasos, que hoy no están.",
    lose: "La fecha de la oferta y el número de anuncios se leen al abrir la campaña.",
    base: "Es mi criterio, no sale de la prueba: hoy cada fila repite «Generados», «Terminada» y «Sin publicar».",
    piece: [6, "Resultados y Plan"], go: ["example", "/next/planificador/", "Busca qué campaña necesita algo."] },
  where: { name: "Contar un problema de una aplicación", short: "Al contarlo se elige qué aplicación falla. Hoy la lista solo tiene OikSys y Plane.", where: ["^/next/guias/"],
    gain: "El problema llega a la lista de OikSys, y dentro pone de qué aplicación es.",
    lose: "Nada.",
    note: "No le llega a quien lleva esa aplicación. Y desde aquí no sale de la muestra.",
    base: "En la prueba se buscó «Anuncios» en esa lista y no estaba.",
    piece: [14, "Contar un problema"], go: ["example", "/next/guias/", "Pulsa «Contar un problema»."] },
  menu: { name: "El menú, en cuadrícula", short: "Todas las aplicaciones a la vista al abrir el menú.", where: ["^/next/todo/"], only: "phone",
    gain: "Se ven 17 de las 18 entradas sin bajar. Hoy, cinco.",
    lose: "La frase que explica cada entrada ya no se lee. El filtro la sigue encontrando. «Crear una herramienta» queda más abajo.",
    base: "En la prueba hubo que bajar para encontrar Administración.",
    piece: [0, "Inicio, Clientes y Menú"], go: ["example", "/next/todo/", "Busca «Tableros»."] },

  kept: { name: "Lo que escribes no se pierde", short: "Hoy, si alguien te cambia el menú mientras escribes, la página se carga otra vez y se borra lo escrito. En la nueva se queda.", where: ["^/m/", "^/citas/", "^/equipo/", "^/next/($|\\?|empresa|clientes|estudio|guias)"],
    state: "Ya se está arreglando.",
    note: "El cambio de menú lo hace un botón de la muestra. Lo que pasa después es real.",
    base: "Es otro de los tres fallos. Probado en ocho sitios de las dos versiones: hoy se pierde en tres (invitar a alguien, crear un cliente y contar un problema) y en la nueva en ninguno.",
    piece: [0, "Inicio, Clientes y Menú"], also: [4, "Las herramientas en el mismo marco"], go: ["example", "/next/clientes/", "Abre «Qué cambia» y pulsa «Cambiarme el menú en 15 segundos». Después pulsa «+», escribe un nombre y espera."] },
  turned: { name: "El móvil de lado", short: "Hoy la barra tapa el principio de cada línea en Anuncios, CRM y Tableros. En la nueva no tapa nada.", where: ["^/(anuncios|crm|tableros)/"], only: "phone",
    state: "Se arregla al poner las aplicaciones en el mismo marco.",
    note: "Esas aplicaciones no están instaladas en la muestra: se ve su página de aviso, en el mismo sitio.",
    base: "Es otro de los tres fallos. Medido en tres tamaños de móvil: hoy la barra tapa once partes de Anuncios y once de CRM, y en la nueva ninguna.",
    piece: [4, "Las herramientas en el mismo marco"], go: ["example", "/crm/", "Gira el móvil."] },
};
export default [...ORDER.map((id, i) => ({ id, n: i + 1, ...ALL[id] })), ...FAULTS.map((id) => ({ id, fault: true, ...ALL[id] }))];
