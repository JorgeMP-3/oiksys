// The Spanish text of the invented Slack (invented-slack.mjs): the page where a person says yes, and what is said in its channels. Everybody in it is invented.
export default {
  title: "Slack inventado", wrong: "Esta aplicación no se puede usar", wants: (app, space) => `${app} pide permiso para entrar en el espacio ${space}`, account: "Tu cuenta", can: "Podrá hacer esto, con tu cuenta:", yes: "Permitir", no: "Cancelar", space: "Agencia Tejado",
  scopes: { "channels:read": "Ver los canales públicos en los que estás", "groups:read": "Ver los canales privados en los que estás", "channels:history": "Leer los mensajes de esos canales públicos", "groups:history": "Leer los mensajes de esos canales privados",
    "chat:write": "Escribir mensajes con tu nombre", "search:read.public": "Buscar en todos los canales públicos", "users:read": "Ver a las personas del espacio", "users:read.email": "Ver las direcciones de correo de las personas del espacio" },
  sent: (app) => `*Enviado con* <@U0APP00001|${app}>`,
  topics: { bakery: "Cartel de Reyes y tarjetas.\nLo urgente, por teléfono.", team: "Solo para dirección", all: "Avisos para toda la agencia" },
};
