// OikSys frame v1 · the Spanish text of the photo of a person, in Mi perfil (my-photo.js).
import { catalogue } from "./client-words.js";

export default catalogue({
  put: "Poner una foto", another: "Cambiar la foto", take: "Quitarla", about: "Así te ve el equipo.", without: "Sin foto, el equipo ve tus iniciales.", down: "No se ha podido leer tu foto.", busy: "Guardando…",
  did: { put: "Tu foto, puesta", take: "Tu foto, quitada" },
  problems: { type: "Eso no es una foto que se pueda abrir. Vale un JPG o un PNG.", heavy: "Esa foto no cabe. Prueba con otra.", down: "No se ha guardado. Vuelve a intentarlo.", unknown: "No se sabe si se ha guardado. Puedes volver a intentarlo." },
});
