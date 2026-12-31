"""agentes.html: what each agent has done (branch agent-record; oiksys.agent-reads.v1, app-reads, task-proposals and proposals).
#todos (as it opens, Marta) · #bea (the page of one agent) · #mio (Bea, in Mi perfil) · #apagadas and #cerradas (the tools of the team, branch tools-off).   python3 agentes_registro.py"""
import json
import pathlib
import re
import administracion as adm
import pc
from pc import ag, fc, ico, lg, sg, M, C

AQUI = pathlib.Path(__file__).resolve().parent
QUIEN = ["bea", "luis", "marta"]  # the three of administracion.js, with the hours they have there
CORTO = {k: v["corto"] for k, v in M.PERSONAS.items()}
DIAS = [("2026-12-23", "mié 23"), ("2026-12-24", "jue 24"), ("2026-12-28", "lun 28"), ("2026-12-29", "mar 29"), ("2026-12-30", "Hoy")]
# (person, day, client): what was given to the agent, and the last time. Never what was read.
LEIDO = {
    "bea": {4: [("lumbre", "Lo que sabemos 10:16|Preguntas 10:02|Tareas 10:12"), ("brizal", "Tareas 10:12"), ("plazuela", "Lo que sabemos 10:05")], 3: [("papel", "Tareas 16:30|Citas 9:15"), ("lumbre", "Citas 9:15")], 2: [("lumbre", "Lo que sabemos 11:40")], 0: [("timon", "Citas 12:20"), ("papel", "Tareas 10:08")]},
    "luis": {3: [("lumbre", "Tareas 18:24"), ("timon", "Tareas 9:08")], 2: [("timon", "Tareas 9:20")], 1: [("lumbre", "Preguntas 12:00")]},
    "marta": {2: [("brizal", "Tareas 9:14"), ("papel", "Citas 9:13")], 0: [("lumbre", "Citas 9:02")]},
}
# who, what, clients, when; the yes: who and when, or why there is none; the result, one square for each thing.
PIDE = [
    ("bea", "Crear 8 tareas", ["lumbre", "brizal"], "Hoy, 10:12", ("si", "Bea dijo que sí", "Hoy, 10:20"), "dddddd?n", "6 están. 1 no está. De 1 no se sabe", "medias"),
    ("luis", "Dar una tarea por hecha", ["lumbre"], "Ayer, 18:25", ("si", "Luis dijo que sí", "Ayer, 18:31"), "d", "Hecho", "hecho"),
    ("bea", "Dar una tarea por hecha", ["papel"], "Ayer, 16:31", ("no", "Bea dijo que no", "Ayer, 16:40"), "n", "No se hizo", "no"),
    ("bea", "Enviar un correo", [], "Ayer, 12:02", ("si", "Bea dijo que sí", "Ayer, 12:04"), "d", "Enviado", "hecho"),
    ("luis", "Pasar una tarea a Nora", ["timon"], "Ayer, 9:10", ("no", "Nadie contestó", "Caducó hoy, 9:10"), "n", "No se hizo", "no"),
    ("marta", "Dar una tarea por hecha", ["brizal"], "El lunes, 9:15", ("si", "Marta dijo que sí", "El lunes, 9:21"), "d", "Hecho", "hecho"),
]
# What that person had in front when they said yes or no: the same card, word by word. One for each row of PIDE. The mail is only of its person: whoever administers does not get its text.
LEYO = [
    [("lumbre", [("Cartel de Reyes en las tres tiendas", "2 ene", "d"), ("Avisar del horario de enero", "2 ene", "d"), ("Publicar el horario en la web", "4 ene", "d"), ("Preparar las fotos del obrador", "7 ene", "d")]),
     ("brizal", [("Imprimir 60 invitaciones", "4 ene", "d"), ("Confirmar quién lleva la comida", "5 ene", "d"), ("Probar las luces", "7 ene", "?"), ("Carta de la inauguración", "8 ene", "n")])],
    ("lumbre", "Carteles de Navidad en las tres tiendas", "Darla por hecha en Plane. Vencía el 29 de diciembre."),
    ("papel", "Factura de noviembre", "Darla por hecha en Plane. Vencía el 29 de diciembre."),
    {"para": "Inés Lumbre", "asunto": "Los carteles de enero", "dice": "Hola, Inés: mañana a las 12:30 te llevamos los carteles de enero para que los veas impresos. ¿Te viene bien en la tienda de la calle Real?"},
    ("timon", "Fotos del coche nuevo", "Pasarla de Luis a Nora en Plane. Vence el 4 de enero."),
    ("brizal", "Contrato de la cocina", "Darla por hecha en Plane. Vencía el 28 de diciembre."),
]
CU = {"d": '<i class="d"></i>', "?": '<i class="q">?</i>', "n": '<i class="n"></i>'}
logo = lambda c, s: sg(c, s)


def celda(p, d):
    xs = LEIDO[p].get(d, [])
    out = "".join(f'<button data-lee="{CORTO[p]}|{C[c]["nombre"]}|{DIAS[d][1]}|{t}" data-c="{C[c]["nombre"]}" aria-label="{C[c]["nombre"]}, {DIAS[d][1]}">{logo(c, 40)}<time>{max((x.rsplit(" ", 1)[1] for x in t.split("|")), key=lambda h: int(h.replace(":", "")))}</time></button>' for c, t in xs)
    return f'<div class="ce{" hoy" if d == 4 else ""}">{out}</div>'


tabla = '<div class="ma"><span></span>' + "".join(f'<b class="{"hoy" if n == 4 else ""}">{t}</b>' for n, (_, t) in enumerate(DIAS)) + "".join(
    f'<button class="qui" data-solo1="{p}" data-p="{p}" aria-pressed="false">{ag(44, p)}<span>El agente<br>de {CORTO[p]}</span></button>' + "".join(celda(p, d).replace('class="ce', f'data-p="{p}" class="ce', 1) for d in range(5)) for p in QUIEN) + "</div>"
def leyo(p, s, x):
    """The card that this person had in front, with what each thing came to."""
    n = CORTO[p]
    cab = {"si": f"Esto leyó {n} antes de decir que sí", "no": f"Esto leyó {n} antes de decir que no"}[s[0]] if s[1] != "Nadie contestó" else "Esto proponía, y nadie lo contestó"
    if isinstance(x, dict):
        return f'<h3 data-yo="Esto leíste antes de decir que sí">{cab}</h3><div class="carta"><p><small>Para</small><b>{x["para"]}</b></p><p><small>Asunto</small><b>{x["asunto"]}</b></p><q>{x["dice"]}</q></div>'
    if isinstance(x, list):
        return f'<h3>{cab}</h3><div class="varias">' + "".join(f'<section><h4>{sg(c, 32)}{C[c]["nombre"]}</h4><ul>' + "".join(f'<li><span class="cu">{CU[k]}</span><span>{q}</span><time>{d}</time></li>' for q, d, k in l) + "</ul></section>" for c, l in x) + "</div>"
    c, q, d = x
    return f'<h3>{cab}</h3><div class="una">{sg(c, 52)}<p><b>{q}</b><small>{d}</small></p></div>'


SOLO = lambda p: f'{lg("a-buzon", 34)}<small class="priv"><b><i data-ad>Desde su buzón</i><i data-yo1>Desde tu buzón</i></b><span data-ad>Lo que decía solo lo ve {CORTO[p]}</span><span data-yo1>Solo lo ves tú</span></small>'
pide = "".join(f'''<li data-p="{p}" data-e="{e}" data-b="{q} {" ".join(C[c]["nombre"] for c in cs)} {CORTO[p]}"{" data-priv" if not cs else ""}>{ag(44, p)}<div class="q1a"><b>{q}</b><small>{a}</small></div><div class="lgs">{"".join(logo(c, 34) for c in cs) + f'<small>{" y ".join(C[c]["nombre"] for c in cs)}</small>' if cs else SOLO(p)}</div>
<div class="si {s[0]}">{fc(p, 34) if s[1] != "Nadie contestó" else '<span class="nadie"></span>'}<span><b>{s[1]}</b><small>{s[2]}</small></span></div><div class="re {e}"><span class="cu" aria-hidden="true">{"".join(CU[k] for k in r)}</span><b>{t}</b></div><button class="mas1" aria-expanded="false" aria-label="{q}, {a}: lo que leyó">{ico("atras")}</button><div class="leyo" hidden>{leyo(p, s, x)}</div></li>''' for (p, q, cs, a, s, r, t, e), x in zip(PIDE, LEYO))
ocho = "".join(f'<div>{lg(C[c]["logo"], 64)}{"".join(CU[k] for k in r)}</div>' for c, r in (("lumbre", "dddd"), ("brizal", "dd?n")))
# GET /api/admin/agents: whose it is, areas, created_at and last_used_at. DELETE there ends it, and what it did stays.
FICHA = {"bea": ("Claude Code", "2 de noviembre", "hoy a las 10:02"), "luis": ("ChatGPT", "16 de noviembre", "ayer a las 18:20"), "marta": ("Claude Code", "3 de noviembre", "el lunes a las 9:12")}
fichas = "".join(f'''<section class="cabe ficha" data-f="{p}" hidden><div class="gran">{ag(150, p)}</div><div><p class="tod"><a href="#todos">Todos los agentes</a></p><h1 class="big">El agente de {CORTO[p]}</h1><dl><div><dt>Entra en</dt><dd>Lo que sabemos, Citas y Tareas de los clientes que ve {CORTO[p]}</dd></div><div><dt>Conectado</dt><dd>Con «{n}», desde el {d}</dd></div><div><dt>Entró</dt><dd>{u.capitalize()}</dd></div></dl>
<div class="do"><button class="btn o" data-fuera="{CORTO[p]}">Desconectarlo</button></div><p class="queda">Deja de leer y de proponer, y lo que hizo sigue aquí. Para que vuelva, {CORTO[p]} tiene que conectarlo otra vez.</p><p class="nue">Para más adelante: apagarlo y encenderlo con un interruptor, sin conectarlo de nuevo.</p></div></section>''' for p, (n, d, u) in FICHA.items())
registro = fichas + f'''<section class="cabe hecho1"><div class="ocho" role="img" aria-label="Seis de ocho tareas están en Plane, una no está y de otra no se sabe">{ocho}</div><div><h1 class="big">De una tarea de Cocinas Brizal no se sabe si está en Plane</h1>
<div class="talk"><p>{ag(44)}<span class="de"></span></p></div><div class="do"><button class="btn p" data-say="Aquí se abre Plane, en Cocinas Brizal.">Buscarla en Plane</button></div></div></section>
<section class="con"><div class="bar2"><h2 class="h2">Lo que han consultado</h2><p class="pie">Cada logo es un cliente. Solo salen los que tú puedes leer.</p></div>{tabla}<p class="det" role="status"></p></section>
<section class="ped"><div class="bar2"><h2 class="h2">Lo que han pedido cambiar</h2><div class="f"><button data-g="todo" aria-pressed="true">Todo</button><button data-g="medias" aria-pressed="false">Sin terminar</button><button data-g="hecho" aria-pressed="false">Hecho</button><button data-g="no" aria-pressed="false">No se hizo</button></div></div>
<label class="ask1">{ico("buscar")}<input placeholder="Un cliente, una persona, una tarea…" aria-label="Busca en lo que han pedido cambiar" autocomplete="off"></label><ul class="pi">{pide}</ul><p class="nof" hidden>Nada con ese nombre.</p></section>'''
H = lambda i, n, w, a, b: f'<li>{lg(i, 72) if i else f'<span class="lg no" style="--s:72px;--c:#454a57">{n[0]}</span>'}<div><b>{n}</b><small>{fc(w, 26)}La hizo {CORTO[w]}</small></div><p><b>{a}</b>{b}</p></li>'
apagadas = f'''<section class="apa" hidden><div class="cabe"><div><p class="nue">Dibujado aparte. Hoy ninguna página dice que lo están.</p><h1 class="big">Las herramientas del equipo están apagadas</h1><p class="ap1"></p></div></div>
<div class="con"><h2 class="h2">Las que hay</h2><ul class="he">{H("a-tiradas", "Tiradas", "luis", "<span data-abiertas>Sigue abierta</span><span data-cerradas>Cerrada</span>", "<span data-abiertas>La abren las mismas personas que antes.</span><span data-cerradas>No la abre nadie. Vuelve como estaba al encenderlas.</span>")}{H("", "Turnos de fotos", "nora", "Esperaba a que la revisaras", "Sigue guardada. No se puede publicar mientras estén apagadas.")}</ul></div>
<div class="ped"><h2 class="h2">Lo que queda por hacer</h2><ol class="ha"><li><b>Avisar a quien hace herramientas</b><p>Lo que entregue ahora se queda en GitHub, y aquí no se ve.</p></li><li><b>Quitar el permiso en GitHub, si no las vais a encender más</b><p>GitHub no sabe que están apagadas: la aplicación «OikSys Agencia Tejado» todavía puede leer allí. La borra un propietario de la cuenta de GitHub.</p><button class="btn o" data-say="Aquí se abre GitHub, en la aplicación que hay que borrar.">Abrir GitHub</button></li><li><b>Encenderlas otra vez, cuando queráis</b><p>Lo hace quien lleva el servidor, con una orden: <code>oiksys tools</code>. Vuelve todo lo que había.</p></li></ol></div></section>'''
# The bar is the one of administracion.py, with its own rules of style: nothing of it is written here. Bea comes from Mi perfil, without Administración.
secs = "".join(f'<a href="administracion.html#{i}" data-sec="{i}">{t}</a>' for i, t in adm.SECS)
pops = lambda x: x[x.index('<div id="ag"'):x.index('<div class="toast"')]
marta, bea = adm.layers("marta", adm.AGENT, True), pc.LAYERS
de_marta = lambda t: t.replace('data-p="bea"', 'data-p="marta"').replace("#f-bea", "#f-marta")
body = f'''<div class="adm hag"><header class="hd de-marta">{pc.BRAND}{adm.nav("administracion", True)}{adm.me("marta")}</header><nav class="secs de-marta" aria-label="Administración">{secs}</nav>
<header class="hd de-bea">{pc.BRAND}{adm.nav("", False)}{adm.me("bea")}</header><nav class="secs de-bea" aria-label="Mi perfil"><a href="perfil.html">Mi perfil</a><a href="#mio" aria-current="page">Lo que ha hecho tu agente</a></nav>
<main class="reg">{registro}</main>{apagadas}</div>{marta}<template id="pops-bea">{pops(bea)}</template>{de_marta(pc.TABS)}'''


def suyo(css):
    """The rules of administracion.css that draw its bar, and only those."""
    es = re.compile(r"^(\.adm|\.adm(>| )\.hd.*|\.adm \.find.*|\.secs.*)$")
    out, i = [], 0
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    while (j := css.find("{", i)) >= 0:
        cab, n, k = css[i:j].strip(), 1, j + 1
        while n:
            n += {"{": 1, "}": -1}.get(css[k], 0)
            k += 1
        if cab.startswith("@media"):
            dentro = suyo(css[j + 1:k - 1])
            out += [f"{cab}{{{dentro}}}"] if dentro else []
        elif not cab.startswith("@") and all(es.match(x.strip()) for x in cab.split(",")):
            out.append(css[i:k].strip())
        i = k
    return "".join(out)


BAR = suyo((AQUI / "administracion.css").read_text(encoding="utf-8"))
pc.page("agentes.html", "Lo que ha hecho cada agente · OikSys", body, css=BAR + "\n" + (AQUI / "agentes_registro.css").read_text(encoding="utf-8"), js=(AQUI / "agentes_registro.js").read_text(encoding="utf-8"))
print("agentes.html")
