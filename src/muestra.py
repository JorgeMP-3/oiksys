"""The invented agency, in one place. The drawing (pc.py) reads it, and so does the sample that Arthur loads: what is
tried is what was approved. Today is Wednesday 30 December 2026, 10:20. Everything here has something behind it in OikSys."""
AHORA = "2026-12-30T10:20"
PERSONAS = {
    "bea": {"nombre": "Bea Soto", "corto": "Bea", "puesto": "Equipo", "cara": "f-bea"},
    "nora": {"nombre": "Nora Vidal", "corto": "Nora", "puesto": "Equipo", "cara": "f-nora"},
    "luis": {"nombre": "Luis Pardo", "corto": "Luis", "puesto": "Equipo", "cara": "f-luis"},
    "marta": {"nombre": "Marta Roble", "corto": "Marta", "puesto": "Administrador", "cara": "f-marta"},
}
CLIENTES = {
    "lumbre": {"nombre": "Obrador Lumbre", "que_es": "Panadería con tres tiendas", "color": "#b23c14", "logo": "l-lumbre", "contactos": [
        {"nombre": "Inés Lumbre", "puesto": "La dueña", "telefono": "600 000 000", "correo": "ines@obradorlumbre.example"},
        {"nombre": "Pau Rey", "puesto": "La tienda de la calle Real", "telefono": "600 000 001", "correo": "pau@obradorlumbre.example"}]},
    "papel": {"nombre": "Librería Papel de Río", "que_es": "Librería de barrio", "color": "#1c4a86", "logo": "l-papel", "contactos": []},
    "brizal": {"nombre": "Cocinas Brizal", "que_es": "Cocinas a medida", "color": "#c23a26", "logo": "l-brizal", "contactos": []},
    "timon": {"nombre": "Autoescuela Timón", "que_es": "Autoescuela con dos centros", "color": "#0b6e52", "logo": "l-timon", "contactos": []},
    "plazuela": {"nombre": "Café de la Plazuela", "que_es": "Cafetería", "color": "#5a4636", "logo": None, "contactos": []},
}


def v(n, arte, quien, cuando, que=None, por=None, el=None, texto=""):
    d = {"n": n, "arte": arte, "quien": quien, "cuando": cuando, "decision": None}
    if que:
        d["decision"] = {"que": que, "quien": por, "cuando": el, "texto": texto}
    return d


PIEZAS = [
    {"id": "cartel-reyes", "cliente": "lumbre", "nombre": "Cartel de Reyes", "para": "2026-12-31", "versiones": [
        v(1, "p-cartel1", "nora", "2026-12-28T11:05", "cambios", "bea", "2026-12-28T16:20", "El precio, a 18 €. Y el roscón, más grande."),
        v(2, "p-cartel", "nora", "2026-12-30T10:00")]},
    {"id": "historia-inauguracion", "cliente": "brizal", "nombre": "Historia de la inauguración", "para": "2026-12-31", "versiones": [
        v(1, "p-inaugura", "nora", "2026-12-30T09:12")]},
    {"id": "horario-enero", "cliente": "timon", "nombre": "Horario de enero", "para": "2026-12-31", "versiones": [
        v(1, "p-horario", "nora", "2026-12-30T09:05")]},
    {"id": "historia-roscon", "cliente": "lumbre", "nombre": "Historia del roscón", "para": "2027-01-02", "versiones": [
        v(1, "p-boceto", "nora", "2026-12-30T09:20", "cambios", "bea", "2026-12-30T09:48", "Que se lea la fecha: hasta el 4 de enero.")]},
    {"id": "portada-web", "cliente": "lumbre", "nombre": "Portada de la web", "para": "2027-01-07", "versiones": [
        v(1, "p-web", "nora", "2026-12-21T12:30", "aprobar", "bea", "2026-12-22T10:10")]},
    {"id": "foto-horno", "cliente": "lumbre", "nombre": "El horno, a las seis", "para": "2027-01-02", "versiones": [
        v(1, "p-horno", "nora", "2026-12-28T13:00", "aprobar", "marta", "2026-12-28T17:40")]},
    {"id": "desayunos-enero", "cliente": "lumbre", "nombre": "Desayunos de enero", "para": "2027-01-08", "versiones": [
        v(1, "p-desayuno", "nora", "2026-12-29T12:15", "aprobar", "bea", "2026-12-29T18:05")]},
    {"id": "vinilo-escaparate", "cliente": "lumbre", "nombre": "Vinilo del escaparate", "para": "2026-12-19", "versiones": [
        v(1, "p-escaparate", "nora", "2026-12-16T11:00", "aprobar", "marta", "2026-12-17T09:30")]},
    {"id": "lista-precios", "cliente": "lumbre", "nombre": "Lista de precios", "para": "2026-12-12", "versiones": [
        v(1, "p-carta", "nora", "2026-12-10T16:45", "aprobar", "bea", "2026-12-11T09:15")]},
    {"id": "roscon-sin-azucar", "cliente": "lumbre", "nombre": "Roscón sin azúcar", "para": "2026-12-23", "versiones": [
        v(1, "p-sinazucar", "nora", "2026-12-21T17:00", "aprobar", "bea", "2026-12-22T10:12")]},
    {"id": "bolsa-papel", "cliente": "lumbre", "nombre": "Bolsa de papel", "para": "2026-12-04", "versiones": [
        v(1, "p-bolsa", "nora", "2026-12-02T10:30", "aprobar", "bea", "2026-12-03T12:00")]},
    {"id": "portada-brizal", "cliente": "brizal", "nombre": "Portada de la web", "para": "2027-01-09", "versiones": [
        v(1, "p-cocina", "nora", "2026-12-28T18:10", "aprobar", "bea", "2026-12-29T17:20")]},
    {"id": "invitacion-inauguracion", "cliente": "brizal", "nombre": "Invitación a la inauguración", "para": "2027-01-04", "versiones": [
        v(1, "p-invita", "nora", "2026-12-28T18:20", "aprobar", "bea", "2026-12-29T17:24")]},
    {"id": "cuentos-tarde", "cliente": "papel", "nombre": "Cuentos a media tarde", "para": "2027-01-05", "versiones": [
        v(1, "p-cuentos", "nora", "2026-12-29T13:40", "aprobar", "marta", "2026-12-30T09:30")]},
    {"id": "libro-lluvia", "cliente": "papel", "nombre": "Un libro para cada lluvia", "para": "2026-12-21", "versiones": [
        v(1, "p-lluvia", "nora", "2026-12-18T10:00", "aprobar", "bea", "2026-12-18T13:10")]},
    {"id": "lateral-autobus", "cliente": "timon", "nombre": "Lateral del autobús", "para": "2026-12-28", "versiones": [
        v(1, "p-bus", "nora", "2026-12-20T10:00", "aprobar", "marta", "2026-12-21T09:20")]},
    {"id": "la-ele", "cliente": "timon", "nombre": "La L se quita", "para": "2027-01-07", "versiones": [
        v(1, "p-ele", "nora", "2026-12-29T11:30", "aprobar", "bea", "2026-12-29T16:40")]},
]
CITAS = [
    {"dia": "2026-12-30", "hora": "12:30", "que": "Enseñar a Inés los carteles de enero", "cliente": "lumbre", "anota": "bea"},
    {"dia": "2026-12-30", "hora": "17:15", "que": "Repasar el presupuesto", "cliente": "brizal", "anota": "marta"},
    {"dia": "2027-01-08", "hora": "7:00", "que": "Fotos del obrador", "cliente": "lumbre", "anota": "nora"},
]
TAREAS = [  # de Plane
    {"que": "Factura de noviembre", "cliente": "papel", "dia": "2026-12-29", "quien": "bea"},
    {"que": "Pedir las fotos nuevas", "cliente": "papel", "dia": "2027-01-01", "quien": "bea"},
    {"que": "Pedir precio de las bolsas nuevas", "cliente": "lumbre", "dia": "2027-01-05", "quien": "bea"},
    {"que": "Subir a la web la lista de precios", "cliente": "lumbre", "dia": "2027-01-07", "quien": "nora"},
    {"que": "Anuncio de los desayunos", "cliente": "lumbre", "dia": "2027-01-08", "quien": "luis"},
]
# Each one has a title, its words, who wrote it, and who confirmed it and when. Who of the client said it goes in the words.
SABEMOS = {"lumbre": [
    {"titulo": "Encargos de roscón", "texto": "Se cierran el 4 de enero a las 20:00. Nos lo dijo Inés.", "escribe": "nora", "confirma": "bea", "dia": "2026-12-28"},
    {"titulo": "Sin azúcar", "texto": "El roscón sin azúcar se hace por encargo, y solo en la calle Real.", "escribe": "bea", "confirma": "marta", "dia": "2026-12-09"},
    {"titulo": "Fotos", "texto": "Solo hechas en el obrador, nunca de archivo.", "escribe": "bea", "confirma": "nora", "dia": "2026-12-12"},
    {"titulo": "Cuándo llamar", "texto": "Después de las diez, cuando ya ha salido el pan.", "escribe": "nora", "confirma": "bea", "dia": "2026-12-02"},
    {"titulo": "Horario de fiestas", "texto": "Abren el 1 y el 6 de enero, de 8 a 14 h. Nos lo dijo Pau.", "escribe": "luis", "confirma": "bea", "dia": "2026-12-21"},
    {"titulo": "Colores", "texto": "En los carteles, fondo crema y letras en rojo oscuro.", "escribe": "nora", "confirma": "marta", "dia": "2026-12-03"},
]}
PREGUNTA = {"de": "luis", "cliente": "lumbre", "cuando": "2026-12-30T09:55", "texto": "¿Hasta cuándo se puede encargar el roscón?",
            "respuesta": "Hasta el 4 de enero a las 20:00.", "sale_de": 0}
PROPUESTA = {"tarea": "Pedir las fotos nuevas", "cliente": "papel", "de": "2027-01-01", "a": "2027-01-04", "por": "El viernes es fiesta y la librería cierra."}
