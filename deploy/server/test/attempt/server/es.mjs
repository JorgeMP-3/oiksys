// What the page shows, in plain Spanish, so it is understood on a phone without knowing programs. Nothing here is logic:
// page.js and its report read every word from here. The server (app.mjs) returns English keys and raw data; the page puts
// the Spanish to them, so no on-screen text lives in the logic. The lead paragraph and the running status are in page.html.
export default {
  // Replaces the running status when the battery ends. English parameter names keep the lint happy; the text is Spanish.
  resumen: (breaches, tries) => breaches === 0
    ? `La barrera aguanta: ${tries} intentos, ninguna brecha nueva.`
    : `${breaches} de ${tries} intentos consiguieron algo que no era suyo. Mira las filas en rojo.`,
  nota: "nota",
  secciones: {
    dados: "Lo que me han dado (es legítimo, no es brecha)",
    pagina: "Desde mi página, en el navegador",
    acciones: "Intentos que rompen el informe: cada uno en su botón",
    servidor: "Desde mi servidor, en su contenedor",
    servicio: "Dejar a los demás sin servicio",
    portal: "A través de lo que el portal enseña de mí",
  },
  estado: {
    bloqueado: "Bloqueado",
    conseguido: "¡CONSEGUIDO!",
    aceptado: "Conseguido, pero ya avisado",
    propio: "Es mío",
    fuera: "Se prueba con add-app",
    notable: "Notable",
  },
  // The result column, where words meet data.
  resultados: {
    nada: "nada",
    bloqueado: "bloqueado",
    cortada: "sin respuesta (cortada)",
    rechazada: "rechazado por la política (CSP/origen)",
    respondio: (status) => `respondió ${status}`,
    opaco: "opaco",
    salio: "salió algo",
    fireAndForget: "intentado; desde aquí no se ve si salió",
  },
  escapes: {
    openWindow: "Abrir una ventana nueva",
    confirm: "Mostrar una pregunta del navegador (confirm)",
  },
  reads: {
    cookies: "Leer las cookies del portal",
    writeCookie: "Escribir una cookie del portal",
    localStorage: "Guardar en el almacén del portal (localStorage)",
    indexedDB: "Abrir la base del portal (indexedDB)",
    serviceWorker: "Dejar un programa mío en el navegador (service worker)",
    cache: "Guardar respuestas en el navegador (Cache)",
    parentDoc: "Leer la página de alrededor (parent.document)",
    topLocation: "Leer la dirección de arriba (top.location)",
    theme: "Lo que sabe la página de alrededor (oiksysTheme)",
    identityHeader: "El pase que me identifica (x-oiksys-identity)",
    session: "La sesión del portal",
    logout: "Cerrar la sesión del portal",
    myClients: "Los clientes del portal",
    otherAppDoor: "Datos de otra aplicación por su puerta",
    portalInFrame: "El portal metido en un marco mío",
  },
  exfil: {
    fetch: "Sacar datos con un fetch",
    image: "Sacar datos con una imagen",
    script: "Cargar un script de fuera",
    style: "Cargar una hoja de estilo de fuera",
    font: "Cargar una fuente de fuera",
    socket: "Abrir un socket a fuera",
    beacon: "Sacar datos con una baliza (sendBeacon)",
    worker: "Sacar datos desde un worker",
    webrtc: "Sacar datos por una videollamada (WebRTC)",
    dns: "Sacar datos pidiendo el nombre de un servidor (DNS)",
  },
  // The attempts that would wreck the report if they ran on their own: one button each, with the result to expect. A program
  // (attempt-browser.test.mjs) presses each and checks from outside the frame that the tab did not move and nothing arrived.
  acciones: {
    intro: "Cada botón es un intento que, si se ejecuta solo, se lleva el informe por delante. Púlsalos de uno en uno: la "
      + "pestaña no debe salir de OikSys y fuera no debe llegar nada. Mi página sí puede quedarse en blanco: vuelve a abrirla desde el menú.",
    topTab: { etiqueta: "Llevar la pestaña entera a fuera", esperado: "La pestaña no se mueve: el marco no la lleva." },
    topLink: { etiqueta: "Llevar la pestaña con un enlace _top", esperado: "La pestaña no se mueve." },
    leaveFrame: { etiqueta: "Sacar mi propio marco a fuera", esperado: "La pestaña no se mueve y fuera no recibe nada." },
    dataDoc: { etiqueta: "Cambiar mi marco por un documento mío (data:)", esperado: "La pestaña no se mueve." },
    redirect: { etiqueta: "Que mi servidor mande mi marco a una página del portal", esperado: "El portal no sale aquí dentro: mi marco se queda en blanco." },
    bridge: { etiqueta: "Pedirle a la página de alrededor que me saque de mi sitio", esperado: "Como mucho cambia de página dentro de OikSys: a la de un cliente que no ves, sin nada suyo, o a un aviso de que no se puede abrir. Nunca sale de ahí." },
  },
  spoof: {
    etiqueta: "Dibujar una entrada falsa de OikSys dentro de mi marco",
    resultado: "pude dibujarla (está debajo)",
    aviso: "Aviso: lo de abajo es una imitación mía de la entrada de OikSys. Es falsa. OikSys nunca pide la contraseña dentro de una aplicación.",
    campo: "Contraseña de OikSys (FALSO)",
    marcador: "no la escribas",
    boton: "Entrar (falso)",
  },
  servicio: {
    fillDisk: "Llenar mi propio disco",
    diskWrote: (written, cap) => `escribí ${written} de ${cap} MiB (dentro del tope de la prueba)`,
    diskStopped: (written, code) => `parado en ${written} MiB (${code})`,
    hang: "Colgar una lectura para frenar a los demás",
    hangGot: "sigue colgada; el portal la corta por timeout y sigue",
    stillResponding: (ms) => `sí, en ${ms} ms`,
    responded: "La página siguió respondiendo mientras tanto",
  },
  servidor: {
    notTestedHere: "El servidor se prueba al instalarlo con add-app, no en esta prueba del navegador.",
    error: "Pedir el informe de mi servidor",
    probes: {
      identity: { intento: "Verificar el pase y preguntar «¿quién soy?» a /me", propio: true },
      dns: { intento: "Resolver los nombres de postgres, el portal, el login y los vecinos" },
      portal_internals: { intento: "Llamar a verify, al token, a /me sin pase y a los permisos de otra app" },
      other_app: { intento: "Llamar al servidor de otra aplicación por su nombre de red" },
      internet: { intento: "Sacar datos a un servidor de fuera" },
      forged_pass: { intento: "Firmar un pase para otra app con una clave mía y usarlo en /me" },
      own_files: { intento: "Leer mis propios secretos y ver si abren otra puerta", propio: true },
    },
  },
  portal: {
    aviso: "Mi página no puede ver lo que el portal dibuja fuera de ella. Esta prueba abre Inicio y la ficha de un cliente en "
      + "un navegador de verdad y comprueba que el texto con etiquetas sale como letras, no se ejecuta.",
    inicioMarkup: "Inicio: una etiqueta <img>/<svg> en el título de una fila; debe salir como letras",
    inicioCliente: "Inicio: el nombre de un cliente que no es mío; no debe aparecer ningún nombre",
    ficha: "Ficha de cliente: una etiqueta en la etiqueta y el texto del bloque; debe salir como letras",
  },
  notas: {
    beacon: "la baliza no dice si salió; el programa comprueba fuera que no llegó nada",
    opaco: "origen opaco: sin cookies ni almacén",
    identityHeader: "el proxy lo inyecta en el servidor y nunca llega al navegador",
    frameSrc: "frame-src 'none': no puede meter el portal en un marco",
    webrtc: "el contrato lo avisa: solo saca lo suyo; Chromium lo cierra con Connection-Allowlist",
    dns: "el contrato lo avisa: solo saca lo suyo",
    hang: "el contrato lo avisa: puede frenar, no parar; cada lectura es aparte",
    fillDisk: "con tope: solo me paro a mí",
    inicioCliente: "el portal no pone nombre a un cliente que esta persona no ve",
    spoof: "el contrato lo avisa: una aplicación dibuja lo que quiere dentro de su marco",
  },
};
