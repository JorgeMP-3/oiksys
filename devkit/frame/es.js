// What the page around a tool says (oiksys-caja.v1). `said` is what happened and `instead` what to do, for the person who is
// looking, who may not be whoever made the page. `code` is for whoever writes it. Without `said`, only the second one hears.
const notices = {
  form: { said: "Esta página ha querido enviar un formulario a otra dirección. No se ha enviado nada.", instead: "Pide que lo guarde la propia página.",
    code: "Usa onSubmit con event.preventDefault() y guarda con callOwnApi()." },
  copy: { said: "No se ha copiado nada.", instead: "Vuelve a pulsar el botón. Si sigue igual, selecciona el texto y cópialo tú.",
    code: "navigator.clipboard.writeText(texto) solo funciona dentro de una pulsación, y solo con texto." },
  paste: { said: "Esta página no puede leer lo que tienes copiado.", instead: "Pégalo tú donde haga falta.", code: "Pon un campo de texto y usa su evento paste." },
  download: { said: "Desde esta página no se pueden descargar ficheros.", instead: "Pide un botón que copie la tabla, para pegarla en una hoja de cálculo, o que la imprima: al imprimir puedes guardarla en PDF.",
    code: "Copia con navigator.clipboard.writeText() las filas separadas por tabuladores, o usa window.print()." },
  link: { said: "Esta página no puede abrir otra dirección.", instead: "Copia la dirección del enlace, con el botón derecho o dejándolo pulsado, y ábrela tú en otra pestaña.",
    code: "Escribe la dirección como texto, con un botón que la copie. Para ir de una parte a otra de la página usa su estado o «#…»." },
  window: { said: "Esta página ha querido abrir otra ventana, y desde aquí no se puede.", instead: "Pide que lo enseñe en la propia página.", code: "Usa Dialog de @oiksys/ui en vez de window.open()." },
  storage: { said: "Lo que esta página recuerda en este navegador se pierde al cerrarla.", instead: "Si hace falta mañana, pide que lo guarde con sus datos.",
    code: "localStorage y sessionStorage duran mientras la página está abierta. Para guardar de verdad, callOwnApi()." },
  dialog: { said: "Esta página ha querido enseñarte un aviso o una pregunta, y aquí no se ve.", instead: "Pide que lo escriba dentro de la página.", code: "Usa Dialog de @oiksys/ui en vez de alert(), confirm() o prompt()." },
  embed: { said: "Esta página quiere enseñar otra dentro, como un mapa o un vídeo, y aquí no se ve.", instead: "Pide que escriba su dirección, para abrirla tú.", code: "No hay <iframe>, <object> ni <embed>. Escribe la dirección como texto." },
  outside: { said: "Esta página ha pedido algo de fuera y no le ha llegado.", instead: "Pide que lo lleve dentro: la foto, la letra o lo que sea.", code: "Sin red: los datos, con readCapability() o callOwnApi(). Las imágenes y las letras, como ficheros de la herramienta o data:." },
  paper: { said: "No se ha podido imprimir esta página.", instead: "Vuelve a abrirla y prueba otra vez. Si sigue igual, pide una versión más corta para imprimir.", code: "Una página se imprime entera, hasta 8 MB con sus imágenes." },
  style: { code: "Se ha quitado un estilo escrito en el HTML (<style> o style=\"\"). Ponlo en una hoja de estilos o en className." },
  code: { code: "Se ha quitado código escrito en el HTML, eval() o un Worker. Ponlo en un módulo de la herramienta." },
};

export default {
  notices,
  offers: { print: { said: "Esta página quiere imprimir.", button: "Imprimir" } },
  close: "Quitar este aviso",
  // Why the box closed: what the relay says, or that the frame went to another place.
  closed: {
    other: "Esta página se ha cerrado. Vuelve a abrirla desde el menú.",
    caja_revocada: "Esta página se ha cerrado porque ya no está disponible para ti.",
    caja_desactualizada: "Hay una versión nueva de esta página. Vuelve a abrirla para usarla.",
    left: "Esta página se ha cerrado porque ha querido ir a otra dirección o cargarse otra vez. Vuelve a abrirla desde el menú.",
  },
  forTheAuthor: ({ said = "", code }, detail) => `[OikSys] ${[said, code, detail && `(${detail})`].filter(Boolean).join(" ")}`,
};
