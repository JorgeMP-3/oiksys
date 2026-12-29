// What ./devkit says in the terminal: in Spanish, for the person who builds the tool.
export default {
  // devkit: its help, and how each command is used
  help: `Uso: ./devkit <orden> …

  entorno                               Comprueba lo necesario para empezar
  crear <nombre> [--titulo "Título"] [--completo [--alcance persona|herramienta|cliente]]
                                        Saca una herramienta nueva de la plantilla, en herramientas/<nombre>/
  preparar <carpeta> [--no-publicadas]  (Re)escribe su carpeta oiksys/: ui, client y tipos del catálogo
  simular [carpeta …] [--puerto 4810]   Sirve el simulador y el build de cada carpeta; para probar lecturas, pnpm dev
  comprobar <carpeta> [--rapido] [--renombrar]
                                        Lo que se mira antes de proponerla (--rapido: sin instalar ni pruebas)
  proponer <carpeta> [--seco]           La comprueba y deja un archivo con ella y su texto, para enviarlo
  catalogo                              Lo que una herramienta puede leer de OikSys o proponerle

Más en README.md y AGENTS.md.`,
  usageCreate: "Uso: ./devkit crear <nombre> [--completo [--alcance persona|herramienta|cliente]] [--titulo título]",
  usagePropose: "Uso: ./devkit proponer <carpeta> [--seco]",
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
  gh: (ok, found) => `${ok} gh: ${found}; es opcional, solo sirve para proponer desde la terminal.`,
  installed: "instalado",
  ghSession: "  Para comprobar si tienes sesión, ejecuta gh auth status (requiere conexión).",
  installGh: "  Si quieres usarlo: instala GitHub CLI desde https://cli.github.com/ y ejecuta gh auth login.",
  // `proponer`
  fillIn: "Completa la descripción y el dueño en oiksys-modulo.json; sustituye los textos de ejemplo.",
  personalOnly: "Una herramienta personal es solo para uso local. Para proponerla, elige grupo con roles o general.",
  alreadyRepository: "Esta herramienta ya tiene repositorio. Sube version en el manifiesto, prueba y abre una PR; si actualizaste el kit, ejecuta devkit preparar y vuelve a comprobar. Consulta publishing.md, «After the first version».",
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
  dry: "Con --seco no se deja ningún archivo. Sin --seco, la herramienta y este texto quedan en un archivo para enviar.",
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
    "bff.clientes": "Los clientes que ve la persona.",
    "bff.my-tools": "Las herramientas publicadas que la persona puede usar.",
    "bff.my-permissions": "Los permisos de la persona, por aplicación y acción, con sus clientes.",
    "bff.my-clients": "Los clientes que la persona ve en Anuncios, en el CRM o en su proyecto de Plane.",
    "bff.my-pieces": "Las piezas de Plane asignadas a la persona.",
  },
};
