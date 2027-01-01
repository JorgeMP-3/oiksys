// The same photo editor in Mi perfil and on the first day.
import { invited } from "./client-words.js";

export default {
  add: "Poner una foto", change: "Cambiar la foto", remove: "Mejor, mis iniciales", team: invited("Las ve el equipo. Un cliente, nunca.", "Las ve el equipo. Un invitado, nunca."),
  file: "Elige una foto", crop: "Encuadra la foto", x: "Izquierda y derecha", y: "Arriba y abajo", zoom: "Acercar", save: "Guardar la foto",
  bad: "No se ha podido abrir esa foto. Prueba con otra.", saving: "Guardando…", failed: "No se ha podido confirmar el cambio. Vuelve a mirar tu foto.",
  moved: "Tu foto ha cambiado en otra ventana. Vuelve a mirarla antes de cambiarla.", removing: "El equipo verá tus iniciales y tu foto se borrará.",
  removed: "Tu foto ya no está. El equipo ve tus iniciales.", stored: "Tu foto", none: "Ninguna foto",
};
