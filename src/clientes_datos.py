"""The other 26 clients of «Agencia Tejado», three archived ones, their logos and four pieces. Everything is invented.
Importing it registers the drawings in arte.S. The five clients of the sample come from muestra.py and are not touched."""
from arte import sym, app, S
import muestra as M

BIG = "font-family:Archivo;font-weight:860;font-stretch:116%;letter-spacing:-.045em"
NAR = "font-family:Archivo;font-weight:820;font-stretch:66%;letter-spacing:-.02em"


def logo(i, bg, body):
    sym("l-" + i, "0 0 64 64", f'<rect width="64" height="64" fill="{bg}"/>{body}')


# ---------------------------------------------------------------- logos
logo("almorta", "#2f6b2f", '<path d="M32 54V26" stroke="#e9f5d0" stroke-width="4" stroke-linecap="round"/><path d="M32 36C14 36 11 22 11 12c14 0 21 8 21 24z" fill="#b8dd6b"/><path d="M32 44c0-16 8-22 21-22 0 14-7 22-21 22z" fill="#e9f5d0"/>')
logo("malva", "#6d3f94", '<path d="M32 17c-5-6-19-6-19 8 0 9 4 12 6 20 1 6 2 9 5 9 4 0 3-15 8-15s4 15 8 15c3 0 4-3 5-9 2-8 6-11 6-20 0-14-14-14-19-8z" fill="#f6ecff"/><path d="M20 23c1-4 4-5 7-4" stroke="#b98be0" stroke-width="3.500" fill="none" stroke-linecap="round"/>')
logo("trasluz", "#b8420a", '<g fill="none" stroke="#fff0dc" stroke-width="4.500"><circle cx="19" cy="40" r="10"/><circle cx="45" cy="40" r="10"/><path d="M19 40l9-18h13l4 18M28 22l7 18H19M41 22l3-6h5" stroke-linecap="round" stroke-linejoin="round" stroke="#ffc861"/></g>')
logo("nevadilla", "#8a5a00", '<path d="M8 42L46 16c7 3 10 9 10 16v14H8z" fill="#ffd75e"/><path d="M8 42l48-8v12H8z" fill="#ffeaa3"/><circle cx="22" cy="42" r="3.500" fill="#8a5a00"/><circle cx="40" cy="40" r="4.500" fill="#8a5a00"/><circle cx="42" cy="26" r="3.500" fill="#c98f1c"/>')
logo("verbos", "#334e9e", '<path d="M9 13h46v29H33L20 54V42H9z" fill="#eaf0ff"/><text x="32" y="36" text-anchor="middle" font-size="21" fill="#334e9e" style="font-family:Archivo;font-weight:860;font-stretch:110%;letter-spacing:-.05em">13</text>')
logo("rizo", "#9c1c52", '<path d="M44 14C26 6 10 18 10 33s12 22 23 22 18-8 18-17-7-14-15-14-12 5-12 11 4 9 9 9" fill="none" stroke="#ffd6e6" stroke-width="6" stroke-linecap="round"/>')
logo("tuerca", "#37424c", '<path d="M32 8l21 12v24L32 56 11 44V20z" fill="#ffc53d"/><circle cx="32" cy="32" r="10.500" fill="#37424c"/><path d="M32 8l21 12-21 12-21-12z" fill="#ffe08a" opacity=".55"/><circle cx="32" cy="32" r="10.500" fill="#37424c"/>')
logo("miraluna", "#125a6e", '<g fill="none" stroke="#d6f3fb" stroke-width="5"><circle cx="19" cy="34" r="10"/><circle cx="45" cy="34" r="10"/><path d="M29 32q3-3 6 0"/></g><path d="M49 28a7 7 0 1 0 2 10 8 8 0 0 1-2-10z" fill="#ffd34d"/>')
logo("tallos", "#a3243f", '<path d="M26 58V34M40 58V30" stroke="#bfe3a8" stroke-width="4"/><g fill="#ffe3e8"><circle cx="26" cy="20" r="6"/><circle cx="18" cy="26" r="6"/><circle cx="34" cy="26" r="6"/><circle cx="21" cy="34" r="6"/><circle cx="31" cy="34" r="6"/></g><circle cx="26" cy="27" r="5" fill="#ffc53d"/><path d="M40 32c-8-6-6-16 0-20 6 4 8 14 0 20z" fill="#ff9db0"/>')
logo("bigotes", "#0a6a63", '<path d="M13 12l11 9h16l11-9v24c0 11-8 18-19 18s-19-7-19-18z" fill="#fff4e0"/><circle cx="24" cy="33" r="3" fill="#0a3b37"/><circle cx="40" cy="33" r="3" fill="#0a3b37"/><path d="M29 40h6l-3 4zM6 38l13 3M6 47l13-2M58 38l-13 3M58 47l-13-2" fill="#d9573f" stroke="#0a3b37" stroke-width="2" stroke-linecap="round"/>')
logo("polo", "#b01e5d", '<path d="M20 28h24L32 58z" fill="#e8a94f"/><path d="M24 36l12 10M40 36L28 46" stroke="#b77426" stroke-width="2"/><circle cx="32" cy="20" r="13" fill="#fff1f6"/><path d="M19 24c4 6 8 0 13 3s9-1 13-3v5H19z" fill="#ffc4da"/><circle cx="37" cy="10" r="4" fill="#7ad0ff"/>')
logo("brochazo", "#1a5fa8", '<rect x="9" y="11" width="38" height="17" rx="2" fill="#ffd34d"/><path d="M47 19h8v14H32v6" fill="none" stroke="#e7f1fb" stroke-width="4"/><rect x="27.500" y="38" width="9" height="19" rx="2" fill="#e7f1fb"/>')
logo("planta", "#22262b", '<path d="M18 32h28" stroke="#d9ff52" stroke-width="6"/><rect x="12" y="17" width="9" height="30" fill="#d9ff52"/><rect x="43" y="17" width="9" height="30" fill="#d9ff52"/><rect x="5" y="24" width="6" height="16" fill="#8fae22"/><rect x="53" y="24" width="6" height="16" fill="#8fae22"/>')
logo("corchea", "#53389e", '<path d="M24 46V15l25-5v31" fill="none" stroke="#ffe066" stroke-width="5"/><path d="M24 23l25-5" stroke="#ffe066" stroke-width="5"/><ellipse cx="18" cy="47" rx="8" ry="6.500" fill="#fff"/><ellipse cx="43" cy="42" rx="8" ry="6.500" fill="#fff"/>')

if "a-claves" not in S:
    app("claves", "#2b6e4f", '<circle cx="18" cy="24" r="7.500" fill="none" stroke="#fff" stroke-width="4"/><path d="M25.500 24H39M34 24v7M39 24v5" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none"/>')  # el mismo que en administracion.py

# ---------------------------------------------------------------- cuatro piezas
TOOTH = "M0-62c-19-23-73-23-73 31 0 34 15 46 23 77 4 23 8 34 19 34 15 0 11-57 31-57s16 57 31 57c11 0 15-11 19-34 8-31 23-43 23-77 0-54-54-54-73-31z"
sym("p-diente", "0 0 400 400", f'''<rect width="400" height="400" fill="#f3e6ff"/><circle cx="262" cy="172" r="150" fill="#d9bdf5"/><path d="M0 300h400v100H0z" fill="#6d3f94"/>
<g transform="translate(262 186) scale(1.480)"><path d="{TOOTH}" transform="translate(5 7)" fill="#8b5bb6" opacity=".45"/><path d="{TOOTH}" fill="#fff"/><path d="M-52-40c4-15 15-20 27-18" stroke="#d9bdf5" stroke-width="9" fill="none" stroke-linecap="round"/><circle cx="-22" cy="-8" r="6" fill="#3d1f57"/><circle cx="24" cy="-8" r="6" fill="#3d1f57"/><path d="M-20 10q22 24 44 0z" fill="#d9366f"/></g>
<g fill="#4b2370" style="{BIG}"><text x="24" y="78" font-size="58">Vuelve</text><text x="24" y="132" font-size="58">a morder</text></g><text x="24" y="352" font-size="31" fill="#fff" style="{BIG}">Implantes en un día</text><text x="24" y="381" font-size="18" fill="#e9d6fb" class="pt">Pide tu primera visita</text>''')
sym("p-gimnasio", "0 0 320 400", f'''<rect width="320" height="400" fill="#d9ff52"/><path d="M0 236L320 150v250H0z" fill="#22262b"/><g transform="translate(168 218) rotate(-15)"><rect x="-130" y="-9" width="260" height="18" fill="#b9bec6"/><rect x="-112" y="-66" width="30" height="132" rx="5" fill="#ff5a36"/><rect x="-78" y="-48" width="20" height="96" rx="4" fill="#fff"/><rect x="82" y="-66" width="30" height="132" rx="5" fill="#ff5a36"/><rect x="58" y="-48" width="20" height="96" rx="4" fill="#fff"/></g>
<g fill="#22262b" style="{BIG}"><text x="20" y="64" font-size="54">Enero</text><text x="20" y="112" font-size="54">pesa menos</text></g><g fill="#d9ff52" style="{BIG}"><text x="20" y="352" font-size="36">Dos meses por uno</text></g><text class="pt" x="20" y="380" font-size="18" fill="#fff">Gimnasio Planta Baja</text>'''.replace('font-size="54">pesa menos', 'font-size="40">pesa menos').replace('font-size="36">Dos', 'font-size="29">Dos'))
sym("p-queso", "0 0 480 360", f'''<rect width="480" height="360" fill="#fff3cf"/><path d="M0 250h480v110H0z" fill="#8a5a00"/><path d="M0 250h480v12H0z" fill="#6b4500"/><ellipse cx="330" cy="256" rx="142" ry="18" fill="#5b3a00" opacity=".4"/>
<path d="M196 214L392 96c44 12 70 44 74 84v70H196z" fill="#ffcf4a"/><path d="M196 214l270-40v76H196z" fill="#ffe594"/><g fill="#d99c1f"><circle cx="262" cy="228" r="13"/><circle cx="336" cy="214" r="19"/><circle cx="414" cy="224" r="15"/><circle cx="384" cy="134" r="12"/></g>
<g fill="#6b4500" style="{BIG}"><text x="26" y="72" font-size="48">Curado</text><text x="26" y="118" font-size="48">con calma</text></g><text class="pt" x="28" y="150" font-size="19" fill="#6b4500">Nueve meses en cueva</text><text x="28" y="320" font-size="28" fill="#ffe594" style="{BIG}">Quesos La Nevadilla</text>''')
sym("p-vivero", "0 0 640 400", f'''<rect width="640" height="400" fill="#dcefb8"/><path d="M0 330h640v70H0z" fill="#234f23"/><g><path d="M470 330V140" stroke="#234f23" stroke-width="10"/><path d="M470 250C380 250 356 180 356 112c78 0 114 50 114 138z" fill="#2f6b2f"/><path d="M470 210c0-92 46-132 124-132 0 84-42 132-124 132z" fill="#5d9c37"/><path d="M470 300c0-60 36-88 92-88 0 60-34 88-92 88z" fill="#8cc152"/><path d="M414 330h112l-12 56h-88z" fill="#c4552d"/><path d="M406 316h128v24H406z" fill="#dd6c3f"/></g>
<g fill="#1f4a1f" style="{BIG}"><text x="34" y="116" font-size="60">Planta algo</text><text x="34" y="174" font-size="60">que dure</text></g><rect x="34" y="206" width="188" height="46" fill="#1f4a1f"/><text x="52" y="236" font-size="20" fill="#fff" class="pt">Elige tu árbol</text><text x="34" y="374" font-size="20" fill="#dcefb8" class="pt">Viveros Almorta</text>''')

# ---------------------------------------------------------------- quiénes son. id: nombre, qué es, color, logo, con quién se habla (nombre, qué hace allí, teléfono)
T = lambda n: f"600 000 {n:03d}"
OTROS = {
    "almorta": ("Viveros Almorta", "Vivero de árboles y plantas", "#2f6b2f", 1, [("Jacinta Olmo", "La encargada", 10)]),
    "malva": ("Dentistas Malva Nueve", "Clínica dental", "#6d3f94", 1, [("Tomás Quiles", "El director", 11), ("Recepción", "De 9 a 20 h", 12)]),
    "trasluz": ("Bicis Trasluz", "Taller y tienda de bicicletas", "#b8420a", 1, [("Iker Lasa", "El dueño", 13)]),
    "nevadilla": ("Quesos La Nevadilla", "Quesería de montaña", "#8a5a00", 1, [("Inés Aranda", "Pedidos y tienda", 14)]),
    "planta": ("Gimnasio Planta Baja", "Gimnasio de barrio", "#22262b", 1, [("Rocío Mena", "La gerente", 15)]),
    "verbos": ("Academia Trece Verbos", "Academia de idiomas", "#334e9e", 1, [("Alma Pons", "La directora", 16)]),
    "rizo": ("Peluquería Rizo Largo", "Peluquería", "#9c1c52", 1, [("Carmela Ruz", "La dueña", 17)]),
    "tuerca": ("Ferretería Tuerca y Media", "Ferretería", "#37424c", 1, [("Blas Oter", "El dueño", 18)]),
    "miraluna": ("Óptica Miraluna", "Óptica", "#125a6e", 1, [("Nieves Cid", "La óptica", 19)]),
    "tallos": ("Floristería Dos Tallos", "Floristería", "#a3243f", 1, [("Lola Gredos", "La dueña", 20)]),
    "bigotes": ("Veterinaria Bigotes", "Clínica veterinaria", "#0a6a63", 1, [("Saúl Teba", "El veterinario", 21)]),
    "polo": ("Heladería Polo Chico", "Heladería", "#b01e5d", 1, [("Berta Nivel", "La dueña", 22)]),
    "brochazo": ("Pinturas Brochazo", "Pintores de casas", "#1a5fa8", 1, [("Quique Sanz", "El encargado", 23)]),
    "corchea": ("Escuela de Música Corchea Suelta", "Escuela de música", "#53389e", 1, [("Elvira Soler", "La directora", 24)]),
    "columnas": ("Asesoría Cuatro Columnas", "Asesoría de empresas", "#495057", 0, [("Damián Roca", "El socio", 25)]),
    "tirabuzon": ("Mudanzas Tirabuzón", "Mudanzas", "#8a4d12", 0, [("Fermín Vega", "El jefe de ruta", 26)]),
    "barro": ("Cerámica Barro Manso", "Taller de cerámica", "#8d4b32", 0, [("Olaya Prat", "La ceramista", 27)]),
    "siesta": ("Colchones Siesta Larga", "Tienda de colchones", "#3b5b92", 0, [("Víctor Haya", "El dueño", 28)]),
    "biela": ("Taller Biela Tres", "Taller de coches", "#5c3d2e", 0, [("Moncho Ares", "El dueño", 29)]),
    "marea": ("Pescadería Marea Baja", "Pescadería", "#1f667f", 0, [("Candela Mar", "La dueña", 30)]),
    "paso": ("Zapatería Paso Corto", "Zapatería", "#6b2d3c", 0, []),
    "virutas": ("Carpintería Virutas", "Carpintería", "#7a5423", 0, [("Lucas Fresno", "El carpintero", 31)]),
    "claro": ("Limpiezas Claro de Luna", "Limpieza de oficinas", "#2d6a6a", 0, [("Paca Morón", "La encargada", 32)]),
    "olmillos": ("Residencia Los Olmillos", "Residencia de mayores", "#4a6741", 0, [("Teresa Llano", "La directora", 33)]),
    "peonza": ("Juguetería Peonza Coja", "Juguetería", "#a83e17", 0, [("Gonzalo Pío", "El dueño", 34)]),
    "radio": ("Radio Barrio Alto", "Radio local", "#2b2d42", 0, []),
}
ARCHIVADOS = [  # de un archivado el registro solo da el nombre; quién y cuándo lo dice el Registro
    {"id": "ojo", "nombre": "Cerrajería Ojo de Buey", "quien": "marta", "cuando": "el 12 de marzo"},
    {"id": "lona", "nombre": "Toldos Lona Azul", "quien": "marta", "cuando": "el 30 de junio"},
    {"id": "migas", "nombre": "Mesón Las Migas", "quien": "marta", "cuando": "el 4 de noviembre"},
]


def contactos(l): return [{"n": n, "p": p, "t": T(t)} for n, p, t in l]


# cada frase la puede escribir una regla: el nombre tal cual y su fecha, quién y qué ha hecho, sin mirar qué dice el título ni si es «el» o «la».
# De Plane solo se saben las tareas de quien mira (oiksys-plane-tasks-v1.md); de Citas, también quién apuntó cada una.
# qué pasa con cada uno. espera: de quién se espera algo (vacío: de nadie, está en marcha). v: qué se ve (arte, cara, hoja u hora)
def cosa(t, s, v, espera=(), href="", big="", say="", cara="", corto="", tarde=False, solo=""):
    return {"t": t, "s": s, "v": v, "espera": list(espera), "href": href, "big": big, "say": say, "cara": cara, "corto": corto, "tarde": tarde, "solo": solo}


AMBAS = ("bea", "marta")
CITA = "Aquí se abre Citas, en esta cita."
PLANE = "Aquí se abre Plane, en esta tarea."
PIEZA = "Aquí se abre Campañas, en esta pieza."
PASA = {
    "lumbre": ("a las 12:30", [
        cosa("Enseñar a Inés los carteles de enero", "Dentro de 2 h 10 min", "h:12:30", AMBAS, say=CITA, corto="Cita hoy, a las 12:30"),
        cosa("Cartel de Reyes, para mañana", "Nora espera tu sí", "p-cartel", AMBAS, big="cartel-reyes", cara="nora", corto="Una pieza te espera"),
        cosa("¿Hasta cuándo se puede encargar el roscón?", "Luis te lo pregunta", "f:luis", ("bea",), href="index.html#c=pregunta", corto="Luis te pregunta", solo="bea")]),
    "papel": ("con retraso", [
        cosa("Factura de noviembre", "Venció ayer, en Plane", "d:29:dic", ("bea",), say=PLANE, corto="Una tarea venció ayer", tarde=True, solo="bea"),
        cosa("Pasar al lunes 4 «Pedir las fotos nuevas»", "Lo propone tu agente", "a:bea", ("bea",), href="index.html#c=fotos", corto="Tu agente propone algo", solo="bea")]),
    "brizal": ("a las 17:15", [
        cosa("Repasar el presupuesto", "Dentro de 6 h 55 min", "h:17:15", AMBAS, say=CITA, corto="Cita hoy, a las 17:15"),
        cosa("Historia de la inauguración, para mañana", "Nora espera tu sí", "p-inaugura", AMBAS, big="historia-inauguracion", cara="nora", corto="Una pieza te espera")]),
    "timon": ("para mañana", [
        cosa("Horario de enero, para mañana", "Nora espera tu sí", "p-horario", AMBAS, big="horario-enero", cara="nora", corto="Una pieza te espera")]),
    "plazuela": ("diez datos por mirar", [
        cosa("Tu agente propone diez datos de este cliente", "No se guarda ninguno hasta que digas que sí", "a:bea", href="diez-datos.html", corto="Tu agente propone diez datos", solo="bea")]),
    "planta": ("para el sábado", [
        cosa("Cartel de enero, para el sábado", "Nora tiene un cambio por hacer", "p-gimnasio", say=PIEZA, cara="nora", corto="Nora tiene un cambio por hacer")]),
    "almorta": ("el lunes", [
        cosa("Elegir los árboles de la portada", "El lunes a las 10:00", "d:4:ene", say=CITA, corto="Cita el lunes, a las 10:00")]),
    "nevadilla": ("el jueves 7", [
        cosa("Probar las etiquetas en el queso", "El jueves 7 a las 11:00. La cita la apuntó Luis", "f:luis", say=CITA, corto="Luis apuntó una cita, el jueves 7")]),
    "malva": ("para el viernes 8", [
        cosa("Anuncio de los implantes, para el viernes 8", "Marta dio el sí el lunes 28", "p-diente", say=PIEZA, cara="marta", corto="Una pieza, para el viernes 8")]),
    "trasluz": ("el martes 12", [
        cosa("Fotos del taller", "El martes 12 de enero a las 9:30", "d:12:ene", say=CITA, corto="Cita el 12 de enero")]),
}
OBRA = {c: [] for c in list(M.CLIENTES) + list(OTROS)}  # el trabajo de cada uno, lo último primero
for p in M.PIEZAS:
    OBRA[p["cliente"]].append({"a": p["versiones"][-1]["arte"], "n": p["nombre"], "id": p["id"]})
OBRA["lumbre"].sort(key=lambda x: ["cartel-reyes", "portada-web", "desayunos-enero", "foto-horno", "bolsa-papel", "roscon-sin-azucar", "vinilo-escaparate", "lista-precios", "historia-roscon"].index(x["id"]))
for c, a, n in (("malva", "p-diente", "Anuncio de los implantes"), ("planta", "p-gimnasio", "Cartel de enero"), ("nevadilla", "p-queso", "Etiqueta del curado"), ("almorta", "p-vivero", "Portada de la web")):
    OBRA[c].append({"a": a, "n": n, "id": ""})


def todos():
    out = []
    for k, c in M.CLIENTES.items():
        out.append({"id": k, "n": c["nombre"], "q": c["que_es"], "c": c["color"], "l": c["logo"], "g": [{"n": x["nombre"], "p": x["puesto"], "t": x["telefono"]} for x in c["contactos"]]})
    for k, (n, q, c, l, g) in OTROS.items():
        out.append({"id": k, "n": n, "q": q, "c": c, "l": "l-" + k if l else None, "g": contactos(g)})
    gente = {"papel": [("Marisa Río", "La librera", 5)], "brizal": [("Hernán Brizal", "El dueño", 6), ("Sonia Paz", "La tienda", 7)], "timon": [("Gema Timón", "La directora", 8)]}
    for x in out:
        x["g"] = x["g"] or contactos(gente.get(x["id"], []))
        cuando, cosas = PASA.get(x["id"], ("", []))
        x.update(cuando=cuando, cosas=cosas, obra=OBRA[x["id"]])
    return out
