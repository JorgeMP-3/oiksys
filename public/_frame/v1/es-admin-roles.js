import { agree, clientText, invited } from "./client-words.js";

const count = n => ["Ninguna", "Una", "Dos", "Tres", "Cuatro", "Cinco", "Seis", "Siete", "Ocho", "Nueve", "Diez"][n] ?? String(n);
export default {
  ofRole: (n, role) => count(n) + (n < 2 ? " persona tiene" : " personas tienen") + " el puesto de " + role,
  opens: (n, apps, all) => {
    if (n === null) return apps ? "Abre" : "Sin aplicaciones";
    const what = !n ? clientText("No ve ningún cliente") : n === 1 ? clientText("Ve un cliente")
      : (all ? agree("Ve los ", "Ve las ") : "Ve ") + count(n).toLowerCase() + clientText(" clientes");
    return what + (apps ? " y abre" : "");
  },
  administrates: "Administra", adminNote: "Invita, da permisos y quita accesos",
  ownerNote: "Los propietarios administran siempre.",
  second: "Segundo factor al entrar", secondNote: "Un código o una llave, además de la contraseña", required: "Siempre, para quien administra",
  outside: "De fuera", noRole: "Sin puesto, cada uno ve solo lo suyo", enter: "Pueden entrar",
  guestPlane: "Solo cambia su entrada en OikSys. Su cuenta de Plane sigue igual.",
  guestNote: invited("Clientes y proveedores, con su cuenta de OikSys", "Personas invitadas, con su cuenta de OikSys"),
  others: "Otros ajustes", see: "Ver lo que da", change: "Cambiar lo que da", soon: "Más adelante",
};
