// Short descriptions in Todo. The description of a module or tool comes from its installation.
import { agree, catalogue } from "../public/_frame/v1/client-words.js";

/** What a page of several parts is for whoever has only that one. */
export const partsOf = { results: { results: "Las cifras del CRM.", paid: "Cifras, alertas y ofertas de los anuncios." } };

export default catalogue({
  home: "Lo que te toca hacer y lo que ha llegado.",
  clients: agree("Tus clientes y el trabajo de cada uno.", "Tus clientes y el trabajo de cada una."),
  plan: "Las campañas del mes y lo que le falta a cada una.",
  results: "Cifras, alertas y ofertas.",
  tray: "Tareas y avisos agrupados por sección.",
  plane: "Proyectos, tareas y conversaciones del equipo.",
  correo: "Tu correo en Claude y ChatGPT, con tus reglas.",
  vault: "Las contraseñas del equipo.",
  guias: "Guías y novedades.",
  incidencias: "Cuenta qué ha fallado.",
  perfil: "Tu cuenta, aspecto y preferencias.",
});
