// The Spanish text of where a person wants their notices, and of linking their Telegram (oiksys.telegram.v1, sections 3 and 4).
export default {
  name: "Tus avisos", mail: "Correo", telegram: "Telegram", off: "Ninguno",
  mine: "Tu Telegram", loading: "Cargando…", unread: "No se ha podido mirar.", retry: "Reintentar", failed: "No se ha podido hacer.",
  link: "Enlazar", again: "Pedir otro código", unlink: "Desenlazar", open: "Abrir Telegram", put: "Poner el bot",
  not_ready: "La empresa aún no tiene su bot.", not_linked: "Sin enlazar.",
  first: "Enlaza primero tu Telegram. Después tus avisos te llegarán ahí.",
  how: (bot) => `Pulsa «Iniciar» allí, o escribe este código a @${bot} desde el móvil.`, until: (hour) => `Vale hasta las ${hour}.`,
  over: "Ese código ya no vale.", taken: "Ese Telegram ya está enlazado con otra persona.",
  blocked: "Has bloqueado el bot. Desbloquéalo en Telegram y enlaza otra vez.", meanwhile: "Mientras, tus avisos llegan por correo.", nowhere: "Ahora no te llega ningún aviso.",
  closed: "Telegram está apagado en la empresa.",
  done: "Enlazado.",
};
