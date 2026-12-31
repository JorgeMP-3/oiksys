"""Direction A, computer first: Inicio (index.html) and the page of a client (cliente.html). Invented data: muestra.py. python3 pc.py"""
import datetime as dt
import html
import json
import pathlib
import arte
import arte2  # noqa: F401  registers the big pieces
import muestra as M
from arte import use

AQUI = pathlib.Path(__file__).resolve().parent
OUT = AQUI.parent
MESES = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split()
DIAS = "lunes martes miércoles jueves viernes sábado domingo".split()
NOW = dt.datetime.fromisoformat(M.AHORA)
e = html.escape


def day(s): return dt.date.fromisoformat(s[:10])
def dm(d): return f"{d.day} de {MESES[d.month - 1]}"


def ago(s):
    t = dt.datetime.fromisoformat(s)
    n = (NOW.date() - t.date()).days
    if n == 0:
        m = int((NOW - t).total_seconds() // 60)
        return f"hace {m} minutos" if m < 60 else f"hoy a las {t.hour}:{t.minute:02d}"
    if n == 1:
        return f"ayer a las {t.hour}:{t.minute:02d}"
    return f"el {DIAS[t.weekday()]} a las {t.hour}:{t.minute:02d}" if n < 6 else f"el {dm(t.date())}"


def short(s):
    d = day(s)
    n = (NOW.date() - d).days
    return "hoy" if n == 0 else "ayer" if n == 1 else f"el\u00a0{d.day}\u00a0{MESES[d.month - 1][:3]}"


def due(s):
    d, n = day(s), (day(s) - NOW.date()).days
    if n == 1:
        return "Es para mañana"
    if n < 0:
        return f"Era para el {dm(d)}"
    return f"Es para el {DIAS[d.weekday()]} {dm(d)}"


nb = lambda s: s.replace(" €", "\u00a0€").replace(" h.", "\u00a0h.")
def ini(n): return "".join(p[0] for p in n.split()[:2])
def ratio(i): x = arte.S[i][0].split(); return float(x[2]) / float(x[3])
def art(i, cls="", label=None): return use(i, (cls + (" wide" if ratio(i) >= 1 else "")).strip(), label)
def fc(p, s): return f'<span class="fc" data-p="{p}" style="--s:{s}px">{use(M.PERSONAS[p]["cara"])}<i>{ini(M.PERSONAS[p]["nombre"])}</i></span>'
def who(n, s): return fc(n, s) if n in M.PERSONAS else f'<span class="fc" style="--s:{s}px"><i>{ini(n)}</i></span>'
def ag(s, p="bea"): return f'<span class="ag" style="--s:{s}px">{use("agente")}{fc(p, round(s * .52))}</span>'
def lg(i, s): return f'<span class="lg" style="--s:{s}px">{use(i)}</span>'
def sg(c, s): return lg(C[c]["logo"], s) if C[c]["logo"] else f'<span class="lg no" style="--s:{s}px;--c:{C[c]["color"]}">{C[c]["nombre"][0]}</span>'
def ok_by(s): return ("Lo confirmaste" if s["confirma"] == "bea" else "Lo confirmó " + M.PERSONAS[s["confirma"]]["corto"]) + f' el {dm(day(s["dia"]))}'
def ico(i): return use("i-" + i, "ic")


P = {p["id"]: p for p in M.PIEZAS}
C = M.CLIENTES
PC = lambda c: "cliente.html" if c == "lumbre" else "#"
SAY = lambda c: "" if c == "lumbre" else ' data-say="En esta muestra solo se abre la página de Obrador Lumbre."'


def client(c, s=32): return f'<a class="cl" href="{PC(c)}"{SAY(c)}>{sg(c, s)}{C[c]["nombre"]}</a>'


# ---------------------------------------------------------------- lo que hay en las dos páginas
def sample(cur):
    L = [("juntas.html", "Todas las pantallas"), ("index.html", "Inicio"), ("cliente.html", "La página de un cliente")]
    return '<div class="sample"><span>Muestra. Todo es inventado.</span><button class="mode" hidden></button>' + "".join(f'<a href="{h}"{" aria-current=page" if h == cur else ""}>{t}</a>' for h, t in L) + "</div>"


BRAND = f'<a class="brand" href="index.html">{use("marca")}<span><b>OikSys</b><i>Agencia Tejado</i></span></a>'


def at(name, old): return name if (OUT / name).exists() else old


def nav(cur, admin=False):
    """The words of the bar. Whoever administers has a fourth one, on every page."""
    c = lambda n: ' aria-current="page"' if n == cur else ""
    return f'<nav aria-label="Principal"><a href="index.html"{c("inicio")}>Inicio</a><a href="{at("clientes.html", "index.html#clientes")}"{c("clientes")}>Clientes</a><a href="{at("aplicaciones.html", "index.html#aplicaciones")}"{c("aplicaciones")}>Aplicaciones</a>{f'<a href="administracion.html"{c("administracion")}>Administración</a>' if admin else ""}</nav><button class="find" data-find>{ico("buscar")}<span>Buscar</span><kbd>/</kbd></button>'


ME = f'''<div class="me"><time><b>Miércoles</b>30 de diciembre</time><button popovertarget="ag" aria-label="Tu agente">{ag(40)}</button><button popovertarget="yo" aria-label="Tu cuenta">{fc("bea", 44)}</button></div>'''
# On a phone: below, the words of the bar and the search, on every page. Above on the right, your agent and your face, where they are on a computer.
TABS = f'''<nav class="tabs" aria-label="Principal"><a href="index.html">{ico("casa")}Inicio</a><a href="{at("clientes.html", "index.html#clientes")}">{ico("clientes")}Clientes</a><a href="{at("aplicaciones.html", "index.html#aplicaciones")}">{ico("apps")}Aplicaciones</a><button data-find>{ico("buscar")}Buscar</button></nav>
<div class="arriba"><button popovertarget="ag" aria-label="Tu agente">{ag(26)}</button><button popovertarget="yo" aria-label="Tu cuenta">{fc("bea", 28)}</button></div>'''


def yo(face, name, admin=False, mio='href="perfil.html"', dice=None, mas=""):
    """What hangs from one's own face, the same on every page: what is not an application. A second line only when there is something to say."""
    dice = ("Nora contó uno hace una hora" if admin else "Marta contestó ayer al último") if dice is None else dice
    adm = '<a href="administracion.html"><b>Administración</b><small>Falta sacar a Hugo de tres programas</small></a>' if admin else ""
    return (f'<div id="yo" popover class="pop k-yo"><a class="k-soy" {mio}>{face}<span><b class="h2">{name}</b><small>Mi perfil</small></span></a>{mas}'
            f'<a href="#" data-say="Aquí se cuenta un problema, sin salir de donde estás."><b>Contar un problema</b>{f"<small>{dice}</small>" if dice else ""}</a>'
            f'<a href="#" data-say="Aquí se abre Ayuda, con las guías y las novedades."><b>Ayuda</b></a>{adm}'
            '<div class="k-modo" role="group" aria-label="Claro u oscuro"><button data-kmodo="light">Claro</button><button data-kmodo="dark">Oscuro</button></div>'
            '<button class="btn o" data-say="Aquí se cierra la sesión.">Salir</button></div>')


LAYERS = f'''<dialog class="vis" aria-label="La pieza, en grande"><div class="tb">{lg("a-campanas", 30)}<b>Campañas</b><div class="nav"><button data-go="-1" aria-label="La anterior">{ico("atras")}</button><span class="of"></span><button data-go="1" aria-label="La siguiente"><svg class="ic" viewBox="0 0 24 24" style="transform:scaleX(-1)" aria-hidden="true"><use href="#i-atras"/></svg></button><button class="x" data-shut>Cerrar <kbd>Esc</kbd></button></div></div><div class="see" tabindex="-1" autofocus><div class="pic"></div><div class="vs"></div></div><div class="side"><div class="sc"></div><div class="act"></div></div></dialog>
<dialog class="finder" aria-label="Buscar"><label>{ico("buscar")}<input type="text" inputmode="search" placeholder="Un cliente, una pieza, una factura, una respuesta" aria-label="Buscar" autocomplete="off" autofocus><kbd>Esc</kbd></label><ul></ul></dialog>
<div id="ag" popover class="pop"><p class="h2">Tu agente</p><p>Lee lo que tú puedes ver y te propone. No aprueba ni envía nada: decides tú.</p><ul><li><time>10:02</time><span>Ha escrito la respuesta para Luis.</span></li><li><time>9:40</time><span>Propone pasar una tarea al lunes.</span></li><li><time>9:38</time><span>Ha leído lo que sabemos de Obrador Lumbre.</span></li></ul></div>
{yo(fc("bea", 64), "Bea Soto")}
<div class="menu" popover aria-label="Más tarde"><p class="a">¿Cuándo te lo vuelvo a enseñar?</p><p class="b">Es para mañana. ¿Cuándo te lo vuelvo a enseñar?</p><button data-day="tarde">Esta tarde<small>16:00</small></button><button data-day="manana">Mañana<small>9:00</small></button><button data-day="lunes">El lunes<small>4 de enero</small></button></div>
<div class="toast" popover="manual" role="status"></div>'''

APPS = [("tareas", "Plane", "Las tareas"), ("campanas", "Campañas", "Las piezas"), ("citas", "Citas", "Dos hoy"), ("slack", "Slack", "Los mensajes"), ("tiradas", "Tiradas", "La hizo Luis")]
MAS = [("buzon", "Buzón", "Tu correo"), ("telegram", "Telegram", "Tus avisos")]  # only the search finds them: Inicio stays as it was accepted


def data():
    pz = {}
    for p in M.PIEZAS:
        vs = [dict(x, cuando=ago(x["cuando"]), decision=x["decision"] and dict(x["decision"], cuando=ago(x["decision"]["cuando"]))) for x in reversed(p["versiones"])]
        pz[p["id"]] = dict(p, para=due(p["para"]), versiones=vs)
    L = C["lumbre"]
    cosas = [[L["nombre"], "Cliente. " + L["que_es"], "l-lumbre", "cliente.html", ""],
             ["Cartel de Reyes", "Obrador Lumbre. Espera que lo apruebes", "p-cartel", "#cartel-reyes", "roscon pieza campanas"],
             ["Inés Lumbre", "600 000 000. La dueña de Obrador Lumbre", "l-lumbre", "cliente.html", "telefono contacto"],
             ["Factura de noviembre", "Tarea de Librería Papel de Río, en Plane. Venció ayer", "a-tareas", "", "facturas"]]
    cosas += [[s["titulo"] + ". " + s["texto"], "Lo que sabemos de Obrador Lumbre", "l-lumbre", f"cliente.html#s={n}", ""] for n, s in enumerate(M.SABEMOS["lumbre"]) if n < 3]
    cosas += [[c["nombre"], "Cliente. " + c["que_es"], c["logo"], "", ""] for k, c in C.items() if k != "lumbre" and c["logo"]]
    cosas += [[p["nombre"], f'{C[p["cliente"]]["nombre"]}. {pz[p["id"]]["para"]}', p["versiones"][-1]["arte"], "#" + p["id"], "pieza campanas"] for p in M.PIEZAS if p["id"] != "cartel-reyes"]
    cosas += [[s["titulo"] + ". " + s["texto"], "Lo que sabemos de Obrador Lumbre", "l-lumbre", f"cliente.html#s={n}", ""] for n, s in enumerate(M.SABEMOS["lumbre"]) if n >= 3]
    cosas += [[x["nombre"], x["puesto"], x["cara"], "", ""] for x in M.PERSONAS.values()] + [[n, "Aplicación. " + s, "a-" + i, "", ""] for i, n, s in APPS + MAS]
    lum = [p["id"] for p in M.PIEZAS if p["cliente"] == "lumbre"]
    return json.dumps({"per": {k: dict(x, ini=ini(x["nombre"])) for k, x in M.PERSONAS.items()}, "cl": {k: {"nombre": c["nombre"], "logo": c["logo"]} for k, c in C.items() if c["logo"]}, "pz": pz, "orden": lum, "cosas": cosas}, ensure_ascii=False).replace(" €", "\u00a0€")


def page(name, title, body, extra="", css="", js=""):
    """Writes a page of the drawing. body: with LAYERS and TABS at its end. css, js: your own, after the shared ones ($, $$, say, D exist)."""
    css = (AQUI / "pc.css").read_text(encoding="utf-8") + getattr(arte2, "FONTS", "") + extra + css
    js = "" if extra else f'<script>const D={data()};\n{(AQUI / "pc.js").read_text(encoding="utf-8")}\n{js}</script>'
    (OUT / name).write_text(f'<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>{title}</title><script>try{{const m=localStorage.modo;if(m)document.documentElement.dataset.mode=m}}catch{{}}</script><style>{css}</style></head><body>{arte.sprite()}{sample(name)}{body}{js}</body></html>', encoding="utf-8")


# ---------------------------------------------------------------- Inicio
def said(p, all=True):
    """What was asked for in the version before, and the new one."""
    vs = p["versiones"]
    out = ""
    if all and len(vs) > 1 and vs[-2]["decision"]:
        x = vs[-2]["decision"]
        out += f'<p>{fc(x["quien"], 44)}<span><q>{nb(x["texto"])}</q><small>Lo pediste {ago(x["cuando"]).rsplit(" a las", 1)[0]}</small></span></p>'
    n = vs[-1]
    return f'<div class="talk">{out}<p>{fc(n["quien"], 44)}<span>{M.PERSONAS[n["quien"]]["corto"]} ha subido {"la versión " + str(n["n"]) if n["n"] > 1 else "la primera versión"}<small>{ago(n["cuando"]).capitalize()}</small></span></p></div>'


def sheets(p, big=True):
    vs = p["versiones"]
    a = vs[-1]["arte"]
    sq = " sq" if ratio(a) >= 1 else ""
    old = art(vs[-2]["arte"], "old") if len(vs) > 1 and big else ""
    return f'<a class="sheets{sq}{" has" if old else ""}" href="#" data-big="{p["id"]}" aria-label="{p["nombre"]}, en grande">{old}{art(a, "new", p["nombre"])}</a>'


def cover(p, h):
    return f'<section class="cover" data-id="{p["id"]}"{" data-soon" if (day(p["para"]) - NOW.date()).days <= 1 else ""} hidden><div class="say">{client(p["cliente"])}<h1 class="big">{h}</h1>{said(p)}<div class="do"><button class="btn w" data-big="{p["id"]}" data-go1>Verlo en grande <kbd>Intro</kbd></button><button class="btn g" data-later>Más tarde <kbd>M</kbd></button></div></div>{sheets(p)}</section>'


def leaf(s, cls):
    d = day(s)
    return f'<div class="leaf {cls}"><b>{MESES[d.month - 1]}</b><strong>{d.day}</strong><span>{DIAS[d.weekday()]}</span></div>'


Q, X = M.PREGUNTA, M.PROPUESTA
QN = M.PERSONAS[Q["de"]]["corto"]
F0 = M.SABEMOS["lumbre"][Q["sale_de"]]
covers = [
    ("cartel-reyes", cover(P["cartel-reyes"], "Cartel de Reyes, para mañana")),
    ("pregunta", f'''<section class="cover long" data-id="pregunta" hidden><div class="say">{client("lumbre")}<h1 class="big">{Q["texto"]}</h1><div class="talk"><p>{fc(Q["de"], 44)}<span>Te lo pregunta {QN}<small>{ago(Q["cuando"]).capitalize()}</small></span></p></div><div class="do"><button class="btn g" data-later>Más tarde <kbd>M</kbd></button></div></div>
<div class="qa">{use(M.PERSONAS[Q["de"]]["cara"])}<div class="paper"><p class="by">{ag(36)}<span><b>Tu agente ha escrito esta respuesta.</b> La leerá {QN}, y el equipo de este cliente.</span></p><div class="ans" role="textbox" aria-multiline="true" aria-label="La respuesta">{Q["respuesta"]}</div><p class="src">{fc(F0["confirma"], 28)}<a href="cliente.html"><u>{ok_by(F0)}</u></a></p><div class="do"><button class="btn p" data-ok="Se le envía a {QN}…|{QN} ya tiene la respuesta.|No se le ha enviado a {QN}." data-go1>Enviársela a {QN} <kbd>Intro</kbd></button><button class="btn o" data-edit>Cambiarla</button></div></div></div></section>'''),
    ("fotos", f'''<section class="cover" data-id="fotos" data-tone="night" hidden><div class="say">{client("papel")}<h1 class="big">¿Pasamos las fotos nuevas al lunes?</h1><div class="talk"><p>{ag(38)}<span><strong>Tu agente propone</strong> mover en Plane tu tarea «{X["tarea"]}»<small>{X["por"]}</small></span></p></div><div class="do"><button class="btn c" data-ok="Cambiando la fecha en Plane…|En Plane ya pone lunes, 4 de enero.|En Plane no ha cambiado nada." data-go1>Sí, al lunes <kbd>Intro</kbd></button><button class="btn g" data-ok="Se queda como estaba…|Sigue siendo el viernes.|La propuesta te sigue esperando.">No, déjala</button></div></div><div class="leaves" role="img" aria-label="Del viernes 1 al lunes 4 de enero">{leaf(X["de"], "a")}{leaf(X["a"], "b")}</div></section>'''),
    ("historia-inauguracion", cover(P["historia-inauguracion"], "Historia de la inauguración, para mañana")),
    ("horario-enero", cover(P["horario-enero"], "Horario de enero, para mañana")),
    ("factura", f'''<section class="cover" data-id="factura" hidden><div class="say">{client("papel")}<h1 class="big">Factura de noviembre: venció ayer</h1><div class="talk"><p>{lg("a-tareas", 44)}<span>Es una tarea tuya, y está en Plane<small>Cuando la des por hecha allí, se quita de aquí</small></span></p></div><div class="do"><button class="btn w" data-say="Aquí se abre Plane, en la factura de noviembre." data-go1>Abrirla en Plane <kbd>Intro</kbd></button><button class="btn g" data-later>Más tarde <kbd>M</kbd></button></div></div><div class="leaves one">{leaf("2026-12-29", "solo")}</div></section>'''),
    ("fin", f'''<section class="cover" data-id="fin" hidden><div class="say"><h1 class="big">Ya no te espera nada hasta las 12:30</h1><div class="talk"><p>{lg("l-lumbre", 44)}<span>Enseñar a Inés los carteles de enero<small>Obrador Lumbre, dentro de 2 h 10 min</small></span></p></div><div class="do"><a class="btn w" href="cliente.html" data-go1>Abrir Obrador Lumbre <kbd>Intro</kbd></a></div></div><div class="leaves one"><div class="leaf solo hour"><b>hoy</b><strong>12:30</strong><span>miércoles 30</span></div></div></section>'''),
]


def row(i, th, title, sub, c):
    return f'<button class="row" data-id="{i}"><span class="th">{th}</span><span><b>{title}</b><small>{sub}</small></span>{lg(C[c]["logo"], 26)}</button>'


def prow(i):
    p = P[i]
    return row(i, art(p["versiones"][-1]["arte"]) + fc(p["versiones"][-1]["quien"], 28), p["nombre"], "Nora lo necesita mañana", p["cliente"])


def mini(s, late=False): d = day(s); return f'<span class="mini{" late" if late else ""}"><i>{MESES[d.month - 1][:3]}</i><strong>{d.day}</strong></span>'


rows = (prow("cartel-reyes") + row("pregunta", fc(Q["de"], 60).replace('class="fc"', 'class="fc whole"'), "¿Hasta cuándo se encarga el roscón?", QN + " te pregunta", "lumbre")
        + row("fotos", mini(X["a"]), "Pasar una tarea al lunes", "Tu agente lo propone", "papel") + prow("historia-inauguracion") + prow("horario-enero")
        + row("factura", mini("2026-12-29", True), "Factura de noviembre", "<em>Venció ayer</em>, en Plane", "papel"))

H0, H1 = 9, 20
X_ = lambda h: (int(h.split(":")[0]) + int(h.split(":")[1]) / 60 - H0) / (H1 - H0) * 100
now = X_("10:20")
rule = f'<i></i><i class="past" style="width:{now:.2f}%"></i>' + "".join(f'<s style="left:{(h - H0) / (H1 - H0) * 100:.2f}%">{h}</s>' for h in range(H0, H1 + 1)) + f'<span class="now" style="left:{now:.2f}%"><span style="position:absolute;top:26px;left:50%;transform:translateX(-50%);font-weight:700;white-space:nowrap">10:20</span></span>'
hoy = [c for c in M.CITAS if c["dia"] == M.AHORA[:10]]
for n, c in enumerate(hoy):
    x = X_(c["hora"])
    end = X_(hoy[n + 1]["hora"]) if n + 1 < len(hoy) else 100
    rule += f'<a class="ev" style="left:{x:.2f}%;width:calc({end - x:.2f}% - 12px)" href="{PC(c["cliente"])}"{SAY(c["cliente"])}>{lg(C[c["cliente"]]["logo"], 36)}<b>{c["hora"]}</b><span class="w">{c["que"]}</span></a>'

# lo que puede escribir una regla: la cita de hoy; si no, la tarea que venció; si no, lo que te espera; si no, nada aún
CV = [("lumbre", "p-web", "Cita hoy, a las 12:30"), ("papel", "p-cuentos", "Una tarea venció ayer"), ("brizal", "p-cocina", "Cita hoy, a las 17:15"), ("timon", "p-ele", "Una pieza te espera"), ("plazuela", None, "Aún no tiene piezas")]
tiles = "".join(f'<a class="cv" href="{PC(c)}"{SAY(c)}><span class="im">{art(a) if a else f'<i>{C[c]["nombre"].split()[-1][0]}</i>'}</span><span class="n">{sg(c, 26)}<b>{C[c]["nombre"]}</b><small>{t}</small></span></a>' for c, a, t in CV)


def tile(p, rh=""):
    n = p["versiones"][-1]
    a, x = n["arte"], n["decision"]
    st = "marcha" if not x or x["que"] != "aprobar" else "hecho"
    if not x:
        s = f'{fc(n["quien"], 24)}<span>Espera que la apruebes</span>'
    elif x["que"] == "aprobar":
        s = f'{fc(x["quien"], 24)}<span title="{M.PERSONAS[x["quien"]]["nombre"]}">Aprobada {short(x["cuando"])}</span>'
    else:
        s = f'{fc(n["quien"], 24)}<span>{M.PERSONAS[n["quien"]]["corto"]} la está cambiando</span>'
    return f'<a class="pc" style="--r:{ratio(a):.3f}" data-e="{st}" href="#" data-big="{p["id"]}"><span class="im">{use(a, "", p["nombre"])}</span><b>{p["nombre"]}</b><small>{s}</small></a>'


new = "".join(tile(P[i]) for i in ("desayunos-enero", "portada-brizal", "cuentos-tarde", "la-ele", "invitacion-inauguracion"))
apps = "".join(f'<a href="#" data-say="Aquí se abre {n}.">{lg("a-" + i, 48)}<span><u>{n}</u><small>{s}</small></span></a>' for i, n, s in APPS)

inicio = f'''<div class="ini"><main class="left"><header class="hd on-blue">{BRAND}{nav("inicio")}</header><div class="stage on-blue">{"".join(h for _, h in covers)}</div><div class="under">
<section class="day" aria-label="Hoy"><h2 class="h2">Hoy<small>Dos citas</small></h2><div class="rule">{rule}</div></section>
<section class="sec" id="clientes"><h2 class="h2">Tus clientes</h2><div class="five">{tiles}</div></section>
<section class="sec"><h2 class="h2">Aprobado desde ayer</h2><div class="wall one">{new}</div></section>
<section class="sec" id="aplicaciones"><h2 class="h2">Aplicaciones</h2><div class="apps">{apps}</div></section></div></main>
<aside class="queue" aria-label="Lo que te espera">{ME}<h2 class="h2" id="n">Te esperan seis cosas</h2><div class="rows now">{rows}</div><p class="lat" hidden>Más tarde</p><div class="rows later"></div><p class="foot"><kbd>↑</kbd><kbd>↓</kbd> para pasar de una a otra</p></aside></div>{LAYERS}{TABS}'''

# ---------------------------------------------------------------- la página de un cliente
L = C["lumbre"]
I, R = L["contactos"]
mine = [p for p in M.PIEZAS if p["cliente"] == "lumbre"]
wait = P["cartel-reyes"]
fin = lambda p: p["versiones"][-1]["decision"]
done = sorted((p for p in mine if p is not wait), key=lambda p: (fin(p)["que"] != "aprobar", fin(p)["cuando"]), reverse=True)
nh = sum(1 for p in done if p["versiones"][-1]["decision"]["que"] == "aprobar")
facts = ""
for n, s in enumerate(M.SABEMOS["lumbre"]):
    q = f'<div class="q1">{fc(Q["de"], 36)}<span><b>{QN} lo pregunta hoy.</b> Tu agente propone contestarle con esto.</span><button class="btn p" data-fact="{QN}">Enviárselo a {QN}</button></div>' if n == Q["sale_de"] else ""
    facts += f'<li class="fact" data-i="{n}"><h3>{s["titulo"]}</h3><p>{nb(s["texto"])}</p><div class="src">{fc(s["confirma"], 26)}{ok_by(s)}</div>{q}</li>'
tasks = "".join(f'<a class="task" href="#" data-say="Aquí se abre Plane, en esta tarea."><time>{DIAS[day(t["dia"]).weekday()][:3]} {day(t["dia"]).day} ene</time><span>{t["que"]}</span></a>' for t in M.TAREAS if t["cliente"] == "lumbre" and t["quien"] == "bea")  # OikSys only has the tasks of whoever looks

cliente = f'''<div class="cli"><aside class="id on-blue" aria-label="Quiénes son">{BRAND}<div class="in"><span class="flame">{lg(L["logo"], 84)}</span><h1 class="big">{L["nombre"]}</h1><p>{L["que_es"]}</p>
<div class="per">{who(I["nombre"], 48)}<span><b>{I["nombre"]}</b><br><small>{I["puesto"]}</small></span><a class="tel" href="tel:600000000">{I["telefono"]}</a><a class="btn" href="mailto:{I["correo"]}">{ico("correo")}Escribirle</a></div>
<div class="per two">{who(R["nombre"], 48)}<span><b>{R["nombre"]}</b><br><small>{R["puesto"]}</small></span><a class="tel" href="tel:600000001">{R["telefono"]}</a></div>
<div class="when"><a href="#" data-say="Aquí se abre Citas, en esta cita."><b>12:30</b><span>Carteles de enero, con Inés</span></a><a href="#" data-say="Aquí se abre Citas, en esta cita."><b>8 ene</b><span>Fotos del obrador, a las 7:00</span></a></div></div></aside>
<main class="cen"><header class="hd">{nav("clientes")}</header>
<section class="wait" data-wait="cartel-reyes">{sheets(wait, False)}<div><h2 class="big">Cartel de Reyes, para mañana</h2>{said(wait, False)}<div class="do"><button class="btn p" data-big="cartel-reyes">Verlo en grande</button></div></div></section>
<section class="sec"><div class="bar2"><h2 class="h2">El trabajo</h2><div class="f"><button data-f="todo" aria-pressed="true">Todo</button><button data-f="marcha" aria-pressed="false">En marcha</button><button data-f="hecho" aria-pressed="false">Aprobado</button></div></div><div class="wall">{"".join(tile(p) for p in done)}</div></section>
<section class="sec"><div class="bar2"><h2 class="h2">Lo que te falta por hacer</h2><a href="#" style="margin-left:auto" data-say="Aquí se abre Plane, en Obrador Lumbre."><u>Las de todos, en Plane</u></a></div>{tasks}</section></main>
<aside class="know" aria-label="Lo que sabemos">{ME}<div class="sc"><h2 class="h2">Lo que sabemos</h2><label class="ask1">{ico("buscar")}<input placeholder="Sin azúcar, fotos, horario…" aria-label="Busca en lo que sabemos" autocomplete="off"></label><ul class="facts">{facts}</ul><p class="nof" hidden></p></div><form class="put"><input placeholder="Apunta algo nuevo" aria-label="Apunta algo que haya que saber" autocomplete="off"><button class="btn p">Guardar</button></form></aside></div>{LAYERS}{TABS}'''

if __name__ == "__main__":
    old = OUT / "index.html"
    if not (OUT / "antes.html").exists():
        old.rename(OUT / "antes.html")
    page("index.html", "Inicio · OikSys", inicio)
    page("cliente.html", "Obrador Lumbre · OikSys", cliente)
    if (AQUI / "aprendido.py").exists():
        exec((AQUI / "aprendido.py").read_text(encoding="utf-8"))
    print("ok", [(p.name, p.stat().st_size // 1024) for p in sorted(OUT.glob("*.html"))])
