// What the sample proposes. The words are for the owner, who reads them on a phone: every one has to be true on the
// version that is being touched, with that change alone.
//
// ORDER are the ones there is something to choose in, asked one by one in this order. FIXES are asked all together, in one
// box: what goes away with one of them is said in it, and in the box too what has to be known without opening it. The
// figures of how much is seen are the ones that can be counted in the picture beside them, and beside them it is said that
// less fits behind the door. Moving an id moves the change everywhere; taking it out takes it out of the guide, of «Qué
// cambia» and of the new side, where that part is again as it is today.
const ORDER = ["write", "client", "plan", "rows", "menu"];
const FIXES = ["filter", "first", "said", "who", "people", "figures", "find", "where"];
/** Faults that are being corrected anyway: they can be seen, and nobody is asked about them. */
const FAULTS = ["kept", "turned"];
/** What was tried and is not in any side, with its reason. */
export const LEFT = [["Las piezas, en imágenes", "escondía quién hizo cada una, y había que volver a la lista"], ["En el ordenador, siempre una tarea abierta", "dejaba fuera de la vista las últimas de hoy"]];
//   (key)   the name better.js asks for: with it off, that part is as it was
//   where   the addresses it changes, with the company before when it is only of one. Without it, every page
//   gain, lose, base   what is won, what goes away and what it leans on
//   aloud   of one in FIXES: what somebody could not want, for whoever answers the box without opening it
//   short   what changes, and before the pictures and the door, what somebody would count on and does not work yet
//   note    what does not really work in the sample, or what somebody could expect and is not so
//   piece   the one of docs/interface-plan.md, section 6, it would go in: number and name
//   go      where it is best seen, with it open already: [company, address, what to do there, what is half written: [key, text]];
//           more, another place: [company, address, its name]
//   only    "phone" or "computer" when the other one does not change
//   state   of a fault: who is correcting it
const HOME = [0, "Inicio, Clientes y Menú"], PIECE = "00000000-0000-4000-8000-000000000001", ME = PIECE, HOTEL = "cl_01040g2081040g2081040g2081", OPTICIAN = "cl_02081040g2081040g2081040g2", ALL = {
  write: { name: "Pedir cambios sin dudar qué se envía", short: "Mientras escribes no está «Aprobar», solo el botón que envía.", where: ["^/next/($|\\?)", "example:^/next/estudio/"],
    gain: "No se puede aprobar por error lo que se quería corregir. En el iPhone, el botón que envía está abajo, donde hoy está «Aprobar».",
    lose: "Para aprobar hay que pulsar antes «Cancelar». Lo escrito se conserva.",
    note: "Con el teclado abierto, el botón de enviar sigue donde está hoy.",
    base: "En las dos pruebas, quien usó la de hoy en el teléfono buscó enviar abajo, y allí seguía «Aprobar».",
    piece: [5, "Piezas"], also: HOME, go: ["example", "/next/estudio/?abre=" + PIECE, "Se abre una pieza con un cambio a medio escribir. Busca cómo enviarlo.", [`${ME}:${PIECE}`, "El precio, más grande."]] },
  client: { name: "La ficha del cliente empieza por lo pendiente", short: "Lo que hay que hacer con ese cliente, lo primero. Y un índice para ir a cada parte.", where: ["^/next/clientes/"],
    gain: "Antes de llamar se ve qué está pendiente. Hoy la ficha puede decir «Nada pendiente» y tener una tarea atrasada.",
    lose: "Las cifras quedan más abajo, a un toque en el índice.",
    note: "En el iPhone, el índice enseña cinco partes. Las demás salen deslizándolo.",
    base: "En la prueba, la ficha de la óptica decía «Nada pendiente» mientras su tarea atrasada estaba en Inicio.",
    piece: HOME, go: ["example", "/next/clientes/?cliente=" + OPTICIAN, "Se abre la ficha de Óptica Nortelia. Busca qué tiene pendiente."] },
  plan: { name: "Plan, con los cuatro pasos a la vista", short: "Cada campaña enseña sus cuatro pasos: Oferta, Legales (los textos legales), Pieza y Publicación. Con un ✓ está hecho, en azul se está haciendo, en naranja falta algo y en gris aún no le toca.", where: ["example:^/next/planificador/"], only: "phone",
    gain: "Se ve qué está hecho y qué falta sin abrir cada campaña. Hoy, en el iPhone, los cuatro pasos no salen en la lista.",
    lose: "Cada fila es más alta. En las imágenes se ven dos campañas enteras al abrir. Hoy, tres. Al probarlo cabe algo menos, porque la franja negra de arriba ocupa sitio. Para ver el resto hay que bajar más.",
    base: "En la prueba, quien usó la de hoy abrió las cinco campañas del hotel, una a una, para decir cómo iban.",
    piece: [6, "Resultados y Plan"], go: ["example", "/next/planificador/", "Busca qué le falta a cada campaña."] },
  rows: { name: "Más tareas a la vista en Inicio", short: "Las filas son más bajas, cada pieza lleva su imagen y tus tareas se acaban con una casilla.", where: ["^/next/($|\\?)"], only: "phone",
    gain: "En las imágenes se ven siete tareas enteras sin bajar. Hoy, cuatro. Al probarlo cabe algo menos, porque la franja negra de arriba ocupa sitio.",
    lose: "Se van los botones de la derecha, como «Revisar» o «Abrir»: se toca el nombre de la tarea. La casilla la acaba al momento, y se puede deshacer.",
    note: "Con todos los cambios a la vez cabe algo menos: los primeros títulos son más largos.",
    base: "En la prueba, el mensaje que más costó encontrar estaba en «Te toca», más abajo de lo que se veía.",
    piece: HOME, go: ["example", "/next/", "Abre una tarea. Después acaba otra con su casilla."] },
  menu: { name: "El menú, en cuadrícula", short: "Casi todas las aplicaciones, a la vista al abrir el menú.", where: ["^/next/todo/"], only: "phone",
    gain: "En las imágenes se ven 17 de las 18 entradas sin bajar. Hoy, cinco, y se lee el nombre de una sexta. Al probarlo cabe algo menos, porque la franja negra de arriba ocupa sitio.",
    lose: "La frase que explica cada entrada ya no se lee. El filtro la sigue encontrando. «Crear una herramienta» queda más abajo.",
    base: "En la prueba hubo que bajar para encontrar Administración. En la segunda, sin la frase, Vaultwarden se reconoció por el candado.",
    piece: HOME, go: ["example", "/next/todo/", "Busca «Tableros»."] },

  filter: { name: "Inicio, por cliente", short: "Eliges un cliente y queda solo lo suyo. Lo que comparte con otros va aparte, y arriba dice cuánto hay de cada cosa.", where: ["^/next/($|\\?)"],
    gain: "Se sabe cuánto hay de un cliente sin contar las filas una a una.",
    note: "Sale cuando hay más de seis cosas y son de varios clientes. Solo filtra «Te toca».",
    base: "En las cuatro pruebas hubo que contar las filas del hotel una a una.",
    piece: HOME, go: ["example", "/next/", "Pulsa «Todos los clientes» y elige el hotel."] },
  first: { name: "Lo que no puede esperar, arriba", short: "Lo atrasado y lo urgente van juntos y primero.", where: ["^/next/($|\\?)"],
    gain: "Hoy, lo urgente puede quedar al final, en «Más adelante».",
    aloud: "Con «Lo que no puede esperar, arriba», lo urgente de otro día va antes que lo de hoy.",
    note: "Lo urgente va antes que lo de hoy, aunque sea para otro día.",
    base: "En las pruebas se dudó entre «Con retraso» y «Urgente».",
    piece: HOME, go: ["example", "/next/", "Mira el primer grupo."] },
  said: { name: "Se ve lo que ya ha pasado", short: "En la clínica, quien ha llegado sigue en Inicio: a qué hora, para qué viene y si hay una nota clínica. Al clasificar un mensaje, la confirmación lleva a la ficha. Y la lista de cortes del taller dice que se guarda sola.", where: ["^/next/($|\\?)", "clinic:^/citas/", "workshop:^/m/cortes/"],
    gain: "La veterinaria ve quién ha llegado sin entrar en Citas. «Marcar llegada» es el botón, y «Ha llegado», lo que ya pasó.",
    note: "Quien ha llegado queda aparte, en «Ya registrado», y no cuenta en «Te toca». En esa misma fila lo deshace quien lo marcó.",
    base: "En las pruebas, al marcar la llegada el paciente desaparecía de Inicio, y se buscó cómo guardar la lista de cortes.",
    piece: [12, "Los ejemplos: clínica y taller"], also: HOME, go: ["clinic", "/next/", "Marca una llegada y mira qué queda."], more: ["workshop", "/m/cortes/", "La lista de cortes del taller"] },
  who: { name: "A quién se lo pasas, con su puesto", short: "En una tarea abierta, tocas el nombre de quien la lleva para cambiarlo. OikSys todavía no puede cambiarlo en Plane: en la muestra solo lo parece. Y cada persona sale con su puesto.", where: ["^/next/($|\\?|clientes)"],
    gain: "Se cambia donde se busca, y se sabe quién es quién sin mirarlo en Administración.",
    note: "En una empresa de verdad también falta que cada persona traiga su puesto.",
    base: "En las pruebas pensaron en tocar el nombre para cambiarlo, y hoy es solo texto. Uno dudó entre el nombre y el botón de los tres puntos.",
    piece: [9, "«Más tarde» y los pendientes"], go: ["example", "/next/?abre=tasks:t1", "Se abre una tarea atrasada. Toca el nombre que hay en «Lleva»."] },
  people: { name: "Lo que falta de cada persona, en su fila", short: "Dar un puesto o repetir una invitación sin abrir su ficha. Y buscar por puesto.", where: ["^/equipo/"],
    gain: "El botón dice qué hace, y pregunta antes de hacerlo. Al escribir «Cuentas» sale quien está en Cuentas.",
    lose: "En el iPhone, esas filas son más altas.",
    base: "En la prueba, buscar «Cuentas» respondía «Nadie se llama así», y costó siete toques saber quién era.",
    piece: [3, "Administración y Mi perfil"], go: ["example", "/equipo/", "Pulsa «Dar un puesto». Después busca «Cuentas»."] },
  figures: { name: "Meta y Google, por separado", short: "Cada plataforma con sus cifras y su porcentaje. Y si faltan días, no sale una bajada que quizá no existe.", where: ["example:^/next/resultados/"],
    gain: "Se lee qué va bien en Meta y qué va mal en Google. En la lista de clientes, hoy el hotel solo enseña el porcentaje de Meta, +10,8\u00a0%, sin decir de quién es. Con el cambio sale también el de Google, −72,5\u00a0%. Si de un mes solo han llegado siete días, lo dice, en vez de enseñar una caída del 75\u00a0%.",
    note: "Google y los días que faltan se han puesto para verlo, iguales en el antes y en el después.",
    base: "Es uno de los tres fallos que ya conoces. En la prueba, el titular decía 48 menos y la lista 11 menos, sin explicar la diferencia.",
    piece: [6, "Resultados y Plan"], go: ["example", "/next/resultados/?cliente=" + HOTEL, "Baja hasta «Anuncios». Después sube, cambia el hotel por la panadería y vuelve a mirarlo."] },
  find: { name: "Buscar, antes de escribir", short: "Al abrir el buscador salen lo último que has abierto y lo que puedes crear.",
    gain: "Volver a una tarea, una pieza, un cliente o una persona son dos toques, sin escribir.",
    note: "Recuerda lo que has abierto en esta pestaña. En el iPhone, con algo abierto no hay lupa, como hoy.",
    base: "Hoy el buscador vacío solo dice «Escribe al menos dos letras». Slack y Linear dejan crear desde cualquier pantalla.",
    piece: [2, "El buscador"], go: ["example", "/next/?abre=tasks:t1", "Se abre una tarea. Vuelve a Inicio y pulsa la lupa."] },
  where: { name: "Contar un problema de una aplicación", short: "Al contarlo se puede decir qué aplicación falla. Hoy la lista solo tiene OikSys y Plane.", where: ["^/next/guias/"],
    gain: "El problema llega a la lista de OikSys, y dentro pone de qué aplicación es. Quien no lo sepa lo deja como está.",
    note: "Si escribes el nombre de una aplicación tal cual, con mayúscula, se elige sola. Elige la que nombras, aunque la que falle sea otra. No le llega a quien lleva esa aplicación. Y desde aquí no sale de la muestra.",
    base: "En la prueba se buscó «Anuncios» en esa lista y no estaba.",
    piece: [14, "Contar un problema"], go: ["example", "/next/guias/#crear", "Se abre el formulario. Escribe «Anuncios no carga» y mira qué aplicación queda elegida. Para salir, «Cancelar»."] },

  kept: { name: "Lo que escribes no se pierde", short: "Hoy, si alguien te cambia el menú mientras escribes, la página se carga otra vez y se borra lo escrito. En la nueva se queda.", where: ["^/m/", "^/citas/", "^/equipo/", "^/next/($|\\?|empresa|clientes|estudio|guias)"],
    state: "Ya se está arreglando.",
    note: "El cambio de menú lo hace un botón de la muestra. Lo que pasa después es real.",
    base: "Es otro de los tres fallos. Probado en ocho sitios de las dos versiones: hoy se pierde en tres (invitar a alguien, crear un cliente y contar un problema) y en la nueva en ninguno.",
    piece: HOME, also: [4, "Las herramientas en el mismo marco"], go: ["example", "/next/clientes/", "Abre «Qué cambia» y pulsa «Cambiarme el menú en 15 segundos». Después pulsa «+», escribe un nombre y espera."] },
  turned: { name: "El móvil de lado", short: "Hoy la barra tapa el principio de cada línea en Anuncios, CRM y Tableros. En la nueva no tapa nada.", where: ["^/(anuncios|crm|tableros)/"], only: "phone",
    state: "Se arregla al poner las aplicaciones en el mismo marco.",
    note: "Esas aplicaciones no están instaladas en la muestra: se ve su página de aviso, en el mismo sitio.",
    base: "Es otro de los tres fallos. Medido en tres tamaños de móvil: hoy la barra tapa once partes de Anuncios y once de CRM, y en la nueva ninguna.",
    piece: [4, "Las herramientas en el mismo marco"], go: ["example", "/crm/", "Gira el móvil."] },
};
export default [...ORDER.map((id) => ({ id, ...ALL[id] })), ...FIXES.map((id) => ({ id, fix: true, ...ALL[id] })), ...FAULTS.map((id) => ({ id, fault: true, ...ALL[id] }))];
