"""cambios.html: a list of changes that an agent prepared, as the lead of Inicio, and its moments (oiksys.proposals.v1).
#leer (as it opens) · #espera (the six seconds) · #haciendo · #esperando (Plane does not answer) · #a-medias · #hecho.   python3 agentes_cambios.py"""
import json
import pathlib
import re
import pc
from pc import ag, e, lg, nb, use, who, M, C, P

AQUI = pathlib.Path(__file__).resolve().parent
MES = lambda s: pc.MESES[pc.day(s).month - 1][:3]
PIEZA = "Cartel del taller"
# What GET /api/bff/v1/proposals gives: parts[].client, items[{title, who[], due, labels[]}], text, without[{kind, name, count, item}].
PARTES = [
    {"c": "lumbre", "due": "2027-01-22", "text": "Un taller para dos en la tienda, desde 39 €. Se reserva en el mostrador o por teléfono.",
     "items": [(PIEZA, "bea", ["Urgente"]), ("Textos · " + PIEZA, "luis", []), ("Diseño · " + PIEZA, "nora", []), ("Revisión · " + PIEZA, "marta", [])],
     "without": ["Las dos imágenes del texto."]},
    {"c": "brizal", "due": "2027-01-29", "text": "Un taller para dos en la tienda, desde 45 €. Se reserva en el mostrador o por teléfono.",
     "items": [(PIEZA, "bea", []), ("Textos · " + PIEZA, "luis", []), ("Diseño · " + PIEZA, "nora", []), ("Revisión · " + PIEZA, None, [])],
     "alone": {3: "Marta"}, "without": ["La etiqueta «Urgente», que allí no existe.", "Las dos imágenes del texto."]},
]


def title(t):
    """The whole title, and what is the same in all of them in a softer ink: the eye goes to what changes."""
    a, s, b = t.rpartition(" · ")
    return f"<b>{e(a)}<i> · {e(b)}</i></b>" if s else f"<b>{e(t)}</b>"


def words(text, others):
    """The words that are not the same in every client stand out: rule, a comparison word by word of the texts of the parts."""
    w = nb(text).split(" ")
    o = [set(nb(x).split(" ")) for x in others]
    return " ".join(re.sub(r"^(.*?)([.,;:]?)$", r"<mark>\1</mark>\2", x) if any(x not in y for y in o) else x for x in w)


def sheet(p, n):
    c = C[p["c"]]
    rows = ""
    for i, (t, w, labels) in enumerate(p["items"]):
        gone = p.get("alone", {}).get(i)
        face = who(w, 44) if w else '<span class="nadie" aria-hidden="true"></span>'
        name = M.PERSONAS[w]["corto"] if w else f"<em>Sin nadie.</em> {gone} no está en ese proyecto"
        tag = "".join(f" · Etiqueta «{x}»" for x in labels)
        rows += f'<li data-n="{n * 4 + i}">{face}<span>{title(t)}<small><span class="de">{name}{tag}</span><span class="qp"></span></small></span><span class="st"></span></li>'
    d = pc.day(p["due"])
    out = "".join(f"<li>{x}</li>" for x in p["without"])
    return f'''<article class="hoja" data-p="{n}"><header>{lg(c["logo"], 56)}<div><h2>{c["nombre"]}</h2><p class="est">Cuatro tareas, para el {pc.DIAS[d.weekday()]} {d.day}</p></div><time datetime="{p["due"]}" title="{pc.dm(d)}">{pc.mini(p["due"])}</time></header><ol>{rows}</ol>
<div class="mas"><p class="txt">{words(p["text"], [x["text"] for x in PARTES if x is not p])}</p><div class="out"><b>No se copia</b><ul>{out}</ul></div></div><p class="why" hidden></p></article>'''


NUM = 'ocho'
SIG = '<button class="btn w" data-sig data-go1>Siguiente: Cartel de Reyes <kbd>Intro</kbd></button>'
CUB = f'''<section class="cover lista" data-id="copia" data-tone="night" data-state="leer" hidden><h1 class="big">{PIEZA}, para dos clientes más</h1>
<p class="by"><span class="sg">{ag(48)}{lg("a-tareas", 48)}</span><span class="l1" role="status"><b>Tu agente propone crear {NUM} tareas en Plane</b><small>Lo ha preparado hace 8 minutos</small></span></p>
<p class="nota" hidden></p><div class="hojas">{"".join(sheet(p, n) for n, p in enumerate(PARTES))}</div>
<div class="yes" data-for="leer"><button class="btn c" data-si data-go1>Sí, crear las {NUM} <kbd>Intro</kbd></button><button class="btn g" data-ok="Se descarta lo que ha preparado tu agente…|Descartado. En Plane no ha cambiado nada.|Te sigue esperando.">No, descartarlas</button><button class="btn g" data-later>Más tarde <kbd>M</kbd></button><p>Se crean con tu nombre. OikSys no puede deshacerlo después: lo que sobre se borra en Plane.</p></div>
<div class="yes" data-for="espera">{SIG}<p>Aún no ha salido nada hacia Plane. Espera unos segundos antes de cerrar OikSys.</p></div>
<div class="yes" data-for="haciendo">{SIG}<p>Puedes cerrar OikSys. Sigue sin ti, y aquí verás cómo ha acabado.</p></div>
<div class="yes" data-for="medias"><button class="btn w" data-copia data-go1>Copiar el encargo para tu agente <kbd>Intro</kbd></button><button class="btn g" data-say="Aquí se abre Plane, en Cocinas Brizal.">Buscarla en Plane</button><button class="btn g" data-ok="Se quita de Inicio…|Quitado de Inicio. En Plane sigue lo que ya estaba.|Te sigue esperando.">Entendido</button><p>El encargo pide solo lo que no está.</p></div>
<div class="yes" data-for="hecho">{SIG}<button class="btn g" data-say="Aquí se abre Plane, en el cartel del taller.">Abrir Plane</button></div></section>'''
FILA = f'<button class="row" data-id="copia"><span class="th dos">{lg("l-lumbre", 40)}{lg("l-brizal", 40)}</span><span><b>{PIEZA}, para dos clientes más</b><small>Tu agente ha preparado {NUM} tareas</small></span>{lg("a-tareas", 26)}</button>'

CSS = (AQUI / "agentes_cambios.css").read_text(encoding="utf-8")
JS = (AQUI / "agentes_cambios.js").read_text(encoding="utf-8")
body = pc.inicio.replace('<div class="stage on-blue">', '<div class="stage on-blue">' + CUB, 1).replace('<div class="rows now">', '<div class="rows now">' + FILA, 1).replace("Te esperan seis cosas", "Te esperan siete cosas", 1)
pc.page("cambios.html", "Ocho tareas preparadas · OikSys", body, css=CSS, js=JS)
print("cambios.html")
