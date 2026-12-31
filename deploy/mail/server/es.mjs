// The Spanish text that goes with a letter to the agent of a person (oiksys.mail.v1, section 4), and what Inicio says to whoever administers.
const day = (at) => new Date(at + "T12:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });

export default {
  // A registration of the company in a provider that signs in with its page. It is of everybody: `what`, whether they read or send with it.
  registration: {
    stopped: { read: (name) => `${name} no acepta el registro de tu empresa, y nadie puede leer su correo`, send: (name) => `${name} no acepta el registro para enviar, y nadie puede enviar` },
    over: { read: (name) => `Ha acabado el secreto con el que se lee el correo de ${name}`, send: (name) => `Ha acabado el secreto con el que se envía desde ${name}` },
    ends: { read: (name, at) => `El correo de ${name} se para el ${day(at)}`, send: (name, at) => `Los envíos de ${name} se paran el ${day(at)}` },
    about: (name) => `Crea un secreto nuevo en ${name} y pégalo en Buzón. Nadie tendrá que volver a entrar.`,
  },
  passed: (by) => `firma válida de ${by}`, unknown: "sin comprobar", failed: "la firma no es válida",
  truncated: "Solo el principio. El resto está en el correo.",
  answered: { sent: ({ date, time }) => `Ya se respondió desde OikSys el ${date} a las ${time}.`, maybe: ({ date, time }) => `Puede que ya se respondiera desde OikSys el ${date} a las ${time}. No se sabe si salió.`, outside: () => "Ya se respondió desde el correo." },
  secret: "No se enseña: dentro está la clave de este buzón.",
};
