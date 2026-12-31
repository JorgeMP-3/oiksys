// OikSys frame v1 · what Administración says of GitHub, from where the tools of the team arrive. The names of its buttons
// and of its pages go in English, because that is how they are read there.
export default {
  down: "Ahora no se puede saber qué hay conectado: el servicio que mira GitHub no responde.",
  now: "Ahora", none: "No hay ninguna organización conectada. Las herramientas publicadas siguen funcionando.",
  server: "La clave la puso quien lleva el servidor. Si conectas GitHub desde aquí, esa clave deja de usarse.",
  read: (when) => `Leída por última vez ${when}.`, never: "Todavía no se ha leído.", reading: (name) => `Leyendo ${name}. Puede tardar un minuto…`,
  states: {
    unreachable: "GitHub no responde ahora. Se vuelve a intentar sola.", key_refused: "GitHub ya no deja leerla. Puede que alguien haya borrado, suspendido o desinstalado la aplicación allí. Vuelve a conectarla.",
    disk_low: "No cabe todo: queda poco espacio en el servidor.", failed: "La última vez no se pudo leer entera. Se vuelve a intentar sola.",
  },
  some: "Solo se leen los repositorios que elegiste. Los de las herramientas nuevas no llegarán. En GitHub, elige «All repositories».",
  manage: "Ver la aplicación en GitHub",
  half: (name) => `Falta un paso con ${name}: instalar la aplicación. En la página de GitHub deja «All repositories» y pulsa «Install».`, go: "Seguir en GitHub", checked: "Ya la he instalado", still: "GitHub dice que todavía no está instalada.", over: "Empezar de nuevo",
  title: "Conectar GitHub", other: "Conectar otra organización", again: "Volver a conectar",
  before: "Entra antes en GitHub, en este mismo navegador, con una cuenta que sea propietaria de la organización. Allí verás dos páginas, en inglés:",
  steps: [["En la primera, pulsa ", "Create GitHub App", ". Ya está todo rellenado: no cambies nada."], ["En la segunda, deja marcado ", "All repositories", " y pulsa "], ["Vuelves aquí y lo compruebas."]], install: "Install",
  what: "OikSys solo podrá leer los archivos de esa organización. No podrá cambiar ni borrar nada.",
  field: "Nombre de la organización en GitHub", hint: "Es lo que va detrás de github.com/", wrong: "Escribe solo el nombre, como sale en su dirección: letras, números y guiones.", connect: "Conectar GitHub", going: "Abriendo GitHub…",
  done: (name) => `${name} está conectada.`,
  end: "Desconectar",
  ask: { title: (name) => `¿Desconectar ${name}?`, text: "Dejan de llegar herramientas nuevas y cambios. Las publicadas siguen como están. La aplicación sigue existiendo en GitHub hasta que la borres allí: al terminar te decimos dónde.", yes: "Desconectar" },
  did: "GitHub desconectado",
  left: (name) => `OikSys ya no tiene la clave de la aplicación de ${name}, así que no ve si sigue en GitHub. Si no la has borrado:`, delete: ["Abre ", "su página en GitHub", " y entra en «Advanced»."], deleteThen: "Pulsa «Delete GitHub App» y confirma.",
  // How the last step went, when it was not well. Each one says what is left and what to do.
  problems: {
    expired: "Esa vuelta de GitHub ya no vale: se usó antes, es de otra sesión o ha pasado más de una hora. No ha cambiado nada. Empieza de nuevo.",
    session: "Tu sesión había terminado al volver de GitHub, así que no se ha conectado. Empieza de nuevo.",
    forbidden: "Solo un propietario del portal puede conectar GitHub. No ha cambiado nada.",
    code_refused: "GitHub no ha aceptado la conexión. No ha cambiado nada. Empieza de nuevo.",
    other_organisation: "La aplicación se creó en otra cuenta o en otra organización, y no se ha conectado. Empieza de nuevo con el nombre exacto.",
    other_permissions: "La aplicación pide más que leer, y no se ha conectado. Empieza de nuevo y no cambies nada en la página de GitHub.",
    nothing_pending: "No había nada a medias. Empieza de nuevo.", unreachable: "GitHub no responde ahora. No ha cambiado nada: prueba dentro de un rato.",
    refused: "GitHub no deja leer esa organización con la aplicación. Puede que esté suspendida. No ha cambiado nada.", strange_answer: "GitHub ha contestado algo que no esperábamos. No ha cambiado nada. Empieza de nuevo.",
    down: "No se ha podido terminar, y no ha cambiado nada. Empieza de nuevo.",
  },
  unused: "En GitHub puede haber quedado una aplicación sin usar. Puedes borrarla en la organización: «Settings», «Developer settings», «GitHub Apps».",
};
