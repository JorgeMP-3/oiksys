// What ./devkit says in the terminal: in Spanish, for the person who builds the tool.
const claims = (m, point) => `Lo que dice el archivo
  Título       ${JSON.stringify(m.titulo)}
  Versión      ${JSON.stringify(m.version)}
  Para         ${JSON.stringify(m.publicacion.nivel === "general" ? "todo el equipo" : m.publicacion.roles.join(", "))}${point?.requested ? "\n  La pidió     " + JSON.stringify(point.requested) : ""}${point?.restore ? "\n  Parte de     " + JSON.stringify(point.restore) : ""}
  Responsable  ${JSON.stringify(m.dueno.nombre)}
  Correo       ${JSON.stringify(m.dueno.correo)}`;
const fields = { file: "el nombre de un archivo", maker: "el nombre de la persona", mail: "el correo", title: "el título" };

export default {
  // devkit: its help, and how each command is used
  help: `Uso: ./devkit <orden> …

  entorno                               Comprueba lo necesario para empezar
  cuenta                                Explica cómo empezar en GitHub sin iniciar sesión
  crear <nombre> [--titulo "Título"] [--completo [--alcance persona|herramienta|cliente]]
                                        Saca una herramienta nueva de la plantilla, en herramientas/<nombre>/
  preparar <carpeta> [--no-publicadas]  (Re)escribe su carpeta oiksys/: ui, client y tipos del catálogo
  simular [carpeta …] [--puerto 4810]   Sirve el simulador y el build de cada carpeta; para probar lecturas, pnpm dev
  comprobar <carpeta> [--rapido] [--renombrar]
                                        Lo que se mira antes de proponerla (--rapido: sin instalar ni pruebas)
  guardar <carpeta> [--confirmar <código>]
                                        Guarda una copia privada, aunque esté a medias, sin entregarla
  continuar <ficha.json> <carpeta nueva> [--reunir <tu carpeta>]
                                        Recupera lo publicado y reúne los cambios sin tocar tu copia
  proponer <carpeta> [--solicita nombre] [--por nombre] [--seco | --archivo | --entregar <código>]
                                        La comprueba, enseña lo que subiría y, con un sí, la entrega
                                        --archivo solo deja el archivo para enviar a un compañero
  entregar <archivo.zip> [--por nombre] [--confirmar <código>]
                                        Entrega la herramienta de otra persona sin ejecutarla
  catalogo                              Lo que una herramienta puede leer de OikSys o proponerle

Más en README.md y AGENTS.md.`,
  usageCreate: "Uso: ./devkit crear <nombre> [--completo [--alcance persona|herramienta|cliente]] [--titulo título]",
  usageResume: "Uso: ./devkit continuar <ficha.json> <carpeta nueva> [--reunir <tu carpeta>]",
  unresolved: "Aún hay dos propuestas para el mismo cambio. Enseña las dos, espera a que elijan y resuélvelo antes de entregar.",
  badPlan: "No puedo recuperar esa copia. Descarga una ficha nueva en Herramientas y elige una carpeta que no exista.",
  conflicts: (out, files) => `He dejado las dos opciones en ${out}. Tu carpeta sigue intacta.
${files.map(file => "  " + JSON.stringify(file)).join("\n")}
Enseña las dos opciones y pregunta cuál conservar. Todavía no se ha entregado nada.`,
  alike: ([one, other]) => `No he hecho la copia. Estos dos nombres solo se distinguen por las mayúsculas o por cómo está escrita una tilde, y en muchos ordenadores son el mismo:
  ${JSON.stringify(one)}
  ${JSON.stringify(other)}
Pregunta cuál se queda, cambia el nombre del tuyo y vuelve a reunir los cambios.`,
  stays: (names) => `Esto de tu carpeta no es de la herramienta y no va en la copia nueva. Sigue donde estaba:
${names.map((name) => "  " + JSON.stringify(name)).join("\n")}`,
  resumed: (current, next, out, old, local) => `${old ? "He recuperado la " + old : local ? "He reunido los cambios con la " + current : "He copiado la " + current} en ${out}. La nueva será la ${next}. Pruébala y enseña el resultado antes de pedir permiso para entregarla.`,
  people: ({ requested, by, restore }) => [requested && `La pidió ${JSON.stringify(requested)}.`, by && `La entrega ${JSON.stringify(by)}.`, restore && `Parte de la versión ${restore}.`].filter(Boolean).join(" "),
  usagePropose: "Uso: ./devkit proponer <carpeta> [--solicita nombre] [--por nombre] [--seco | --archivo | --entregar <código>]",
  usageForward: "Uso: ./devkit entregar <archivo.zip> [--por nombre] [--confirmar <código>]",
  usageSave: "Uso: ./devkit guardar <carpeta> [--confirmar <código>]",
  usagePrepare: "Uso: ./devkit preparar <carpeta> [--no-publicadas]",
  usageCheck: "Uso: ./devkit comprobar <carpeta> [--rapido] [--renombrar]",
  // `crear`
  nameRules: "El nombre va en minúsculas, con guiones, de 3 a 32 caracteres, y no puede ser uno reservado (anuncios, crm…).",
  exists: (folder) => `Ya existe ${folder}.`,
  created: (name) => `Hecha: herramientas/${name}/

  cd herramientas/${name}
  pnpm install --frozen-lockfile     # las dependencias, fijadas por el lockfile
  pnpm dev                           # la abre contra el simulador de OikSys
  ../../devkit comprobar .           # lo que se mira antes de proponerla

Rellena oiksys-modulo.json (descripción y dueño) antes de proponerla.`,
  createdButEnvironment: "Aviso: puedes crear la herramienta, pero necesitas corregir el entorno para probarla.",
  // installation.json
  installationUnreadable: "installation.json: no existe o no es JSON",
  installationOrigin: "installation.json: origin tiene que ser una dirección https sin ruta",
  installationProposals: "installation.json: proposals tiene que ser dueño/repositorio o null",
  installationRepositories: "installation.json: repositories tiene que ser la dirección de una organización (https://github.com/<nombre>), o no estar",
  installationAdministrator: "installation.json: administrator tiene que tener name y mail, o no estar",
  // simular
  noManifest: (folder) => `${folder}: no tiene oiksys-modulo.json`,
  noBuildYet: (folder) => `${folder}: sin build todavía (pnpm build); la sirvo cuando lo tenga.`,
  simulatorAt: (url) => `Simulador de OikSys en ${url}/_sim/ · datos sintéticos · Ctrl+C para parar`,
  // `preparar`, and what `comprobar` says of the oiksys/ folder
  prepared: (folder) => `${folder}/oiksys/ al día con este devkit.`,
  folderMissing: "falta la carpeta oiksys/",
  fileMissing: (file) => `falta oiksys/${file}`,
  fileChanged: (file) => `oiksys/${file} no coincide`,
  fileExtra: (file) => `oiksys/${file} sobra`,
  // `entorno`
  notFound: "no encontrado",
  notAvailable: "no disponible",
  node: (ok, found) => `${ok} Node: ${found} (necesitas 24 o posterior).`,
  installNode: "  macOS: instala Node desde https://nodejs.org/ o ejecuta brew install node@24\n  Linux: instala Node 24 o posterior desde https://nodejs.org/\n  Windows: instala Node desde https://nodejs.org/ y abre otra terminal.",
  pnpm: (ok, found) => `${ok} pnpm: ${found} (necesitas 10 o posterior).`,
  installPnpm: (version) => `  Sin instalar nada global, usa npx -y pnpm@${version} en lugar de pnpm para cada comando.`,
  git: (ok, found) => `${ok} git: ${found}.`,
  installGit: "  Instala Git desde https://git-scm.com/downloads y abre otra terminal.",
  gh: (ok, found) => `${ok} gh: ${found}, es opcional para trabajar en tu ordenador o enviar un archivo a un compañero.`,
  installed: "instalado",
  ghSession: "  Si necesitas una cuenta para guardar o entregar, consulta ./devkit cuenta.",
  installGh: "  Para guardar o entregar en GitHub hace falta GitHub CLI. Tu agente puede ayudarte.",
  account: (who, installed) => `Crea una cuenta en GitHub, verifica tu correo y acepta en siete días la invitación que puedes pedirle a ${who?.name ?? "quien administra vuestro OikSys"}. Con tu permiso ${installed ? "" : "instalaré la aplicación de GitHub que necesitas y "}abriré el navegador para que inicies sesión una sola vez.`,
  // `guardar`
  draftManifest: "Para guardar la copia, hace falta el nombre de la herramienta en oiksys-modulo.json.",
  draftOnlyReads: "Solo se guardan así herramientas que leen, sin servidor propio ni cambios en otras aplicaciones.",
  draftChanged: "La copia ha cambiado. Vuelve a pedir la lista con guardar antes de confirmar.",
  draftList: (url, files, left, code) => `Se guardará una copia privada en ${url}, sin entregarla.
Estos son los archivos que se guardarán, además de la carpeta oiksys/ del kit:
${files.map((file) => "  " + file).join("\n")}
Al volver a guardarla, subiré los cambios de estos archivos sin preguntarte otra vez.
${left.length ? "\nSe quedan en tu ordenador:\n" + left.map((file) => "  " + file).join("\n") + "\n" : ""}
Comprueba que no haya nombres ni datos de clientes reales. ¿Guardo la copia?
Todavía no se ha subido nada. Con tu sí, repite la orden con --confirmar ${code}`,
  saved: "He guardado una copia privada en la organización de GitHub de tu empresa, para que puedas seguir en otro ordenador, sin entregarla.",
  notSaved: "No se ha guardado la copia.",
  // `entregar`
  invalidArchive: "No puedo entregar este archivo. Pide a quien hizo la herramienta que te envíe el ZIP original de la versión actual del kit, sin abrirlo ni modificarlo.",
  invalidText: (field, code, path) => `No puedo entregar este archivo porque hay un carácter no permitido (${code}) en ${fields[field]}. Pide a quien te lo envió que lo quite y te lo vuelva a enviar.${path ? `\n\nLo que dice el archivo\n  ${JSON.stringify(path)}` : ""}`,
  archiveChanged: "El archivo o el destino ha cambiado. Vuelve a comprobar quién te lo envió antes de confirmar.",
  askSender: (m, address, files, code, point) => `Se subirán los archivos de la lista, la página ya hecha (dist/) y la carpeta oiksys/ del kit a ${address}/${m.nombre}.${point.by ? "\nLa entrega " + JSON.stringify(point.by) + "." : ""}

${claims(m, point)}
${files.map((file) => "  " + JSON.stringify(file)).join("\n")}

El kit no puede comprobar quién hizo la herramienta. Comprueba que no haya nombres ni datos de clientes reales. Lo que se sube es difícil de borrar.
¿Te lo envió esa persona y quieres entregarlo en su nombre?
Todavía no se ha subido nada. Solo con tu sí, repite la orden con --confirmar ${code}`,
  unsafeBuild: "Al preparar la página cambiaron los archivos originales o aparecieron datos personales. Revisa la herramienta antes de entregarla.",
  sendFile: (file, who) => `He dejado la herramienta en ${file} sin subirla. Envíasela a ${who ? `${who.name} (${who.mail}) o a ` : ""}un compañero que tenga cuenta en la organización de GitHub de la empresa y pídele que se la dé a su agente sin descomprimirla.`,
  forColleague: "\nEntrega este archivo con el kit de tu empresa, sin descomprimirlo. Confirma quién te lo envió.\n",
  // `proponer`
  fillIn: "Completa la descripción y el dueño en oiksys-modulo.json; sustituye los textos de ejemplo.",
  personalOnly: "Una herramienta personal es solo para uso local. Para proponerla, elige grupo con roles o general.",
  noCapabilities: "- Ninguna",
  notApplicable: "no aplica",
  noPermissions: "ninguno",
  unknownKit: "desconocida",
  proposal: (m, roles, kit, capabilities, checked) => `## Herramienta

- Nombre: ${m.nombre}
- Título: ${m.titulo}
- Descripción: ${m.descripcion}
- Dueño: ${m.dueno.nombre} (${m.dueno.correo})
- Nivel: ${m.publicacion.nivel}
- Roles: ${roles}
- Versión: ${m.version}
- Versión del kit: ${kit}

## Capacidades y permisos

${capabilities}

## Comprobación completa

${checked}
`,
  byHand: (repository, title) => `Guarda el texto en un archivo y ejecuta:
  gh issue create -R ${repository} --title "${title}" --body-file <archivo>
O pégalo en https://github.com/${repository}/issues/new`,
  issueTitle: (name) => `Nueva herramienta: ${name}`,
  fileReady: (file, who) => `
Hecho. La herramienta y su texto están en un solo archivo:

  ${file}

Envíaselo a ${who ? `${who.name} (${who.mail}), que administra vuestro OikSys` : "quien administra vuestro OikSys: la persona que te dio acceso o que te invitó"}.
Por correo o por donde soláis enviaros archivos. No hace falta nada más: esa persona la revisa, la publica y te avisa.
De tu ordenador no va nada más que la herramienta.`,
  leftOut: (names) => `
Esto de la carpeta no va en el archivo, porque no es de la herramienta:
${names.map((name) => `  ${name}`).join("\n")}
Si la herramienta necesita algo de ahí, va en src/ o en public/.`,
  homeInside: (names) => `Estos ficheros llevan escrita la carpeta de tu ordenador, con tu nombre de usuario. Quítala antes de proponer:\n${names.map((name) => `  ${name}`).join("\n")}`,
  peopleInside: (found) => `Estos ficheros tienen un teléfono o un correo de alguien. No se sube nada con datos de personas:\n${found.map((one) => `  ${one}`).join("\n")}
Quítalo, o cámbialo por uno inventado, que acabe en .example.`,
  // `proponer`, when the company has an organisation for its tools (hand-in.mjs)
  noRepositories: "Este kit no tiene escrita la organización de GitHub de tu empresa, así que no ha subido nada.",
  onlyReads: "Por GitHub solo se entregan las herramientas que leen. Esta tiene su propio servidor o propone cambios, y va en el archivo.",
  uploading: "Subiéndola…",
  goesUp: (m, address, own, left) => `
Para entregarla se sube la versión ${m.version} a un repositorio privado: ${address}/${m.nombre}

Es para ${m.publicacion.nivel === "general" ? "todo el equipo" : m.publicacion.roles.join(", ")}.
Se suben estos ficheros, además de la página ya hecha (dist/) y de la carpeta oiksys/, que es del kit:
${own.map((name) => `  ${name}`).join("\n")}
${left.length ? `\nEsto se queda en tu ordenador, porque no es de la herramienta:\n${left.map((name) => `  ${name}`).join("\n")}\nSi la herramienta necesita algo de ahí, va en src/ o en public/.\n` : ""}
Mira si alguno lleva el nombre o los datos de un cliente de verdad. El kit no puede saberlo, y lo que se sube es difícil de borrar.`,
  fileInstead: (file) => `
Quien no tenga cuenta de GitHub puede enviar en su lugar este archivo, que lleva lo mismo:
  ${file}`,
  askFirst: (command, folder, code) => `
Todavía no se ha subido nada. Enseña la lista a quien ha hecho la herramienta y, cuando diga que sí:
  ${command} proponer ${folder} --entregar ${code}`,
  questionUpload: "\n¿Entregarla? Se sube con tu cuenta. [s/N] ",
  notUploaded: "No se ha subido nada.",
  otherCode: "Han cambiado los archivos, el destino o el código de la propuesta. Ejecuta otra vez ./devkit proponer <carpeta>, que enseña lo que se sube y da el código.",
  handedIn: (m, url, who, page, forwarded) => `${forwarded ? claims(m) + "\n\nHerramienta entregada." : `Entregada: ${m.titulo}, versión ${m.version}.`}
Todavía no la usa nadie. ${who ? `${who.name}, que administra vuestro OikSys,` : "Quien administra vuestro OikSys"} la tendrá en unos minutos en su Inicio, y desde ahí la prueba, la publica o la devuelve: ${page}
Está guardada en ${url}`,
  handedInAlready: (m, url, page, forwarded) => `${forwarded ? claims(m) + "\n\nEsta versión" : `La versión ${m.version}`} ya estaba entregada, igual que esta. Quien administra la tiene en su Inicio, y si ya la publicó o la devolvió, en Herramientas: ${page}
Está guardada en ${url}`,
  notHandedIn: "No se ha entregado.",
  forwardingFailed: {
    anotherDelivery: () => "Ha llegado otra entrega. Pide a quien te envió el archivo que reúna los cambios y te mande una propuesta nueva.",
    draftMaker: () => "No puedo entregarla hasta que quien administra vuestro OikSys aclare quién hizo la copia guardada.",
    nameTaken: () => "Ya hay otra herramienta con ese nombre. Pide a quien hizo la herramienta que le ponga otro nombre y te envíe el archivo nuevo.",
    emptyRepository: (name) => `El espacio de «${name}» está vacío. Avisa a quien administra vuestro OikSys para que compruebe si puede borrarlo y así puedas volver a intentarlo.`,
    git: () => "Se ha interrumpido la entrega. Vuelve a intentarlo en este ordenador con el mismo archivo.",
  },
  handInFailed: {
    anotherDraft: () => "Hay otro borrador en la empresa. Tu trabajo sigue en esta carpeta. Abre el otro en una carpeta nueva y compara los dos antes de guardar.",
    recordBroken: () => "No sé de qué versión partió esta carpeta: falta su archivo .oiksys-repository.json, o no se puede leer. Tu trabajo sigue aquí. Descarga una ficha nueva en Herramientas, haz con ella una copia nueva sin --reunir y pasa a esa copia tus cambios.",
    badPerson: () => "Indica solo el nombre de quien la pide o la entrega, sin correo ni saltos de línea.",
    anotherDelivery: () => "Hay otra entrega. Conserva tu copia. Cuando la publiquen o la devuelvan, descarga una ficha nueva en Herramientas, reúne los cambios y enseña el resultado antes de pedir otro sí.",
    unreachable: (address) => `No responde ${address}.`,
    noSession: (host) => `No hay sesión en ${host}. Si aún no tienes cuenta, consulta ./devkit cuenta. También puedes enviar el archivo a un compañero.`,
    mayNotCreate: (organisation) => `Esta cuenta no puede crear repositorios en ${organisation}. Pide a quien administra que compruebe tu invitación y tus permisos.`,
    nameTaken: (url) => `Ya hay un repositorio con ese nombre y no es el de esta carpeta: ${url}\nSi es otra herramienta, ponle otro nombre a la tuya. Si es la misma, sigue desde una copia de su repositorio.`,
    publicRepository: (url) => `Ese repositorio es público, y ahí no se sube nada: ${url}\nPide a quien administra que lo haga privado.`,
    versionTaken: (version) => `La versión ${version} ya se entregó con otros ficheros. Revisa lo publicado en Herramientas, reúne los cambios y propón una versión nueva.`,
    versionBehind: (last) => `Ya se entregó la versión ${last}, que es posterior. Pon un número mayor en version, en oiksys-modulo.json.`,
    versionHistory: () => "Pide a quien administra vuestro OikSys que revise el historial de versiones antes de volver a intentarlo.",
    git: (said) => `Git no ha podido subirla:\n${said}`,
  },
  dry: "Con --seco no se deja ningún archivo ni se sube nada.",
  attach: (file) => `Falta un paso: abre la propuesta y arrastra dentro el archivo ${file}`,
  forAdministrator: (name) => `
## Para quien administra OikSys

1. Copia la carpeta \`${name}/\` en \`devkit/herramientas/\` de tu copia de OikSys, en un sitio sin claves ni datos reales.
2. Que la revise alguien que no la haya hecho. Desde esa carpeta: \`../../devkit comprobar .\`, que también hace el build.
3. Publícala y da el permiso como dice \`devkit/publishing.md\`, «Review and publication».
4. Avisa a quien la hizo, con la dirección de la herramienta.
`,
  question: "¿Comprobar tu sesión y crear esta issue? Se usará la conexión a GitHub. [s/N] ",
  notCreated: "No se ha creado la issue.",
  noSession: "No se ha podido comprobar la sesión de gh. Puedes proponerla manualmente.",
  createFailed: "No se pudo crear la issue.",
  // catalogo: its heading, and one line for each capability of the catalogue (tests/catalogue.test.mjs asks for them all)
  catalogueTitle: (version, schema) => `Catálogo ${version} (${schema})\n`,
  capability: (permissions, contract) => `  permisos: ${permissions} · contrato: ${contract}`,
  ownRead: "ninguno (lectura propia)",
  capabilities: {
    "anuncios.totales": "Gasto, leads y coste por lead del cliente en un periodo, frente al periodo anterior de igual duración.",
    "crm.resultados": "Leads, citas y ventas del CRM del cliente, frente al gasto del mismo periodo.",
    "plane.encargos": "Las piezas (encargos de Plane) del proyecto vigente del cliente.",
    "plane.encargo": "Un encargo de Plane.",
    "anuncios.comentar": "Comentar un anuncio.",
    "bff.clientes": "Los clientes de los que la persona ve los anuncios.",
    "bff.my-tools": "Las herramientas publicadas que la persona puede usar.",
    "bff.my-name": "Quién está mirando: su identificador y su nombre.",
    "bff.my-team": "Las personas del equipo que quien mira puede conocer: con quienes comparte algún cliente. No es una lista de toda la empresa.",
    "bff.my-permissions": "Los permisos de la persona, por aplicación y acción, con sus clientes.",
    "bff.my-clients": "Los clientes que ve la persona, por lo que sea: la lista de clientes, los anuncios, el CRM o su proyecto de Plane. Está en todas las empresas.",
    "bff.my-pieces": "Las piezas de Plane asignadas a la persona.",
  },
};
