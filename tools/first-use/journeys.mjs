// A stage lists the input since the last picture and the visible evidence to wait for.
// A third coordinate scrolls the list under the pointer. "=" types in the focused field.
const shot = (name, steps, ...text) => ({ name, steps, text });
const begin = (...text) => shot("start", [], ...text);
const route = (id, role, phone, desktop) => ({ id, role, phone, desktop });
const correction = "=Cambiar el precio a 249 €.";
const problem = "=No abre Anuncios desde la ficha del hotel";
const shelf = "Confirmar el ancho del estante";
const oak = "Pedir el listón de roble";
const vaccine = "¿Podemos cambiar la hora de la vacuna?";
const weight = "Anotar el peso de Nube en su ficha";

export const journeys = {
  example: [
    route("a1", "admin", [
      begin("Decidir con Cuentas"),
      shot("why", [[145, 274]], "Cada lead cuesta el doble"),
      shot("people", [[351, 814]], "Asignar a Ana"),
      shot("client", [[367, 489], [181, 188]], "Cendal, vídeo corto"),
      shot("pieces", [[139, 533, 595]], "Banner de la revisión"),
      shot("file", [[134, 609, 580]], "Nada pendiente"),
    ], [
      begin("Decidir con Cuentas"),
      shot("why", [[369, 200]], "Cada lead cuesta el doble"),
      shot("people", [[954, 266]], "Asignar a Ana"),
      shot("client", [[821, 408], [940, 317]], "Cendal, vídeo corto"),
      shot("pieces", [[816, 552, 570]], "Banner de la revisión"),
      shot("file", [[881, 565, 465]], "Nada pendiente"),
    ]),
    route("a2", "paid", [
      begin("Oferta de la habitación Albor"),
      shot("ads", [[336, 650]], "Albor, imagen con precio", "Albor, carrusel"),
      shot("tap", [[85, 244]], "Albor, imagen con precio"),
      shot("hotel", [[101, 813]], "Los demás anuncios"),
      shot("end", [[357, 201]], "no está instalada"),
    ], [
      begin("Oferta de la habitación Albor"),
      shot("ads", [[1298, 406]], "Albor, imagen con precio", "Albor, carrusel"),
      shot("hotel", [[815, 259]], "Los demás anuncios"),
      shot("end", [[1320, 238]], "no está instalada"),
    ]),
    route("a4", "paid", [
      begin("Oferta de la habitación Albor"),
      shot("menu", [[354, 813]], "Contar un problema"),
      shot("form", [[91, 756]], "Qué ha pasado"),
      shot("where", [problem, [358, 436], "a", "Enter"], "Dónde"),
      shot("sent", [[333, 25]], "Contado"),
      shot("check", ["reload"], problem.slice(1)),
    ], [
      begin("Oferta de la habitación Albor"),
      shot("menu", [[88, 638]], "Contar un problema"),
      shot("form", [[743, 319]], "Qué ha pasado"),
      shot("where", [problem, [854, 520], "a", "Enter"], "Dónde"),
      shot("sent", [[827, 577]], "Contado"),
      shot("check", ["reload"], problem.slice(1)),
    ]),
    route("a3", "paid", [
      begin("Carrusel Escapada Salina"),
      shot("price", [[338, 277]], "El precio de la escapada"),
      shot("form", [[160, 810], correction], "Qué hay que cambiar"),
      shot("sent", [[316, 280]], "Cambios pedidos"),
      shot("check", ["reload"], "Vídeo de Elena"),
    ], [
      begin("Carrusel Escapada Salina"),
      shot("price", [[1294, 198]], "El precio de la escapada"),
      shot("form", [[890, 381], correction], "Qué hay que cambiar"),
      shot("sent", [[1280, 566]], "Cambios pedidos"),
      shot("check", ["reload"], "Vídeo de Elena"),
    ]),
    route("a5", "management", [
      begin("Vídeo de Elena"),
      shot("hotel", [[195, 817]], "Va mejor"),
      shot("comparison", [[200, 184]], "Cambiar de cliente"),
      shot("optician", [[65, 730]], "48 leads menos", "241", "276"),
    ], [
      begin("Vídeo de Elena"),
      shot("hotel", [[86, 193]], "Va mejor"),
      shot("optician", [[289, 269]], "48 leads menos", "241", "276"),
    ]),
    route("a6", "admin", [
      begin("Decidir con Cuentas"),
      shot("menu", [[348, 811]], "Menú completo"),
      shot("more", [[229, 660, 600]], "Personas y permisos"),
      shot("people", [[100, 302]], "Desactivada en Plane"),
      shot("filter", [[116, 228], "=Cuentas"], "Nadie se llama"),
      shot("roles", [[144, 171]], "Agile Coach"),
      shot("accounts", [[67, 527]], "Bea Ejemplo"),
      shot("person", [[174, 163]], "Cuenta desactivada", "Entra con su cuenta"),
    ], [
      begin("Decidir con Cuentas"),
      shot("people", [[121, 674]], "Desactivada en Plane"),
      shot("filter", [[361, 167], "=Cuentas"], "Nadie se llama"),
      shot("roles", [[375, 116]], "Agile Coach"),
      shot("accounts", [[272, 394]], "Bea Ejemplo"),
      shot("person", [[722, 314]], "Cuenta desactivada", "Entra con su cuenta"),
    ]),
    route("a7", "admin", [
      begin("Decidir con Cuentas"),
      shot("why", [[127, 276]], "Cada lead cuesta el doble"),
      shot("people", [[349, 808]], "Asignar a Bea"),
      shot("sent", [[121, 751]], "Se lo has pasado a Bea"),
    ], [
      begin("Decidir con Cuentas"),
      shot("why", [[369, 200]], "Cada lead cuesta el doble"),
      shot("people", [[954, 266]], "Asignar a Bea"),
      shot("sent", [[1027, 432]], "Se lo has pasado a Bea"),
    ]),
    route("a7-receipt", "accounts", [
      begin("Decidir con Cuentas"),
      shot("check", [[137, 275]], "Bea Ejemplo", "Cada lead cuesta el doble"),
    ], [
      begin("Decidir con Cuentas"),
      shot("check", [[459, 206]], "Bea Ejemplo", "Cada lead cuesta el doble"),
    ]),
  ],
  workshop: [
    route("t1", "carpentry", [
      begin(oak),
      shot("detail", [[123, 263]], "Doce metros"),
      shot("client", [[183, 157]], oak, "Se abre igual"),
    ], [
      begin(oak),
      shot("detail", [[375, 199]], "Doce metros"),
      shot("client", [[929, 315]], oak, "Se abre igual"),
    ]),
    route("t3", "carpentry", [
      begin(oak),
      shot("cuts", [[244, 819]], "Escribe el largo"),
      shot("first", [[64, 271], "=135", [144, 266], "=8", [82, 330]], "10,8 m"),
      shot("order", ["=60", [167, 326], "=2"], "12 m", "Lista guardada"),
      shot("check", ["reload"], "12 m"),
    ], [
      begin(oak),
      shot("cuts", [[82, 191]], "Escribe el largo"),
      shot("first", [[349, 242], "=135", [796, 239], "=8", [317, 301]], "10,8 m"),
      shot("order", ["=60", [710, 295], "=2"], "12 m", "Lista guardada"),
      shot("check", ["reload"], "12 m"),
    ]),
    route("t2", "admin", [
      begin("Llamar al proveedor"),
      shot("form", [[351, 125]], "Qué hay que hacer"),
      shot("assigned", ["=" + shelf, [283, 231], "l", "Enter", [325, 316], "m", "Enter"], "Quién lo hace"),
      shot("sent", [[300, 29]], "Se lo has pasado a Mateo"),
    ], [
      begin("Llamar al proveedor"),
      shot("form", [[1269, 69]], "Qué hay que hacer"),
      shot("assigned", ["=" + shelf, [1172, 324], "l", "Enter", [1201, 397], "m", "Enter"], "Quién lo hace"),
      shot("sent", [[1271, 450]], "Se lo has pasado a Mateo"),
    ]),
    route("t4", "carpentry", [
      begin(shelf),
      shot("done", [[336, 386]], "Deshacer"),
      shot("history", [[47, 335]], shelf, "Reabrir"),
      shot("check", ["reload", [47, 335]], shelf, "Reabrir"),
    ], [
      begin(shelf),
      shot("done", [[1292, 284]], "Deshacer"),
      shot("history", [[278, 248]], shelf, "Reabrir"),
      shot("check", ["reload", [278, 248]], shelf, "Reabrir"),
    ]),
  ],
  clinic: [
    route("c3", "vet", [
      begin(weight),
      shot("detail", [[128, 590]], "Lara Fresno"),
      shot("file", [[196, 154]], "Última cita"),
      shot("actions", [[358, 81]], "Copiar enlace"),
      shot("visit", [[366, 703], [359, 148]], "Comprobar el desgaste"),
      shot("return", [[213, 462]], "Última cita"),
    ], [
      begin(weight),
      shot("detail", [[408, 405]], "Lara Fresno"),
      shot("file", [[912, 313]], "Última cita"),
      shot("actions", [[1302, 130]], "Copiar enlace"),
      shot("visit", ["Escape", [1324, 191]], "Comprobar el desgaste"),
      shot("return", [[401, 410]], "Última cita"),
    ]),
    route("c4", "assistant", [
      begin("Nube llega"),
      shot("schedule", [[324, 536]], "Coneja"),
      shot("room", [[85, 566]], "Reservar la sala tranquila"),
    ], [
      begin("Nube llega"),
      shot("schedule", [[1291, 361]], "Coneja"),
      shot("room", [[371, 449]], "Reservar la sala tranquila"),
    ]),
    route("c1", "reception", [
      begin("Enviar la factura"),
      shot("notices", [[120, 174]], "Ya hemos encontrado"),
      shot("message", [[32, 176], [183, 671, 488]], vaccine),
      shot("choose", [[332, 481]], "De qué paciente"),
      shot("sent", [[24, 486], [165, 806]], "Clasificada en Kira"),
      shot("patients", [[247, 812]], "Kira"),
      shot("file", [[66, 309]], "Sin contestar"),
      shot("read", [[359, 651]], "Llevaré la cartilla"),
    ], [
      begin(vaccine),
      shot("choose", [[1292, 523]], "De qué paciente"),
      shot("sent", [[776, 580], [805, 261]], "Clasificada en Kira"),
      shot("patients", [[85, 191]], "Kira"),
      shot("file", [[291, 206]], "Sin contestar"),
      shot("read", [[1335, 655]], "Llevaré la cartilla"),
    ]),
    route("c2", "reception", [
      begin("Tobi llega"),
      shot("arrived", [[321, 472]], "Tobi ha llegado"),
      shot("check", [[46, 813]], "Deshacer", "Tobi"),
    ], [
      begin("Tobi llega"),
      shot("arrived", [[1296, 324]], "Tobi ha llegado"),
      shot("check", [[66, 116]], "Deshacer", "Tobi"),
    ]),
    route("c5", "vet", [
      begin("Nube llega"),
      shot("seen", [[142, 817]], "Tobi", "Ha llegado"),
    ], [
      begin("Nube llega"),
      shot("seen", [[63, 156]], "Tobi", "Ha llegado"),
    ]),
  ],
};
