// The Spanish text that goes with a letter to the agent of a person (oiksys.mail.v1, section 4), and what Inicio says to whoever administers.

export default {
  // A registration of the company in a provider that signs in with its page. It is of everybody: `what`, whether they read or send with it.
  registration: {
    // Inicio adds the day by itself: «…, para el 20 de enero».
    ends: { read: (name) => `Cambiar el secreto con el que se lee el correo de ${name}`, send: (name) => `Cambiar el secreto con el que se envía desde ${name}` },
    about: (name) => `Crea uno nuevo en ${name} y pégalo en Buzón, o ese día dejará de funcionar para todos. Nadie tendrá que volver a entrar.`,
    stopped: { read: (name) => `El correo de ${name} está parado para todos`, send: (name) => `Los envíos de ${name} están parados para todos` },
    again: (name) => `${name} no acepta el registro de tu empresa. Crea un secreto nuevo y pégalo en Buzón.`,
  },
  passed: (by) => `firma válida de ${by}`, unknown: "sin comprobar", failed: "la firma no es válida",
  truncated: "Solo el principio. El resto está en el correo.",
  answered: { sent: ({ date, time }) => `Ya se respondió desde OikSys el ${date} a las ${time}.`, maybe: ({ date, time }) => `Puede que ya se respondiera desde OikSys el ${date} a las ${time}. No se sabe si salió.`, outside: () => "Ya se respondió desde el correo.", unknown: () => "No se ha podido ver si se respondió." },
  secret: "No se enseña: dentro está la clave de este buzón.",
};
