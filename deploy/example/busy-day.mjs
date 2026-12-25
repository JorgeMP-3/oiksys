// Optional clients and work for ?datos=muchos. Each brief has a deliverable and sometimes a second one.
// The person preparing it and the person responsible for its review have separate tasks.
import { newClientId } from "../../src/clientes.mjs";

const briefs = [
  ["Líneo", "el menú", "la lista de alérgenos del menú de invierno para los dos comedores escolares"],
  ["Escuela de danza contemporánea Salto de Hilo", "el cartel para las pruebas de acceso al grupo de adultos", "el horario de ensayos"],
  ["Nube de Avena", "las fotos del obrador", "la etiqueta de las galletas de canela"],
  ["Clínica veterinaria Cuatro Bigotes de Mimbre", "la guía de acogida para familias que adoptan por primera vez", "el anuncio de las urgencias nocturnas"],
  ["Brován", "el mapa de senderos", "el folleto de visitas al hayedo en otoño"],
  ["Estudio de encuadernación Doble Pliego", "las cubiertas de muestra", "el presupuesto para restaurar las actas de la asociación"],
  ["Sastrería Nudo Cobre", "la ficha de medidas", "el catálogo de tejidos de verano"],
  ["Fábrica de conservas del Puerto de Sirga", "la tabla de formatos para hostelería", "la caja de seis tarros"],
  ["Papelería Mirla y Renglón", "la portada de la agenda", "los colores de los cuadernos de viaje"],
  ["La Butaca de Olmo", "las invitaciones del estreno", "el programa de mano de las tres funciones con intérprete de lengua de signos"],
  ["Quesos Prado Hondo de Tilia", "la carta de catas", "los precios de los lotes para regalo"],
  ["Estudio de arquitectura Tajo de Luz", "los planos de la biblioteca", "las fotos de la reforma de la sala infantil y del patio cubierto"],
  ["Viveros Pétalo de Cera", "los cuidados del bonsái", "la oferta de rosales"],
  ["Sietelanas", "el muestrario de punto", "las instrucciones para lavar las mantas"],
  ["Centro de escalada Canto de Sal", "el calendario de iniciación", "las tarifas de los grupos de fin de semana"],
  ["Pastas Hilorana", "el envase de los raviolis", "la receta de la semana"],
  ["Foco y Peonía", "la selección de retratos para la exposición de primavera"],
  ["Tés Valle de Aruma", "la carta de tés"],
  ["Escuela de música Clave Menuda", "el vídeo del coro"],
  ["Ópalo y Trama", "las fotos de los pendientes de cerámica"],
  ["Mobiliario Losa Clara", "el catálogo de bancos a medida para patios, jardines y espacios de uso compartido"],
  ["Granja La Noria de Añil", "la lista de productos de la cesta"],
  ["Encuentros de teatro de títeres Hilo de Boj", "la hoja de inscripción de las compañías"],
  ["Veredalba", "la ruta del domingo"],
  ["Floristería Hoja de Nácar", "el ramo del mes"],
  ["Oficio del Barro Verde", "la tarjeta de cuidados de la vajilla"],
  ["Librería El Margen de Azafrán", "la circular del club de lectura juvenil"],
  ["Observatorio Pico de Sirna", "el parte de actividades para las noches de observación de estrellas en familia"],
  ["Bordados Dedal de Bruma", "la prueba de color"],
  ["Estudio de sonido Cinta de Lino", "la muestra de voz"],
  ["Colmenas Doravía", "las etiquetas de la miel de brezo"],
  ["Cooperativa de huertas El Surco de Menta", "la relación de puntos de recogida de verdura en los barrios del centro"],
  ["Café Tueste de Luna", "el anuncio de la cata a ciegas"],
  ["Velas de Lúneda", "la guía de aromas"],
  ["Laboratorio de fotografía Luz de Espelta", "la tarifa de ampliaciones"],
];

export const busyClients = briefs.map(([name], i) => ({ name, id: newClientId(Buffer.alloc(16, 100 + i)) }));

export function busyTasks() {
  const deadlines = [0, -1, 1, 0, 3, 5, -2, 12, null];
  const steps = [
    ["Preparar", "Revisar", "Deja una copia en la carpeta del cliente para que Luis pueda revisarla."],
    ["Actualizar", "Comprobar", "Incorpora las correcciones que nos mandaron por correo y marca la fecha de la nueva versión."],
    ["Seleccionar con el equipo", "Confirmar", "Lleva las opciones a la reunión de la mañana y pasa a Luis la que elijamos."],
    ["Terminar", "Validar", "Repasa la ortografía y exporta la versión para el cliente junto al original."],
  ];
  return briefs.flatMap(([, ...jobs], i) => jobs.flatMap((job, j) => {
    const client = busyClients[i].id, id = `extra-${i + 1}-${j + 1}`, due = deadlines[(i + 2 * j) % deadlines.length];
    const [prepare, review, text] = steps[(i + j) % steps.length];
    return [
      { id, client, due, who: "olga", title: `${prepare} ${job}`, text },
      { id: id + "-review", client, due: due === null ? null : due + 1, who: "luis", title: `${review} ${job}`, text: `Confirma con Olga si la entrega para ${busyClients[i].name} está lista o si hay que retocar algo.` },
    ];
  }));
}
