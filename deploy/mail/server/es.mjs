// The Spanish text that goes with a letter to the agent of a person (oiksys.mail.v1, section 4).
export default {
  passed: (by) => `firma válida de ${by}`, unknown: "sin comprobar", failed: "la firma no es válida",
  truncated: "Solo el principio. El resto está en el correo.",
  answered: { sent: ({ date, time }) => `Ya se respondió desde OikSys el ${date} a las ${time}.`, maybe: ({ date, time }) => `Puede que ya se respondiera desde OikSys el ${date} a las ${time}. No se sabe si salió.`, outside: () => "Ya se respondió desde el correo." },
  secret: "No se enseña: dentro está la clave de este buzón.",
};
