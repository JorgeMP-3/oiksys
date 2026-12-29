// The Spanish text of the page of the key. `program` is the name of the outside program, from the manifest of the application.
const day = (value) => new Date(value).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });

export default {
  loading: "Cargando tu conexión…", unread: "No se ha podido leer tu conexión.", retry: "Reintentar", back: "Volver",
  title: (program) => `Tu conexión con ${program}`,
  noName: { text: (program) => `Falta saber cuál es tu cuenta de ${program}. Pide a quien administra que lo diga. Después podrás conectarla aquí.`, own: "Puedes decirlo tú, aquí abajo." },
  ended: (program) => `Tu conexión con ${program} se cerró. Pide a quien administra que vuelva a decir cuál es tu cuenta.`,
  account: (program, email) => `Tu cuenta de ${program} es ${email}.`,
  refused: (program) => `${program} ya no acepta tu clave. Puede haber caducado, o la has borrado allí. Conecta con otra.`,
  connected: (since, until) => `Conectado desde el ${day(since)}. Se acaba el ${day(until)}.`,
  about: (program) => `OikSys solo usa tu clave cuando tú estás mirando, y para lo que puedes ver aquí. Nadie puede leerla en ninguna pantalla. Quien administra el servidor sí podría abrirla. Desconectar la borra de OikSys, y en ${program} la borras tú.`,
  open: (program) => `Abrir ${program}`, field: "Pega aquí la clave", connect: "Conectar", connecting: "Conectando…", change: "Conectar con otra clave", disconnect: "Desconectar", go: "Ir a la aplicación",
  done: "Conectado.", gone: "Desconectado. OikSys ya no tiene tu clave.",
  changed: (program, since) => `El ${day(since)} ${program} indicó que tu clave ya no correspondía a la cuenta que tenías aquí. OikSys la borró y cerró la conexión. Pide a quien administra que revise la cuenta y borre la clave en ${program}.`,
  pending: (program, since) => `La clave que OikSys borró el ${day(since)} puede seguir valiendo en ${program}. Bórrala allí: es la que se llama «OikSys».`,
  errors: {
    key_refused: (program) => `${program} no acepta esa clave. Cópiala entera, o crea otra.`,
    another_account: () => "Esa clave es de otra cuenta. Entra con la tuya y crea la clave allí.",
    account_taken: () => "Esa cuenta ya es de otra persona de aquí. Díselo a quien administra.",
    account_not_named: () => "Falta que quien administra diga cuál es tu cuenta.",
    outside_unavailable: (program) => `${program} no responde. No se ha guardado nada. Prueba dentro de un rato.`,
    invalid_request: () => "Escribe el correo de su cuenta.",
    other: () => "No se ha podido hacer. Comprueba cómo ha quedado y prueba otra vez.",
  },
  team: {
    title: (program) => `Quién es quién en ${program}`, text: (program) => `Escribe el correo que tiene cada persona en ${program}. Después, cada una conecta la suya. Si lo guardas otra vez, su conexión se cierra y tiene que volver a conectar.`,
    field: (name) => `Correo de ${name}`, save: "Guardar", cut: "Cortar", unread: "No se ha podido leer la lista del equipo.", someone: "Alguien que ya no está",
    states: { not_named: "Sin cuenta", named: "Falta que conecte", connected: "Conectada", refused: "Su clave ya no vale", ended: "Se cerró. Hay que volver a decir su cuenta" },
    changed: (program, name, email, at) => `${name} (${email}). El ${day(at)} OikSys cerró la conexión porque la cuenta o su correo cambiaron en ${program}. Borra allí la clave «OikSys» y comprueba a quién pertenece la cuenta antes de volver a asignarla.`,
    left: (program) => `Claves que pueden seguir valiendo en ${program}`, leftText: "OikSys ya las ha borrado. Solo dejan de valer cuando su dueño, o quien administra allí, las borra.", line: (name, email, at) => `${name} (${email}), borrada de aquí el ${day(at)}`,
  },
};
