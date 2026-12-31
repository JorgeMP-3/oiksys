// The Spanish text of Campañas: what its page shows and what it puts in Inicio and in the page of a client. In the page, a company
// with a word of its own for its clients reads that one (docs/contracts/oiksys-shell-v1.md). What the server says has no such word.
const { clientText = (text) => text, agree = (masculine) => masculine } = globalThis.oiksysWords ?? {};
const refused = clientText("Ya no puedes subir piezas de ese cliente. Lo da quien administra, en Administración.");
const by = (own, name) => (own ? "ti" : name || "otra persona");
const NUMBERS = ["", "una", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez"], first = (name) => name.trim().split(/\s+/)[0];
// Who did something, apart from what they did: the name is seen first. Of whoever is looking, only what they did.
const did = (own, name, mine, theirs) => (own ? [mine, ""] : [name || "Otra persona", " " + theirs]);

export default {
  title: "Campañas", loading: "Cargando las piezas…", retry: "Reintentar", close: "Cerrar", hidden: "Sin nombre",
  groups: { review: "Por aprobar", changes: "Cambios pedidos", approved: "Aprobadas" }, more: "Ver más aprobadas",
  client: clientText("Cliente"), everybody: clientText("Todos los clientes"),
  // Any of them is found by it in the search of the portal.
  kind: "pieza",
  state: { review: "Por aprobar", changes: "Cambios pedidos", approved: "Aprobada" }, version: (n) => `Versión ${n}`,
  // What waits for whoever is looking, over the rest.
  mine: (n) => (n === 1 ? "Te espera una pieza" : `Te esperan ${NUMBERS[n] ?? n} piezas`),
  // When it is needed. `days`: how many are left; `day`, how it is said inside a sentence.
  day: { today: "hoy", tomorrow: "mañana", yesterday: "ayer", other: (day) => `el ${day}` },
  due: (day, late) => (late ? `Era para ${day}` : `Para ${day}`), lead: (name, day, late) => (!day ? name : `${name}, ${late ? "era " : ""}para ${day}`),
  needs: (name, day, late) => `${first(name)} la ${late ? "necesitaba" : "necesita"} ${day}`, asks: (name) => `${first(name)} espera tu visto bueno`,
  done: (day) => `Aprobada ${day}`,
  moment: { today: (time) => `hoy a las ${time}`, yesterday: (time) => `ayer a las ${time}`, day: (day, time) => `el ${day} a las ${time}` },

  // One piece: which one is good, what was said and what can be done.
  good: (n) => `La buena es la versión ${n}`, still: (n, good) => `La versión ${n} está por aprobar. Mientras tanto, la buena es la ${good}`, stillChanges: (n, good) => `La versión ${n} tiene cambios pedidos. La buena sigue siendo la ${good}`,
  // `name`, the one of whoever did it, when the portal says it.
  approvedBy: (own, name, when) => `Aprobada por ${by(own, name)}, ${when}.`,
  // What has happened to it, the last thing first: [who, what].
  did: { sent: (own, name, n) => did(own, name, `Subiste la versión ${n}`, `subió la versión ${n}`), changes: (own, name) => did(own, name, "Pediste un cambio", "pidió un cambio"), approve: (own, name, n) => did(own, name, `Aprobaste la versión ${n}`, `aprobó la versión ${n}`) },
  notMine: "La has subido tú: la aprueba otra persona.", alone: "La has subido tú, y la tiene que aprobar otra persona. Todavía no hay nadie más con ese permiso.", give: "Dar ese permiso en Administración", given: "Lo da quien administra, en Administración.", waits: "Espera a que alguien la apruebe.", original: "Archivo original",
  versions: "Versiones", see: (n) => `Ver la versión ${n}`, seeing: (n, last) => `Estás viendo la versión ${n}. La última es la ${last}.`, noDecision: "Sin decidir: llegó otra versión antes.",
  picture: (name, n) => `${name}, versión ${n}`, pictureLoading: "Cargando la imagen…", pictureFailed: "No se ha podido cargar la imagen. Sin verla no se puede aprobar.", pictureLost: "No se ha podido cargar la imagen.",
  larger: "Ver a tamaño real", newer: (n) => `Ha llegado la versión ${n}. Lo que ves es la anterior.`,
  approve: (n) => `Aprobar la versión ${n}`, changes: "Pedir un cambio", resume: "Seguir con tu cambio", send: (name) => (name ? `Enviar a ${first(name)}` : "Enviar"), leave: "Volver", upload: "Subir una pieza", another: (n) => `Subir la versión ${n}`,
  what: "Qué hay que cambiar", draft: "Lo que escribas se guarda en esta pestaña mientras no lo envíes.", empty: "Escribe qué hay que cambiar.",
  // Withdrawing one that was uploaded by mistake. `n`: how many versions it has.
  withdraw: "Retirar la pieza", take: (name, client) => `¿Retirar «${name}»${client ? `, de ${client}` : ""}?`, taken: (n) => `Deja de verla todo el mundo y ${n === 1 ? "se borra su imagen" : "se borran las imágenes de sus versiones"}. Queda anotado que la has retirado tú.`,
  // Six seconds to take it back, and only then it is sent.
  of: (n, all) => `${n} de ${all}`, before: "La anterior", next: "La siguiente", upNext: "Siguiente", ready: "Listo", enter: "Intro", esc: "Esc",
  onItsWay: "Enviando…", sendingIt: "Enviando tu respuesta…", withdrawing: "Retirando la pieza…", undo: "Deshacer", undone: (name) => `«${name}» te sigue esperando.`, stays: (name) => `«${name}» sigue en Campañas.`, past: { approve: "Aprobada", changes: "Cambio pedido", withdraw: "Retirada" }, approved: (n) => `Aprobada. La buena es la versión ${n}.`, asked: "Cambio pedido. Quien subió esta versión lo ve en su Inicio.",
  // What happened to somebody who pressed when it was no longer the same.
  late: { version: (n) => `No se ha guardado: ha llegado la versión ${n}. Mírala antes de decidir.`, approved: (name) => `${name || "Otra persona"} la ha aprobado antes.`, changes: (name) => `${name || "Otra persona"} ha pedido cambios antes.`, draft: "Lo que habías escrito sigue aquí.",
    withdrawn: "la ha retirado quien la subió. No se ha enviado nada.", unknown: "no ha llegado la respuesta y no se sabe si se ha guardado. Ya no puedes abrir esa pieza.", stays: (name) => `No se ha retirado: ${name || "otra persona"} la ha aprobado antes. Si está mal, sube otra versión.`, more: (n) => `No se ha retirado: ha llegado la versión ${n}.` },
  denied: "Ya no tienes permiso para eso. Lo da quien administra, en Administración.", failed: "No se ha podido guardar. Prueba otra vez.", unsure: "No ha llegado la respuesta y no se sabe si se ha guardado. Reintenta: no se hace dos veces.",
  unread: "No se han podido leer las piezas.", old: "No se ha podido poner al día lo que ves. Puede haber cambiado algo.", nameless: clientText("No se han podido leer los nombres de los clientes."), unreadOne: "No se ha podido leer esta pieza.", unknown: clientText("Esa pieza no está, o es de un cliente que no ves."),

  // Uploading: the first version of a piece, or another one.
  form: {
    first: "Subir una pieza", next: (n, name) => `Versión ${n} de «${name}»`, image: "Imagen", pick: "Elegir imagen", change: "Cambiar la imagen", drop: "o arrástrala aquí", reading: "Preparando la imagen…", chosen: "Así se verá",
    name: "Nombre de la pieza", example: "Cartel de Reyes", who: clientText("Cliente"), choose: clientText("Elige un cliente"), due: "Para cuándo", day: "Elige el día",
    file: "Nombre del archivo original", about: "El que hay que abrir para imprimirla o cambiarla, como cartel-reyes-v1.psd. Aquí solo se guarda su nombre.",
    save: "Subir", sending: "Subiendo la imagen…", saving: "Guardando…", leave: "Cancelar",
    // What is missing, each beside its field and all at once.
    missing: { image: "Elige una imagen.", name: "Escribe el nombre de la pieza.", client: clientText("Elige un cliente."), due: "Elige el día.", past: "Ese día ya ha pasado.", file: "Escribe el nombre del archivo original." },
    unreadable: (name) => `Aquí no se puede abrir «${name}». Guárdala como JPG o PNG y elígela otra vez.`, heavy: "Esa imagen pesa demasiado. Guárdala más pequeña y elígela otra vez.",
    cut: "La imagen no ha llegado entera. No se ha guardado nada: prueba otra vez.", slow: "La imagen no ha llegado a tiempo. No se ha guardado nada: prueba otra vez, si puedes con mejor conexión.",
    noRoom: "No se ha guardado: queda poco sitio en el servidor. Díselo a quien administra.", wrong: "No se ha guardado. Revisa el nombre, el día y el archivo original.", invalid: "El servidor no ha aceptado esa imagen. Guárdala como JPG y elígela otra vez.",
    refused, ahead: (n) => `No se ha guardado: otra persona ha subido antes la versión ${n}.`, kept: (n, alone) => `Versión ${n} subida.${alone ? "" : " Quien la aprueba la ve en su Inicio."}`,
  },
  none: { title: "Aún no hay piezas", upload: "Sube la primera. Quien la aprueba la verá en su Inicio.", alone: "Sube la primera. La tiene que aprobar otra persona, y todavía no hay nadie más con ese permiso.", look: "Cuando alguien suba una, saldrá aquí.", filtered: clientText("No hay piezas de ese cliente") },

  // Inicio and the page of a client.
  home: { review: (n) => `Por aprobar, versión ${n}`, look: "Ábrela para ver la imagen y aprobarla, o para pedir un cambio.", changes: (n) => `Cambios pedidos en la versión ${n}`,
    // What is asked of whoever looks. The portal writes before it the name of who asks: «Nora espera tu visto bueno».
    asks: "espera tu visto bueno", asksChange: "pide cambios",
    // What can be answered without leaving Inicio. `id`, the decision; `about`, what it does and for whom, that has room for 160.
    answers: (n, file) => [{ id: "approve", label: "Aprobar", past: "Aprobada", about: `La versión ${n} queda como la buena${file.length > 110 ? "" : `: ${file}`}.` },
      { id: "changes", label: "Pedir un cambio", past: "Cambio pedido", about: "Quien subió esta versión lo ve en su Inicio.", words: { label: "Qué hay que cambiar", most: 2000 } }] },
  several: (names) => (names.length > 3 ? `${names.slice(0, 2).join(", ")} y ${names.length - 2} más` : names.join(", ")), lastGood: "Última aprobada", goodOf: (name, file) => `${name}: ${file}`,

  // Who may see pieces and has no client yet: the company has none, or none of this person's is active.
  anyone: "quien administra", another_: "otra persona que administra",
  waiting: {
    company: { title: clientText("Primero hace falta un cliente"), own: clientText(agree("Cada pieza es de un cliente de la empresa, y no hay ninguno en activo. Créalo en Clientes y vuelve a Campañas.", "Cada pieza es de un cliente de la empresa, y no hay ninguna en activo. Créala en Clientes y vuelve a Campañas.")),
      others: (who) => `${clientText("Cada pieza es de un cliente de la empresa")}, y no hay ${agree("ninguno", "ninguna")} en activo. Pide a ${who} que ${agree("lo cree", "la cree")}: después, las piezas salen aquí.`, go: clientText("Ir a Clientes"), href: "/next/clientes/" },
    person: { title: clientText("No tienes ningún cliente en activo"), own: clientText(agree("Los clientes que tienes en Campañas ya no están en activo. Puedes darte otros en Administración.", "Los clientes que tienes en Campañas ya no están en activo. Puedes darte otras en Administración.")),
      others: (who) => `${clientText("Los clientes que tienes en Campañas ya no están en activo")}. Si necesitas ${agree("otros, pídeselos", "otras, pídeselas")} a ${who}.`, go: "Ir a Administración", href: "/equipo/" },
  },
};
