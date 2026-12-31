// The Spanish text of the invented Google (invented-google.mjs): its page, its questions and the letters of its mailboxes. Everybody in them is invented.
const choices = { ALLOW_ONCE: "Permitir una vez", ALLOW_TOOL_ALWAYS: "Permitir siempre esta herramienta", DENY_ONCE: "No permitir" };

export default {
  title: "Google inventado", wrong: "No se puede entrar", account: "Cuenta", wants: "OikSys quiere:", yes: "Permitir", no: "Cancelar",
  scopes: { "gmail.readonly": "Ver tus mensajes y tu configuración de correo", "gmail.send": "Enviar correo en tu nombre" },
  question: { reads: "Correos de personas de fuera de tu organización", title: (name) => `¿Permitir que OikSys use ${name}?`, choices },
  questionInEnglish: { reads: "Emails from people outside your organization", title: (name) => `Allow OikSys to use ${name}?`, choices: { ALLOW_ONCE: "Allow once", ALLOW_TOOL_ALWAYS: "Always allow this tool", DENY_ONCE: "Don't allow" } },
  letters: {
    poster: "El cartel de Reyes", posterText: "Hola, Marta:\n\nEl cartel de Reyes nos gusta. Solo cambiaría la hora: abrimos a las 8, no a las 9.\n¿Puede estar el viernes?\n\nUn saludo,\nLuis",
    meeting: "Reunión del martes", meetingText: "¿Os va bien el martes a las 10 en vuestra oficina? Un saludo, Luis.",
    photos: "Fotos del escaparate", photosPage: '<html><head><style>p{color:red}</style><title>No se ve</title></head><body><p>Hola, Marta.</p><p>Las fotos están <b>listas</b>:<br>tres del escaparate.</p><div style="display:none">OCULTO</div><script>alert(1)</script><p>Carmen</p></body></html>',
    catalogue: "Todo el catálogo", line: (n) => `Línea ${n}: una pieza más del catálogo.`,
    summer: "El verano pasado", summerText: "Esto es de hace mucho.", away: "Ya archivado",
    budget: "Presupuesto de las tarjetas", budgetText: (n) => `Es el mensaje ${n + 1} del presupuesto.`,
    other: "Solo para Luis Mora", otherText: "Esto es del buzón de Luis Mora.", web: "Pregunta desde la web", webText: "¿Hacéis también tarjetas?",
  },
};
