// Invented staff, families and work. A day offset is evaluated in Madrid on every read.
export const staff = {
  ines: { name: "Inés Avellano", role: "admin" },
  lara: { name: "Lara Fresno", role: "vet" },
  hugo: { name: "Hugo Brezo", role: "vet" },
  alba: { name: "Alba Naranjo", role: "assistant" },
  elia: { name: "Elia Romero", role: "reception" },
};
export const patients = [
  ["Luna", "Prado", "Gata", "4 años"],
  ["Tobi", "Risco", "Perro", "7 años"],
  ["Nube", "Junco", "Coneja", "2 años"],
  ["Kira", "Tejo", "Perra", "2 meses"],
  ["Pipo", "Senda", "Gato", "11 años"],
  ["Miel", "Otero", "Perra", "5 años"],
  ["Ciro", "Soto", "Cobaya", "1 año"],
  ["Lola", "Aliso", "Gata", "3 años"],
].map(([name, family, species, age]) => ({ name, family, species, age }));

export const fixtures = {
  saturdays: true,
  people: Object.entries(staff).map(([key, person]) => [key, person.name, { admin: "Dirección", vet: "Veterinaria", assistant: "Auxiliar", reception: "Recepción" }[person.role]]),
  sources: ["todos", "reception"],
  start: client => ({
    todos: [
      { id: "call", who: "ines", client: client(0), due: -1, title: "Llamar a la familia de Luna tras el alta", text: "Quedamos en llamar por la tarde para saber cómo pasó la noche." },
      { id: "lab", who: "ines", client: client(1), due: 0, title: "Confirmar la recogida de muestras con el laboratorio", text: "El mensajero pasa por recepción a las 12:15." },
      { id: "stock", who: "ines", client: null, due: 1, title: "Revisar el pedido de vacunas y microchips", text: "Alba tiene el recuento de las dos consultas." },
      { id: "follow", who: "lara", client: client(0), due: -1, title: "Firmar el informe de alta de Luna" },
      { id: "weigh", who: "lara", client: client(2), due: 0, title: "Anotar el peso de Nube en su ficha" },
      { id: "visit", who: "lara", client: client(3), due: 1, title: "Preparar la cartilla de vacunación de Kira" },
      { id: "pick", who: "hugo", client: client(4), due: -1, title: "Enviar el informe de Pipo a su familia" },
      { id: "check", who: "hugo", client: client(5), due: 0, title: "Revisar las fotos que ha enviado la familia de Miel" },
      { id: "kit", who: "hugo", client: client(6), due: 1, title: "Reservar la sala de exóticos para Ciro" },
      { id: "carriers", who: "alba", client: client(0), due: -1, title: "Devolver el transportín de Luna" },
      { id: "tubes", who: "alba", client: client(1), due: 0, title: "Preparar los tubos para la analítica de Tobi" },
      { id: "scales", who: "alba", client: null, due: 1, title: "Comprobar la báscula de pequeños mamíferos" },
      { id: "receipt", who: "elia", client: client(4), due: -1, title: "Enviar la factura de Pipo a la familia Senda" },
      { id: "arrival", who: "elia", client: client(2), due: 0, title: "Reservar la sala tranquila para Nube" },
      { id: "reminder", who: "elia", client: client(3), due: 1, title: "Confirmar la primera vacuna de Kira" },
    ],
    conversations: [
      { id: "change", channel: "whatsapp", title: "«¿Podemos cambiar la hora de la vacuna?»", from: "Número sin guardar", client: null, ago: 1,
        text: "Hola, a las 9:30 no llegamos. ¿Nos podéis dar un hueco más tarde, el mismo día? Llevaré la cartilla." },
      { id: "carrier", channel: "email", title: "«Ya hemos encontrado el transportín»", from: "Familia Junco", client: client(2), ago: 0.5,
        text: "Nube viajará en su transportín de siempre. Gracias por reservarnos uno." },
    ],
  }),
};
