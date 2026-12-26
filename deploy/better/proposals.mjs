// What the sample proposes, in the order it is read. Moving a line changes the order everywhere. The words are for the
// owner, who reads them on a phone. `id` is the name better.js asks for; `where`, the addresses it changes, with the
// company before when it is only of one; `piece`, the one of docs/interface-plan.md it would go in.
const list = [
  { id: "rows", name: "Inicio de un vistazo", short: "Casi el doble de tareas en cada pantalla, con la imagen de cada pieza y una casilla para acabar.", where: ["^/next/($|\\?)"] },
  { id: "client", name: "La ficha del cliente empieza por lo pendiente", short: "Lo tuyo y lo del equipo, lo primero. Y un índice para ir a cada parte.", where: ["^/next/clientes/"] },
  { id: "kept", name: "Lo que escribes no se pierde", short: "Si te cambian el menú mientras escribes, cambia el menú y no la página.", where: ["^/m/", "^/citas/", "^/next/(empresa|clientes|webs|guias)/"] },
  { id: "figures", name: "Cifras que no engañan", short: "Cada plataforma por separado, y sin comparar días que faltan.", where: ["example:^/next/resultados/"] },
  { id: "write", name: "Pedir cambios sin dudar qué se envía", short: "Mientras escribes solo está el botón que lo envía, y «Aprobar» no está debajo.", where: ["^/next/($|\\?)", "example:^/next/estudio/"] },
  { id: "pieces", name: "Las piezas, en imágenes", short: "Se reconocen sin abrirlas. Se puede volver a la lista.", where: ["example:^/next/estudio/"] },
  { id: "people", name: "Lo que falta de cada persona, en su fila", short: "Dar un puesto o repetir una invitación sin abrir su ficha.", where: ["^/equipo/"] },
  { id: "find", name: "Buscar, antes de escribir", short: "Lo último que has abierto y lo que puedes crear." },
  { id: "beside", name: "En el ordenador, siempre una abierta", short: "La lista a un lado y lo abierto al otro, y las flechas pasan a la siguiente.", where: ["^/next/($|\\?)"] },
  { id: "turned", name: "El móvil de lado", short: "La barra ya no tapa las aplicaciones.", where: ["^/citas/", "^/(anuncios|crm)/"] },
  { id: "plan", name: "Plan, con marcas", short: "Lo hecho es una marca, y solo se dice lo que falta.", where: ["example:^/next/planificador/"] },
  { id: "menu", name: "Todo el menú en una pantalla", short: "Los iconos en cuadrícula, sin bajar.", where: ["^/next/todo/"] },
  { id: "who", name: "A quién se lo pasas, con su puesto", short: "Al asignar se lee «Bea · Cuentas», y no solo el nombre.", where: ["^/next/($|\\?)"] },
  { id: "said", name: "Lo que se pulsa y lo que ha pasado", short: "En Citas, «Marcar llegada» es el botón y «Ha llegado» lo que ya ha ocurrido. La lista de cortes dice que se guarda sola.", where: ["clinic:^/citas/", "clinic:^/next/($|\\?)", "workshop:^/m/cortes/"] },
  { id: "where", name: "Contar un problema de una aplicación", short: "En «Qué falla» salen tus aplicaciones, y no solo OikSys.", where: ["^/next/guias/"] },
];
export default list.map((one, i) => ({ n: i + 1, ...one }));
