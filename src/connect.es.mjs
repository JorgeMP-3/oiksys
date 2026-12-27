// Texts of the guides to connect an assistant (render-frame-connect.mjs), in Spanish.
import { clientText } from "../public/_frame/v1/client-words.js";

export default {
  steps: {
    claude: (name, url, after) => `<ol>
  <li>En <b>claude.ai</b>, abre <b>Customize → Connectors</b> (Personalizar → Conectores).</li>
  <li>Pulsa <b>+ Add → Add custom connector</b>. Si tu organización ya lo ofrece, elígelo y pulsa <b>Connect</b>.</li>
  <li>Nombre: <code>${name}</code>. URL: ${url}. Pulsa <b>Continue</b> y revisa la autenticación.</li>
  <li>Termina de añadirlo y pulsa <b>Connect</b>. ${after}</li>
</ol>
<p>En Team y Enterprise debe estar habilitado antes por una persona con permisos para gestionar conectores. Después, cada persona conecta su propia cuenta.</p>
<p>Ruta contrastada con la <a href="https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp" rel="noopener">ayuda de Claude</a>, consultada el 23 oct 2026. Aún no se han probado con una cuenta real.</p>`,
    registration: " Si pregunta por el registro del cliente, elige el automático (DCR).",
    chatgpt: (name, url, registration, after, help) => `<ol>
  <li>En <b>chatgpt.com</b>, en la web, abre <b>Plugins</b>, pulsa <b>+</b> y elige <b>Add custom MCP server</b>.</li>
  <li>Nombre: <code>${name}</code>. En <b>Connection → Server URL</b>, la URL: ${url}.</li>
  <li>Autenticación: <b>OAuth</b>.${registration}</li>
  <li>Lee el aviso de riesgo, marca <b>I understand and want to continue</b> y pulsa <b>Create as a plugin</b>.</li>
  <li>Instala el plugin. ${after} Para usarlo, escribe <b>@</b> en el chat y elígelo.</li>
</ol>
<p>Se configura desde ChatGPT en la web. Añadir y usar el conector depende de los permisos y restricciones del espacio de trabajo. Si no ves la opción, avisa a quien administra {marca}.</p>
<p>Pasos sacados de la <a href="${help}" rel="noopener">documentación de OpenAI</a>, consultada el 23 oct 2026. Aún no se han probado con una cuenta real.</p>`,
  },
  hub: {
    title: "Conecta tu asistente con {company}.",
    lede: "Claude y ChatGPT pueden trabajar con Plane, con tu correo y con los datos de ClickUp durante la migración a través de tres conectores. Cada uno se añade una vez, con tu cuenta, y tú eliges qué puede hacer.",
    plane: {
      title: "MCP de {marca}",
      text: "Tu asistente consulta y crea tareas en Plane y accede a las herramientas conectadas según tus permisos.",
      address: "Una dirección para todo el equipo",
      account: "Entras con tu cuenta de Plane",
      permissions: "Eliges los permisos por áreas",
    },
    mail: {
      title: "Correo para agentes",
      text: "Tu asistente busca y lee tu correo y escribe a las personas que tú permitas.",
      address: "Una dirección por buzón",
      host: host => `Lo preparas tú en ${host}`,
      sending: "El envío empieza apagado",
    },
    clickup: {
      title: "ClickUp (origen temporal)",
      text: "Tu asistente consulta los datos de ClickUp durante la migración.",
      connector: "El conector oficial de ClickUp",
      account: "Entras con tu cuenta de ClickUp",
      readOnly: "Solo para consultar",
    },
    know: {
      title: "Lo que conviene saber",
      noKey: "Ninguno te pide una clave para pegar en el chat. Entras en la web de cada servicio y apruebas el acceso.",
      enabled: "En los planes Team y Enterprise de Claude o ChatGPT, un administrador tiene que habilitar antes los conectores personalizados.",
      onYourBehalf: "El asistente actúa en tu nombre: ve lo mismo que tú, o menos si se lo limitas.",
      withdraw: "Puedes retirar el acceso cuando quieras, sin borrar nada de Plane, de tu correo ni de ClickUp.",
    },
  },
  plane: {
    after: "Se abre Plane: entra con tu cuenta y aprueba los permisos.",
    crumb: "MCP de {marca}",
    title: "Plane, dentro de Claude y ChatGPT.",
    lede: "Con el MCP de {marca}, tu asistente trabaja en Plane con tu cuenta y solo con los permisos que tú apruebes. Esta es la dirección que vas a necesitar:",
    happens: {
      title: "Qué pasa al conectar",
      text: `<ol class="ok-prose">
<li>Tu asistente abre Plane en el navegador. Entra con tu cuenta.</li>
<li>Revisa qué permisos se conceden al asistente y autoriza solo lo que necesites.</li>
<li>Plane crea un acceso a tu nombre, llamado «MCP · <i>nombre del asistente</i>», que dura 90 días.</li>
<li>Para cortarlo, revoca ese acceso desde tus ajustes de Plane.</li>
</ol>`,
    },
    developers: {
      title: "Para quien programa",
      text: url => `<div class="ok-prose">
<p>Claude Code:</p>
<pre><code>claude mcp add --transport http plane ${url}</code></pre>
<p>Después, dentro de Claude Code, escribe <code>/mcp</code>, elige <code>plane</code> y entra.</p>
<p>Codex:</p>
<pre><code>codex mcp add plane --url ${url}
codex mcp login plane</code></pre>
</div>`,
    },
  },
  stepByStep: "Paso a paso",
  once: "Añádelo una vez. Elige tu asistente.",
  mail: {
    yourUrl: mail => `<code>${mail}/mcp/…</code> (la tuya, la que copiaste)`,
    after: "Entra con el código que te llega al correo, comprueba que es tu buzón y pulsa <b>Autorizar</b>.",
    crumb: "Correo para agentes",
    title: "Tu correo, en Claude y ChatGPT, con tus reglas.",
    lede: host => `Lo preparas tú en ${host}: conectas tu buzón, eliges qué puede leer el asistente y a quién puede escribir, y copias tu dirección de conector.`,
    open: (mail, host) => `<p><a class="ok-btn" href="${mail}">Abrir ${host}</a></p>`,
    prepareSteps: (mail, host) => `<article class="ok-card"><ol class="ok-prose">
<li>Abre <a href="${mail}">${host}</a> y escribe tu correo de la empresa. Te llega un código para entrar.</li>
<li><b>Conecta tu correo</b> con su contraseña. Solo se escribe en esa web, y se guarda cifrada. Nunca se la des al asistente.</li>
<li><b>Elige qué puede leer</b>: carpetas, remitentes que quieras ocultar, antigüedad y adjuntos.</li>
<li><b>Elige a quién puede escribir.</b> El envío empieza apagado; actívalo solo si lo necesitas.</li>
<li>Revisa la muestra de correos que verá tu asistente y <b>copia la dirección de tu conector</b>. Tiene esta forma: <code>${mail}/mcp/…</code></li>
</ol></article>`,
    first: "Paso 1",
    prepare: host => `Prepara tu buzón. En ${host}.`,
    guaranteed: {
      title: "Lo que está garantizado",
      own: "Solo puedes conectar tu propio correo. Los buzones compartidos los añade el administrador.",
      hidden: "Lo que ocultas no existe para el asistente: no aparece ni en búsquedas ni en recuentos.",
      signed: "Cada correo que envía va firmado con el nombre del agente, la tarea y «Enviado automáticamente desde tu buzón en tu nombre».",
      rules: "Puedes cambiar las reglas cuando quieras, sin volver a escribir la contraseña.",
    },
    second: "Paso 2",
    add: "Añádelo a tu asistente. Con tu dirección.",
    connector: "Correo",
    cut: {
      title: "Para cortar el acceso",
      text: host => `En la ficha de tu buzón, en ${host}:`,
      revoke: "<b>Revocar accesos de agentes</b>: los asistentes dejan de entrar y tendrán que pedir permiso otra vez. Tu buzón sigue conectado.",
      remove: "<b>Borrar conector y contraseña</b>: se borra todo, también la contraseña guardada.",
    },
  },
  clickup: {
    crumb: "ClickUp (origen temporal)",
    title: "Las campañas anteriores, a mano en tu asistente.",
    lede: "ClickUp es origen de datos durante la migración. El trabajo de diseño está en Plane. Conecta el conector oficial de ClickUp para consultar esos datos.",
    warning: `<div class="ok-alert is-warn"><p><b>Solo para consultar.</b> El conector de ClickUp también puede crear y editar tareas. Desactiva sus herramientas de escritura si tu plan lo permite y, si no, no le pidas que cree, mueva, comente ni cambie nada en ClickUp.</p></div>`,
    claude: url => `<ol class="ok-prose">
<li>En <b>claude.ai</b>, abre <b>Ajustes → Conectores</b>.</li>
<li>Busca <b>ClickUp</b>, el conector publicado por ClickUp, y pulsa <b>Conectar</b>.</li>
<li>Inicia sesión en ClickUp y autoriza el workspace <b>{company}</b>.</li>
<li>Si no aparece en la lista, usa <b>Añadir conector personalizado</b> con la URL <code>${url}</code>.</li>
<li>En los permisos del conector, <b>desactiva las herramientas de escritura</b> si tu plan lo permite.</li>
</ol>`,
    after: "Entra en ClickUp, elige el workspace <b>{company}</b> y autoriza. La misma regla: <b>solo consultar</b>.",
    know: {
      title: "Para tener en cuenta",
      enabled: "En los planes Team y Enterprise de Claude o ChatGPT, un administrador tiene que habilitar antes los conectores personalizados.",
      owners: "En ClickUp, solo los propietarios y administradores del workspace pueden configurar conectores. Si te sale un error de permisos, avisa a quien administra {marca}.",
      same: "Cada persona ve en ClickUp lo mismo que ya veía con su cuenta.",
    },
    bring: {
      title: soon => `Traer una campaña a Plane <span class="ok-badge">${soon}</span>`,
      text: `<div class="ok-prose">
<p>Pídeselo a tu agente con el conector de Plane: «importa desde ClickUp la tarea <i>URL de la tarea</i>». La creará como pieza en el proyecto ${clientText("del cliente")}, con sus pasos, comentarios y adjuntos. Se avisará cuando esté disponible.</p>
<p>Fuente: <a href="https://developer.clickup.com/docs/connect-an-ai-assistant-to-clickups-mcp-server-1" rel="noopener">ClickUp, «Connect an AI assistant to ClickUp's MCP server»</a>. Los nombres de los menús pueden variar un poco según la versión de cada aplicación.</p>
</div>`,
    },
  },
};
