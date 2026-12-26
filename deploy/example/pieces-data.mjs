// The rest of the pieces of the invented agency, which Piezas needs to look like a working day: with the ones of
// ../work-demo.mjs, which answers them, there are some in every step, one that nobody has and one without a day.
// `due` is counted in days from today and `ago` in hours before now.
export const morePieces = (client) => [
  { n: 7, name: "Carrusel Dunas con desayuno", format: "1080 × 1350", client: client(0), author: "marta", ago: 7, note: "Cambia el precio de la tarjeta 3, como pedisteis.", state: "review" },
  { n: 8, name: "Vídeo de gafas de sol Cendal", format: "1080 × 1920", client: client(1), author: "luis", ago: 52, note: "Dura 12 segundos. La locución es la definitiva.", state: "review" },
  // A proposal is not decided here: it opens in Plane.
  { n: 10, name: "Propuesta de campaña de primavera", client: client(2), author: "marta", ago: 75, what: "proposal", state: "review" },
  { n: 11, name: "Banner de la revisión visual gratuita", client: client(1), author: "marta", due: 1, state: "doing" },
  { n: 12, name: "Carrusel de la suite Mirador", format: "1080 × 1350", client: client(0), author: "marta", due: 0, phase: "needs_attention", state: "doing" },
  { n: 13, name: "Historia de puertas abiertas", client: client(2), author: "luis", due: 3, state: "doing" },
  { n: 14, name: "Carrusel de cuidado de las lentillas", client: client(1), author: null, due: 14, phase: "needs_information", state: "todo" },
  { n: 15, name: "Vídeo de presentación de la suite Mirador", client: client(0), author: "marta", due: 6, phase: "ready_for_design", state: "todo" },
  { n: 16, name: "Banner del curso de masa madre", client: client(2), author: "ana", state: "todo" },
];
