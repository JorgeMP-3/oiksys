// Short descriptions in Todo. The description of a module or tool comes from its installation.
import { agree, catalogue } from "../public/_frame/v1/client-words.js";

/** The block of a client with the to-dos of OikSys, in a company without a task manager. */
export const tasksBlock = "Pendientes";
/** What a page of several parts is for whoever has only that one. */
export const partsOf = { studio: { paid: "Las piezas listas para publicar." } };

export default catalogue({
  home: "Lo que te toca hacer y lo que ha llegado.",
  clients: agree("Tus clientes y el trabajo de cada uno.", "Tus clientes y el trabajo de cada una."),
  studio: "Revisa, aprueba y publica.",
  plane: "Proyectos, tareas y conversaciones del equipo.",
  correo: "Tu correo en Claude y ChatGPT, con tus reglas.",
  vault: "Las contraseñas del equipo.",
  guias: "Guías y novedades.",
  incidencias: "Cuenta qué ha fallado.",
  perfil: "Tu cuenta, aspecto y preferencias.",
});
