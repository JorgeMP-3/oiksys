// Invented staff, families and work.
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

// What each one has to do on the day it is opened: patients by their place in the list above, and days from today.
export const chores = [
  { by: "ines", patient: 0, due: -1, title: "Llamar a la familia de Luna tras el alta", note: "Quedamos en llamar por la tarde para saber cómo pasó la noche." },
  { by: "ines", patient: 1, due: 0, title: "Confirmar la recogida de muestras con el laboratorio", note: "El mensajero pasa por recepción a las 12:15." },
  { by: "ines", due: 1, title: "Revisar el pedido de vacunas y microchips", note: "Alba tiene el recuento de las dos consultas." },
  { by: "lara", patient: 0, due: -1, title: "Firmar el informe de alta de Luna" },
  { by: "lara", patient: 2, due: 0, title: "Anotar el peso de Nube en su ficha" },
  { by: "lara", patient: 3, due: 1, title: "Preparar la cartilla de vacunación de Kira" },
  { by: "hugo", patient: 4, due: -1, title: "Enviar el informe de Pipo a su familia" },
  { by: "hugo", patient: 5, due: 0, title: "Revisar las fotos que ha enviado la familia de Miel" },
  { by: "hugo", patient: 6, due: 1, title: "Reservar la sala de exóticos para Ciro" },
  { by: "alba", patient: 0, due: -1, title: "Devolver el transportín de Luna" },
  { by: "alba", patient: 1, due: 0, title: "Preparar los tubos para la analítica de Tobi" },
  { by: "alba", due: 1, title: "Comprobar la báscula de pequeños mamíferos" },
  { by: "elia", patient: 4, due: -1, title: "Enviar la factura de Pipo a la familia Senda" },
  { by: "elia", patient: 2, due: 0, title: "Reservar la sala tranquila para Nube" },
  { by: "elia", patient: 3, due: 1, title: "Confirmar la primera vacuna de Kira" },
];
