// What was last said with a client, from this person's own accounts.
export default {
  title: "Tus últimos mensajes con ellos",
  source: "De tu correo",
  more: "Los cinco últimos",
  waiting: "Mirando en tu correo…",
  empty: names => `No tienes mensajes con ${names} en las últimas cuatro semanas.`,
  failed: "No se ha podido leer tu correo.",
  again: "Probar otra vez",
  sent: names => `Escribiste a ${names}`,
  received: names => `${names} te escribió`,
  open: "Abrir este correo",
  mailbox: "Abrir tu correo",
  where: "Correo",
  date: (day, time) => `${day}, ${time}`,
  list: names => new Intl.ListFormat("es").format(names),
  none: names => names.length > 3 ? "sus contactos" : names.join(" ni con "),
};
