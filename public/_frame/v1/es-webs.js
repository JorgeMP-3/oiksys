// OikSys frame v1 · the Spanish text of Webs (webs-view.js, webs-forms.js, webs-admin.js). What it shares with the other
// screens (Cancelar, Reintentar, Más acciones) is in es-work.js.
import { agree, catalogue } from "./client-words.js";

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export default catalogue({
  title: "Webs", new: "Nueva web", list: "Todas las webs", filter: "Filtrar webs", noMatch: "Ninguna web se llama así.",
  // The state of a version, and the group of the webs whose last version is in it.
  states: { propuesta: "Espera decisión", aprobada: "Aprobada", descartada: "Descartada" }, unknownState: "Estado no disponible", unsureState: "Sin confirmar",
  // What was sent and got no answer, for as long as it cannot be read.
  unsure: { decision: (label) => `No se sabe si se ha guardado lo que decidiste de ${label}.`, upload: (label) => `No se sabe si se ha subido ${label}.`, web: (name) => `No se sabe si se ha creado «${name}».`,
    key: "No se sabe si ha cambiado la clave de publicación.", POST: "No se sabe si se ha generado. Genera otra: la anterior deja de valer.", DELETE: "No se sabe si se ha anulado. Puedes anularla otra vez." },
  groups: { unsure: "Sin confirmar", propuesta: "Esperan decisión", empty: "Sin versiones", aprobada: "Aprobadas", descartada: "Descartadas", unread: "Sin leer", late: "Han tardado en responder", new: "Nuevas" },
  mine: "Esperan tu decisión", held: (n, more) => `Hay ${n === 1 ? "1 web" : `${n} webs`}${more ? " más" : ""} que ${n === 1 ? "espera" : "esperan"} tu decisión`, noVersions: "Aún no hay ninguna versión", unread: "No se ha podido leer.",
  empty: ["Todavía no ves ninguna web", "Aparecen aquí cuando alguien del equipo sube una."], emptyNew: ["Todavía no hay webs", "Crea la primera con «Nueva web» y sube una versión."],
  denied: ["No tienes acceso a Webs", "Pídeselo a quien administra."], down: ["No se han podido cargar las webs", "Webs no responde. El resto de OikSys sigue funcionando."],
  unknown: ["No encontramos esa web", agree("Puede ser de un cliente en el que no estás.", "Puede ser de un cliente en la que no estás.")], unknownVersion: "Esa versión no existe. Esta es la última.",
  guide: "Guía de Webs", admin: "Permisos y espacio",
  acts: { review: "Revisar", upload: "Subir versión", aprobada: "Aprobar", descartada: "Descartar" },
  newer: (label) => `Hay una más nueva: ${label}.`, seeNewer: "Verla", waits: "Otra persona del equipo decide esta versión.",
  // The real answer names nobody. The end of the identifier tells one person from another, and the whole of it unfolds.
  who: { someone: (id) => (id ? `Alguien del equipo (${id.slice(-8)})` : "Alguien del equipo"), id: "Identificador" },
  otherClient: "Fuera de tus clientes", unreadClient: "Cliente sin leer",
  // What was said of a version: before the comment, who and what.
  said: { aprobada: (who) => `${who} la aprobó`, descartada: (who) => `${who} la descartó` },
  saidYou: { aprobada: "La aprobaste", descartada: "La descartaste" }, saidOf: (label) => `en ${label}`,
  view: { phone: "Teléfono", computer: "Ordenador", size: "Tamaño", name: "Vista previa", compareShort: "Comparar", stop: "Dejar de comparar", which: "Versión a la vista", large: "Ver en grande",
    blank: "Si no la ves aquí:", apart: "Abrir en otra pestaña", link: "Copiar enlace", linkHint: "lo puede abrir cualquiera", path: "Ir a otra página", pathName: "Página de la web", pathHint: "Por ejemplo, «contacto». Deja el campo vacío para volver a la portada.", pathInvalid: "Esa página no vale: sin espacios, «?», «#» ni «%».", go: "Ir",
    invalid: "El enlace de esta versión no es válido y no se ha abierto.", frame: (web, label, size) => `${web}, ${label}, en ${size}`, sizes: { phone: "teléfono", computer: "ordenador" } },
  versions: "Versiones", open: "Ver", current: "A la vista",
  source: { upload: "Subida", commit: "Commit", branch: "Rama" },
  decide: { label: { aprobada: "Por qué la apruebas", descartada: "Por qué la descartas" }, title: { aprobada: (what) => `Aprobar ${what}`, descartada: (what) => `Descartar ${what}` },
    hint: { aprobada: "Quien la preparó verá tu comentario. Aprobar la versión no la publica.", descartada: "Lo lee quien la prepara. No se borra nada." },
    missing: { aprobada: "Escribe por qué. Vale una frase.", descartada: "Escribe por qué. Vale una frase." },
    changed: (state) => `Alguien ha decidido antes: ahora está «${state}». Lo que has escrito sigue aquí.`, same: "Alguien ha decidido antes lo mismo. Lo que has escrito sigue aquí.", unread: "Alguien ha decidido antes y no se ha podido leer qué. Lo que has escrito sigue aquí." },
  upload: { title: (name) => `Subir versión de ${name}`, folder: "Elegir carpeta", file: "Elegir archivo", what: "La web ya construida", hint: "Una carpeta con su index.html, un index.html suelto o un archivo .tar.gz. Hasta 25 MiB comprimidos, 100 MiB al abrir y 10.000 archivos.", chosen: (name, files, size) => `${name} · ${files ? plural(files, "archivo", "archivos") + " · " : ""}${size}`, left: (n) => `${plural(n, "archivo se queda", "archivos se quedan")} fuera: no son de una web.`,
    label: "Nombre de la versión", note: "Qué cambia", from: "Viene de", kinds: { upload: "Una subida a mano", commit: "Un commit", branch: "Una rama" }, refs: { commit: "Identificador del commit, entero", branch: "Nombre de la rama" }, more: "Si viene de un repositorio",
    base: (slug, label) => `Si la web usa direcciones que empiezan por «/», constrúyela para «/${slug}/${label}/».`, public: "Cualquiera que tenga el enlace podrá verla.", save: "Subir", saving: "Subiendo…",
    missing: { file: "Elige la carpeta o el archivo de la web.", label: "Escribe el nombre de la versión: minúsculas, números y guiones.", exists: "Ya hay una versión con ese nombre. Las versiones no se sobrescriben: elige otro.", ref: { commit: "Escribe el identificador entero: 40 o 64 cifras y letras de la «a» a la «f».", branch: "Escribe el nombre de la rama." } },
    problems: { index: "Falta index.html en la carpeta que has elegido.", names: (name) => `«${name}» no se puede subir: su nombre no puede llevar espacios ni signos raros, ni ser tan largo.`, zip: "Un ZIP no sirve: descomprímelo y elige la carpeta.", big: "Supera el límite de la subida. Quita lo que no haga falta o reduce las imágenes.", kind: "Ese archivo no es una web. Elige su carpeta o un .tar.gz.", invalid_archive: "El archivo no vale: tiene que ser una web construida, con index.html en la raíz.", busy: "Se está subiendo otra versión ahora mismo. Espera un momento y prueba otra vez.", pack: "Este navegador no puede preparar la carpeta. Sube un .tar.gz." } },
  create: { name: "Nombre de la web", slug: "Dirección", slugHint: "Minúsculas, números y guiones. No se puede cambiar después.", project: "Cliente", none: agree("Ninguno", "Ninguna"), from: "Cómo llegan las versiones", upload: "Se suben aquí", github: "De un repositorio de GitHub", repository: "Dirección del repositorio", unreadClients: "No se han podido leer los clientes. Si la creas ahora, se queda sin cliente.", save: "Crear web",
    missing: { name: "Escribe el nombre.", slug: "Escribe la dirección: minúsculas, números y guiones.", repository: "Escribe la dirección entera: https://github.com/empresa/repositorio" }, exists: "Ya hay una web con esa dirección. Elige otra.", invalid: "La dirección no vale. Prueba con otra.", public: "Sus versiones las podrá ver cualquiera que tenga el enlace. El cliente solo limita quién ve la web en esta lista." },
  key: { title: "Clave de publicación", about: (name) => `Con ella un programa sube versiones de ${name} sin que entre nadie.`, make: "Generar clave", makeAbout: "La anterior deja de valer.", revoke: "Anular la clave", revokeAbout: "La clave deja de servir para subir versiones. Se conservan las que ya hay.", once: "Cópiala ahora: solo se enseña una vez. No la pongas en el repositorio.", value: "Clave", show: "Mostrar", hide: "Ocultar", copy: "Copiar", done: "Ya la he guardado" },
  did: { notSaved: "No se guardó", aprobada: "Aprobada", descartada: "Descartada", create: "Web creada", upload: "Versión subida", exists: "Ya hay una versión con ese nombre", revoke: "Clave anulada", copy: "Copiado", link: "Enlace copiado", notCopied: "No se ha podido copiar. El enlace es", saved: "Permisos guardados" },
  problems: { gone: agree("Ya no está, o no es de un cliente en el que estés.", "Ya no está, o no es de un cliente en la que estés."), big: "Pasa del tamaño permitido.", invalid: "Hay un dato que no vale. No se ha guardado nada." },
  rules: { title: "Permisos y espacio", about: "Solo la persona propietaria puede modificar estos permisos.", who: "Quién", acts: { read: "Ver", create: "Añadir", publish: "Subir", decide: "Decidir" }, long: { read: "ver las webs", create: "añadir webs", publish: "subir versiones", decide: "decidir" }, everybody: "Todo el equipo", plane: "Quien administra Plane", add: "Añadir a una persona", choose: "Elige", person: (id) => `Persona ${id.slice(-8)}`,
    used: (used, warning) => `${used} ocupados. Avisa al pasar de ${warning}. No se borra ninguna versión.`, over: (used, warning) => `Ocupa ${used} y el aviso está en ${warning}. No se borra ninguna versión.`, warning: "Avisar al superar (GB)", comment: "Por qué lo cambias", save: "Guardar permisos",
    missing: { comment: "Escribe por qué lo cambias.", warning: "Escribe una cantidad mayor que cero." }, changed: "Alguien lo ha cambiado antes. Esto es lo que hay ahora, con lo tuyo encima. Revísalo y guarda otra vez.", unread: "Alguien lo ha cambiado antes y no se ha podido leer cómo está ahora. Lo que has escrito sigue aquí.",
    earlier: "El cambio anterior no se ha guardado.", earlierUnknown: "No sabemos si el cambio anterior se ha guardado. Mira el historial de abajo.", keys: "Al cambiar quién sube versiones se anulan todas las claves de publicación.",
    history: "Cambios", none: "Todavía no hay cambios.", events: { settings_changed: "cambió los permisos", web_created: "añadió una web", publish_token_rotated: "generó una clave", publish_token_revoked: "anuló una clave" }, other: "hizo un cambio", detail: "Qué cambió", on: (who, what) => `${who} puede ${what}`, off: (who, what) => `${who} ya no puede ${what}`, moved: (from, to) => `El aviso pasó de ${from} a ${to}` },
  noAdmin: ["Solo la persona propietaria puede cambiar los permisos de Webs."],
  saving: "Guardando…", getHistory: "No se han podido leer los comentarios.", failedStorage: "No se ha podido consultar el espacio ocupado.",
  path: "Página",
  invalidId: "Escribe el identificador de la persona entero.", id: "Identificador de la persona", add: "Añadir", other: "Otra persona",
  noRoles: "No se han podido leer los puestos.", noPeople: "No se han podido leer los nombres del equipo.", details: "Antes y después", before: "Antes", after: "Después",
  comparison: (name, label) => `${name} · ${label}`,
  keyCopy: "No se ha podido copiar. Muestra la clave y cópiala del campo.", notice: "No subas datos privados ni claves.",
  noSync: "El repositorio identifica el origen. Las versiones se suben a mano o desde un programa.",
  titleOf: (name) => [name, "Webs", "OikSys"].filter(Boolean).join(" · "),
});
