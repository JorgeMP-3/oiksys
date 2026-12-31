export const es = {
  description: "Usa tu propia cuenta del ordenador y la red privada de tu empresa. Al instalar, confirma tu nombre en el navegador. Antes de desinstalar, corta la conexión en Mi perfil → Tu agente.",
  instructions: "Para «¿Qué tengo hoy?» consulta my_home. Antes de trabajar, comprueba la cuenta con whoami. Si no hay conexión, comunica el motivo y los pasos para volver a conectar. No repitas la petición.",
  continue: "Continuar en el portal de tu empresa",
  connected: name => `Claude ya está conectado como «${name}». Si no eres tú, cierra Claude y avisa a quien administra el portal. Si eres tú, puedes cerrar esta página. Para preguntar «¿Qué tengo hoy?», permite que Claude lea Inicio en Mi perfil → Tu agente.`,
  pending: "Falta tu permiso. Comprueba tu nombre y que el acceso va a este dispositivo. Pulsa Conectar en el navegador. Si has cerrado la página, cierra Claude por completo y vuelve a abrirlo.",
  cancelled: "No se terminó la conexión. Para intentarlo de nuevo, cierra Claude por completo y vuelve a abrirlo.",
  ended: "Se ha terminado el acceso de Claude. Para volver a conectar, cierra Claude por completo, ábrelo y confirma tu cuenta en el navegador.",
  network: "No se puede llegar a la empresa. Comprueba la red privada y vuelve a abrir Claude. Si sigue igual, avisa a quien administra el portal.",
  unavailable: "El portal no está disponible. Puede estar en mantenimiento. Espera unos minutos y vuelve a abrir Claude.",
  forbidden: "No tienes permiso para conectar el agente. Pide a quien administra el portal que revise tu acceso.",
  local: "No se ha podido guardar la conexión de forma privada. Cierra las demás ventanas de Claude y vuelve a abrirlo. Si sigue igual, pide ayuda a quien administra el equipo.",
  failed: "No se recibió una respuesta válida. Comprueba en el portal qué se llegó a hacer antes de repetir la petición.",
};
