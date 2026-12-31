"""What the team of «Agencia Tejado» has written about its own office, the last first. Everything is invented.
OikSys keeps it in a client called exactly «La oficina», and only the name says that it is not one (oiksys-proposed-texts-v1.md)."""
import arte

LOGO, NOMBRE, FRASE = "c-tejado", "La oficina", "Cómo hacemos las cosas aquí"
arte.sym(LOGO, "0 0 64 64", '<rect width="64" height="64" fill="#b4412c"/><path d="M8 33L32 13l24 20" fill="none" stroke="#fff" stroke-width="7"/><path d="M18 37v13h28V37" fill="none" stroke="#fff" stroke-width="5"/>')


def s(titulo, texto, escribe, confirma, dia): return {"titulo": titulo, "texto": texto, "escribe": escribe, "confirma": confirma, "dia": dia}


SABE = [
    s("Llega un paquete y su dueño no está", "Fírmalo tú, apúntale encima el día y déjalo en la estantería gris de la entrada.", "marta", "marta", "2026-12-29"),
    s("Cómo se piden las vacaciones", "Se las pides a Marta antes del día 20 del mes anterior. Para irte en agosto, antes del 20 de julio.", "luis", "marta", "2026-12-22"),
    s("La impresora grande se para", "Abre la tapa de la izquierda, tira de la palanca verde y vuelve a cerrar. Si se para otra vez, apágala un minuto entero.", "nora", "nora", "2026-12-18"),
    s("Cómo se reserva la furgoneta", "Te apuntas en la libreta de la entrada, con la hora a la que vuelves. Déjala con medio depósito.", "luis", "bea", "2026-12-16"),
    s("Dónde está la segunda llave del almacén", "En el cajón de debajo del botiquín. Cuando acabes, déjala otra vez ahí.", "nora", "marta", "2026-12-14"),
    s("Cómo se pide material", "A Papelería Cuartilla, por correo y con tu nombre. Si sale antes del lunes a las 12:00, llega el jueves.", "marta", "marta", "2026-12-11"),
    s("Se rompe la máquina de café", "Llama al teléfono que pone en el lateral. Antes de las 11:00, vienen ese mismo día.", "bea", "bea", "2026-12-09"),
    s("Dónde aparca una visita", "En la plaza 14. Que avise al llegar y le abrimos la barrera.", "nora", "nora", "2026-12-03"),
    s("Qué llevar a una primera visita", "El muestrario de papeles, dos tarjetas y el cargador del portátil.", "luis", "bea", "2026-12-02"),
    s("Trabajar desde casa", "Los miércoles y los viernes. Díselo al equipo el día antes.", "marta", "marta", "2026-12-01"),
    s("Quién cierra por la noche", "El último que sale: persianas, calefacción y la luz del pasillo.", "bea", "luis", "2026-11-24"),
    s("Te pones malo", "Llama a Marta antes de las 9:30. El papel del médico, cuando vuelvas.", "marta", "marta", "2026-11-18"),
]
CITAS = [("4 ene", "Reunión de todos, a las 9:30"), ("7 ene", "Viene el técnico del plotter, a las 11:00")]
PREGUNTA = {"de": "Nuria Vega", "corto": "Nuria", "texto": "¿Cómo se usa el plotter?", "titulo": "Cómo se usa el plotter", "cuando": "Hace 5 minutos"}
