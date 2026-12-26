// Short descriptions in Todo. The description of a module or tool comes from its installation.
export const tasksBlock = "Pendientes";

import { catalogue } from "../public/_frame/v1/client-words.js";

/** What a page of several parts is for whoever has only that one. */
export const partsOf = { studio: { paid: "Las piezas listas para publicar." }, results: { results: "Las cifras del CRM.", paid: "Cifras, alertas y ofertas de los anuncios." } };

export default catalogue({
  home: "Tus tareas y avisos.",
  clients: "Tus clientes y sus pendientes.",
  plan: "Las campañas del mes.",
  studio: "Revisa, aprueba y publica.",
  results: "Cifras, alertas y ofertas.",
  webs: "Sitios y publicaciones.",
  administration: "Personas y permisos.",
  plane: "Proyectos del equipo.",
  correo: "Tu correo en Claude y ChatGPT, con tus reglas.",
  vault: "Las contraseñas del equipo.",
  guias: "Guías y novedades.",
  incidencias: "Cuenta qué ha fallado.",
  company: "Marca, palabras y puestos.",
  perfil: "Tu cuenta y preferencias.",
});
