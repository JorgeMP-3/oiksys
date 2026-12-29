// An invented agency with three invented clients and all their adverts. Nothing here is of anybody.
// The first client is the one of figures.mjs, as it was. `target`: cents that one contact may cost, for each client.
import { CAMPAIGNS, campaigns, DAYS, TARGET } from "./figures.mjs";

export const AGENCY = "Agencia Tejado";

// What is read in the adverts of the first client, by the identifier of each one.
const KITCHENS = {
  isla: ["Diseñamos tu cocina alrededor de una isla. Ven a verla montada.", "Pedir cita"],
  marmol: ["Piedra natural, cortada a la medida de tu cocina.", "Más información", "carousel"],
  barata: ["Compara precios y elige la tuya. Más de cien modelos en exposición."],
  medida: ["Medimos, diseñamos y montamos. El precio que firmas es el que pagas."],
  cambio: ["Lunes por la mañana, la de siempre. Sábado por la tarde, esta.", "Ver el cambio", "video"],
  familia: ["Una mesa donde caben los deberes, el café y los domingos.", "Más información"],
  cuotas: ["Doce cuotas iguales. Sin entrada.", "Calcular mi cuota"],
  sin: ["Te decimos lo que pagas cada mes antes de empezar.", "Calcular mi cuota"],
  seis: ["Cajones hasta el techo y una mesa que se esconde.", "Ver ideas", "carousel"],
  zona: ["Reformas completas en menos de tres semanas. Pide tu presupuesto."],
  visita: ["Vamos a tu casa, medimos y te damos un precio. Sin compromiso."],
  sigue: ["Guardamos tu diseño. Ábrelo donde lo dejaste.", "Seguir"],
  nombre: ["Horario, dirección y cita previa en nuestra página."],
  pagina: ["Cuarenta cocinas de verdad, con sus medidas y su precio.", "Ver el catálogo", "carousel"],
  color: ["Verde salvia, verde bosque y verde oliva. Muestras gratis.", "Pedir muestras"],
};

const BAKERY = [
  { id: "roscon", name: "Roscón de Reyes", where: "Meta", starts: 14, adverts: [
    { id: "ultimo", kind: "ring", text: "El roscón que se acaba el día 5", body: "Hacemos los que caben en el horno. Encarga el tuyo antes del día 3.", button: "Encargar", perDay: 1400, costs: 260 },
    { id: "nata", kind: "cake", text: "Con nata, con trufa o como toda la vida", body: "Tres tamaños y cuatro rellenos.", button: "Ver los tamaños", format: "carousel", perDay: 900, costs: 310 },
    { id: "masa", kind: "bread", text: "Dieciocho horas de masa en un minuto", body: "Así se hace, desde la víspera.", button: "Encargar", format: "video", perDay: 1100, costs: 340 },
    { id: "recoge", kind: "basket", text: "Encárgalo hoy y recógelo el día 5", body: "Sin colas: te decimos la hora.", button: "Elegir hora", perDay: 500, costs: 420 }] },
  { id: "desayunos", name: "Desayunos a domicilio", where: "Meta", adverts: [
    { id: "puerta", kind: "croissant", text: "Cruasanes en tu puerta antes de las nueve", body: "De martes a domingo, recién hechos.", button: "Pedir", perDay: 800, costs: 980 },
    { id: "huele", kind: "coffee", text: "Despierta con olor a pan", body: "Pan, café y algo dulce para dos.", button: "Pedir", perDay: 600, costs: 1100 }] },
  { id: "madre", name: "Pan de masa madre", where: "Google", adverts: [
    { id: "barrio", kind: "search", text: "Pan de masa madre · Horno propio", body: "Seis panes cada día, de trigo, centeno y espelta. Abierto desde las siete.", perDay: 450, costs: 290 },
    { id: "abierto", kind: "search", text: "Panadería abierta ahora", body: "También los domingos. Mira el horario y cómo llegar.", perDay: 600, costs: 240 },
    { id: "gluten", kind: "search", text: "Pan sin gluten por encargo", body: "Horno aparte, los miércoles y los sábados.", perDay: 250, costs: 700 }] },
  { id: "tartas", name: "Tartas por encargo", where: "Google", adverts: [
    { id: "grupo", kind: "cake", kinds: ["cake", "ring", "coffee", "croissant"], text: "Tartas por encargo", body: "Google combina 9 imágenes y 12 textos, y no da las cifras de cada combinación.", format: "group", perDay: 1300, costs: 370 }] },
  { id: "cestas", name: "Cestas de Navidad", where: "Meta", ends: 29, adverts: [
    { id: "entera", kind: "basket", text: "La cesta que se come entera", body: "Turrón, panettone y un vino de aquí.", button: "Ver las cestas", perDay: 1200, costs: 390 },
    { id: "equipo", kind: "basket", text: "Para tu equipo, desde diez cestas", body: "Con la tarjeta escrita a mano.", button: "Pedir precio", format: "carousel", perDay: 700, costs: 520 }] },
  { id: "otono", name: "Panellets y castañas", where: "Meta", ends: 9, adverts: [
    { id: "castanas", kind: "bread", text: "Vuelve el pan de castaña", body: "Solo en noviembre.", button: "Encargar", perDay: 500, costs: 350 }] },
];

const DRIVING = [
  { id: "navidad", name: "Carné en vacaciones", where: "Meta", starts: 10, adverts: [
    { id: "teorico", kind: "road", text: "Saca el teórico en estas vacaciones", body: "Dos semanas de clase y el examen en enero.", button: "Apuntarme", perDay: 1500, costs: 1300 },
    { id: "doce", kind: "plate", text: "Doce clases y al examen", body: "Precio cerrado, también si repites.", button: "Ver precios", format: "carousel", perDay: 1200, costs: 1500 },
    { id: "primer", kind: "wheel", text: "El primer día al volante", body: "Lucía condujo hoy por primera vez. Míralo.", button: "Apuntarme", format: "video", perDay: 1600, costs: 1150 },
    { id: "regala", kind: "plate", text: "Regala el carné", body: "Un bono con su nombre, para poner bajo el árbol.", button: "Comprar", perDay: 700, costs: 2100 }] },
  { id: "cerca", name: "Autoescuela cerca de ti", where: "Google", adverts: [
    { id: "centro", kind: "search", text: "Autoescuela en el centro · Primera clase gratis", body: "Coches nuevos y profesores con paciencia. Elige tu horario.", perDay: 1400, costs: 1250 },
    { id: "precio", kind: "search", text: "Carné de coche · Precio cerrado", body: "Matrícula, clases y tasas, en un solo precio.", perDay: 1100, costs: 1450 },
    { id: "enlinea", kind: "search", text: "Prepara el teórico desde casa", body: "Los mismos test que en el examen. Un mes gratis.", perDay: 500, costs: 1900 }] },
  { id: "moto", name: "Carné de moto", where: "Meta", adverts: [
    { id: "primavera", kind: "moto", text: "La moto te espera en primavera", body: "Empieza ahora y estrena el buen tiempo.", button: "Apuntarme", perDay: 1900, costs: 4600 },
    { id: "a2", kind: "moto", text: "El A2, en tres semanas", body: "Circuito propio y moto incluida.", button: "Ver fechas", format: "video", perDay: 900, costs: 3900 }] },
  { id: "alumnos", name: "Más alumnos", where: "Google", adverts: [
    { id: "grupo", kind: "road", kinds: ["road", "wheel", "plate", "moto"], text: "Más alumnos", body: "Google combina 14 imágenes y 10 textos, y no da las cifras de cada combinación.", format: "group", perDay: 1700, costs: 1600 }] },
  { id: "camion", name: "Camión y autobús", where: "Google", starts: 30, adverts: [
    { id: "trabaja", kind: "truck", text: "Trabaja conduciendo", body: "Carné de camión con prácticas en empresa.", button: "Más información", format: "video", perDay: 1000, costs: 2400 },
    { id: "bus", kind: "search", text: "Carné de autobús · Plazas en enero", body: "Grupos de seis personas. Pregunta por la beca.", perDay: 600, costs: 2000 }] },
  { id: "puntos", name: "Recuperar puntos", where: "Google", ends: 20, adverts: [
    { id: "curso", kind: "search", text: "Curso para recuperar puntos", body: "Un fin de semana. Certificado el mismo domingo.", perDay: 400, costs: 1100 }] },
];

const kitchens = CAMPAIGNS.map(one => ({ ...one, adverts: one.adverts.map(advert => {
  const [body, button = null, format = "image"] = KITCHENS[advert.id];
  return { ...advert, body, button, format };
}) }));

const CLIENTS = [
  { id: "brizal", name: "Cocinas Brizal", site: "cocinasbrizal.example", target: TARGET, seed: "brizal-4", list: kitchens },
  { id: "lumbre", name: "Obrador Lumbre", site: "obradorlumbre.example", target: 450, seed: "lumbre-1", list: BAKERY },
  { id: "timon", name: "Autoescuela Timón", site: "autoescuelatimon.example", target: 1800, seed: "timon-1", list: DRIVING },
];

/** Every client with its campaigns, and each of these with its adverts, day by day. The identifiers are of the whole agency. */
export function agency() {
  return CLIENTS.map(({ list, seed, ...client }) => ({ ...client, campaigns: campaigns(seed, list).map((one, at) => ({
    ...one, id: `${client.id}-${one.id}`, stopped: (list[at].ends ?? DAYS) < DAYS,
    adverts: one.adverts.map((advert, n) => {
      const { perDay, costs, later, ...said } = list[at].adverts[n];
      return { format: "image", button: null, kinds: null, ...said, days: advert.days, id: `${client.id}-${one.id}-${advert.id}` };
    }),
  })) }));
}
