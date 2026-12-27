// Short descriptions in Todo. The description of a module or tool comes from its installation.
import { agree, catalogue } from "../public/_frame/v1/client-words.js";

export default catalogue({
  home: "Lo que te toca hacer y lo que ha llegado.",
  clients: agree("Tus clientes y el trabajo de cada uno.", "Tus clientes y el trabajo de cada una."),
  tray: "Tareas y avisos agrupados por sección.",
  plane: "Proyectos, tareas y conversaciones del equipo.",
  correo: "Tu correo en Claude y ChatGPT, con tus reglas.",
  vault: "Las contraseñas del equipo.",
  guias: "Guías y novedades.",
  onlyGuides: "Guías.",
  incidencias: "Cuenta qué ha fallado.",
  perfil: "Tu cuenta, aspecto y preferencias.",
});
