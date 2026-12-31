// The Spanish text of the invented Microsoft (invented-microsoft.mjs): its page and the letters of its mailboxes. Everybody in them is invented.
import google from "./invented-google.es.mjs";

export default {
  title: "Microsoft inventado", wrong: "No se puede entrar", account: "Cuenta", signs: "Entras como:", wants: "OikSys quiere:", yes: "Aceptar", no: "Cancelar", enter: "Entrar",
  unassigned: "Tu administrador no te ha dado acceso a esta aplicación.", unapproved: "Se necesita la aprobación del administrador.",
  scopes: { "mail.read": "Leer tu correo", "mail.send": "Enviar correo en tu nombre" },
  letters: { ...google.letters, photosPage: google.letters.photosPage.replace("<script>alert(1)</script>", ""), quoted: "El viernes lo tienes.", inside: "Las vacaciones de agosto", insideText: "Marta, dime qué semanas quieres." },
};
