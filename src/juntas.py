"""juntas.html: every drawn screen beside how it is today. The sentences come from the list of each group (clientes, administracion, primer-dia, agentes, equipo, mensajes, ayuda, nuestra, ensenar .json); here is said which ones are seen large, in what order, and which are a state of another.
python3 juntas.py            the page
python3 juntas.py lista      what fotos/juntas.sh has to photograph"""
import json
import pathlib
import re
import sys
import pc

AQUI = pathlib.Path(__file__).resolve().parent
OUT, PORTAL, HOME = AQUI.parent, AQUI.parent.parent, pathlib.Path.home()
T = {x["abre"]: x for g in ("nuestra", "ensenar", "clientes", "administracion", "primer-dia", "agentes", "equipo", "mensajes", "ayuda") for x in json.loads((AQUI / f"{g}.json").read_text(encoding="utf-8"))}
CL = "img/pc-light-cliente.png"
# Decided by the Home chat on 31 December, at 19:20, inside «de forma autónoma, sin depender de mí»: they were built that night as they are drawn. In the agency since 7:32 on 1 January, and the mail of the invitation and the page of opening an account (#700) since 14:02.
CUANDO = {"8": ("Dibujada y construida el 1 de enero", []), "6": ("Una idea para ti. No se construye sin tu sí", []), "7": ("Otra idea para ti. No se construye sin tu sí", []), "1": ("En la agencia desde el 1 de enero", []), "2": ("En la agencia desde el 1 de enero", []), "3": ("En la agencia desde el 1 de enero", []),
          "4": ("En la agencia desde el 31 de diciembre", []), "5": ("En la agencia desde el 1 de enero. Lo echaron en falta tres agentes que pasaron un día como Marta, Bea y Nora, y otro que miró todas las páginas seguidas", [])}
# group, its place in CUANDO, and its screens: (page, its other states, the picture of today when it is not the one of the list)
G = [
    ("De mi página a la nuestra", "6", [
        ("nuestra-compartir.html", [], None),
        ("nuestra-encontrar.html#la-mia", [], None),
        ("nuestra-mes.html", [], None)]),
    ("Enseñársela al cliente", "7", [
        ("ensenar.html", ["ensenar.html#boton", "ensenar.html#la-tiene"], None),
        ("ensenar.html#contesta", ["ensenar.html#cambio"], None)]),
    ("La puerta", "8", [
        ("entrar.html", ["entrar.html#cara", "entrar.html#no", "entrar.html#mal", "entrar.html#codigo"], None)]),
    ("Clientes y Aplicaciones", "1", [
        ("clientes.html", ["clientes.html#q=ines", "clientes.html#nuevo=Mes%C3%B3n%20Migas", "clientes.html#archivados"], None),
        ("oficina.html", ["oficina.html#vacia", "primer-dia.html#b=plotter"], None),
        ("aplicaciones.html", ["aplicaciones.html#sin-conectar", "aplicaciones.html#nada", "aplicaciones.html#m-cara"], None)]),
    ("Administración", "2", [
        ("administracion.html", ["administracion.html#baja", "administracion.html#sin-mirar"], None),
        ("administracion.html#luis", ["administracion.html#bruno", "administracion.html#quitar-cliente"], None),
        ("administracion.html#aplicaciones", [], None),
        ("administracion.html#plane-parado", [], None),
        ("administracion.html#puestos", ["administracion.html#puesto"], None),
        ("administracion.html#registro", [], None)]),
    ("Tu perfil y el primer día", "3", [
        ("perfil.html", ["perfil.html#recien", "perfil.html#plane-parado", "agentes.html#mio"], None),
        ("correo.html", [], None),
        ("cuenta.html", ["cuenta.html#ventana", "cuenta.html#no-ha-podido", "cuenta.html#sin-cara", "cuenta.html#contrasena", "cuenta.html#codigos", "cuenta.html#usado"], None),
        ("primer-dia.html", ["primer-dia.html#b=plotter", "clientes-vacio.html"], None),
        ("cliente-nuevo.html", ["cliente-nuevo.html#sin-agente", "diez-datos-nuevo.html#primero"], None)]),
    ("Lo que traen los agentes", "4", [
        ("cambios.html#leer", ["cambios.html#esperando", "cambios.html#a-medias", "cambios.html#mas-adelante", "cambios.html#deshacer"], "hoy/ya-cambios.png"),
        ("diez-datos.html#cuarto", ["diez-datos.html#primero", "diez-datos.html#reciente", "diez-datos.html#final"], "hoy/ya-diez-datos.png"),
        ("conversacion.html#te-toca", ["conversacion.html#guardar", "conversacion.html#visto", "conversacion-cliente.html#te-toca"], "hoy/ya-conversacion.png"),
        ("agentes.html#todos", ["agentes.html#bea", "agentes.html#apagadas"], "hoy/ya-agentes.png")]),
    ("Añadido el 31 de diciembre", "5", [
        ("cliente-mensajes.html#ya", ["cliente-mensajes.html#ninguno"], None),
        ("inicio-fuera.html#c=pago", ["inicio-fuera.html#c=invitaciones", "inicio-fuera.html#c=respuesta"], None),
        ("cliente-equipo.html#tres", ["cliente-equipo.html#tres.luis", "cliente-equipo.html#nueve", "cliente-equipo.html#uno", "cliente-equipo.html#solo"], None),
        ("administracion.html#baja-cliente", [], None),
        ("administracion.html#empresa", ["administracion.html#empresa-cambiando"], None),
        ("agentes.html#mio-correo", ["agentes.html#leido"], None),
        ("perfil.html#sin-agente", ["perfil.html#sin-agente-claude"], None),
        ("ayuda.html", ["ayuda.html#iphone", "ayuda.html#sitios", "ayuda.html#video", "ayuda.html#contar"], None),
        ("perfil.html#permisos", [], None),
        ("oficina.html#pocas", [], None)]),
]
# what exists today and changes place or goes away: his yes covers it, so he reads it beside the screen
VA = {"nuestra-compartir.html": "<strong>La pregunta para ti:</strong> ¿te parece bien que cada uno comparta con su grupo sin preguntar, y que solo «Toda la agencia» necesite el sí de quien administra? Es lo que te recomiendo.",
      "ensenar.html": "<strong>La pregunta para ti:</strong> ¿lo construimos? Yo te recomiendo que sí, solo con correo, y que lo que conteste Inés no apruebe nada: aprueba siempre alguien de la agencia.",
      "oficina.html": "Antes salía como un cliente, y tres agentes que hacían de empleados nuevos no la habrían buscado ahí. Yo la pondría además en la barra de arriba. Se ha construido sin eso, porque la barra la aceptaste con tres palabras.",
      "aplicaciones.html": "«Menú completo» ya no es una página: lo que tenía está aquí y en el menú de tu cara.",
      "perfil.html": "Se ha ido «Colores», porque el portal lleva siempre los de OikSys, y «Tu menú», porque ya no hay menú lateral. «Qué ve cada puesto» está en Administración.",
      "administracion.html#puestos": "«Ajustes» ya no está: lo que tenía está en Puestos y en Agentes."}
# What is really in the agency that Jorge opens: its address there (null if no address opens it for him) and, if it is not seen at once, what has to happen before. Opened one by one at 7:34 to 8:05 on 1 January.
AG, _YA = "https://development.tail225518.ts.net:8491", AQUI / "en-la-agencia.json"
YA = json.loads(_YA.read_text(encoding="utf-8")) if _YA.exists() else {}
# Built and joined, and not in the agency until its next update: page → its sentence. Then it goes to en-la-agencia.json.
PRONTO = {"entrar.html": "<strong>Ya está construida, y te llega con la siguiente actualización.</strong> Si entras con la cara, solo la verás la primera vez: después, al pulsar «Entrar», tu aparato te la pide directamente. Y en oscuro ya se leen los nombres «Correo» y «Contraseña», que hoy casi no se ven."}
# How the two of #700 came out, photographed in the trial of whoever built them: (picture in img/juntas, its size, title, what to know)
HECHAS = {"correo.html": [("hecha-correo", (1440, 900), "El correo que llega", "En el móvil se lee igual. Falta lo que el dibujo ya dejaba para después: que Marta escriba una línea y que salga su foto.")],
          "cuenta.html": [("hecha-cuenta", (3440, 1409), "Abrir la cuenta", "Con la cara, la huella o el PIN."),
                          ("hecha-sin-cara", (3440, 1409), "Su ordenador no puede", "Con una contraseña y un código del móvil."),
                          ("hecha-usado", (3440, 1409), "El enlace ya no sirve", "El botón dice «Entrar en el portal», sin el nombre de la empresa.")]}
slug = lambda a: re.sub(r"[^a-z0-9]+", "-", a.replace(".html", "").replace("%C3%B3", "o").replace("%20", "-").lower()).strip("-")
G = [(g, s, [(a, [o for o in otros if o in T], h or T[a].get("hoy")) for a, otros, h in ps if a in T]) for g, s, ps in G]
PARES = [(g, s, *p) for g, s, ps in G for p in ps]
# what an agent adds to its list and has no place above goes under the last screen of the same page, so that nothing is lost
for a in [a for a in T if a not in {x for _, _, m, o, _ in PARES for x in [m, *o]}]:
    next((p for p in reversed(PARES) if p[2].split("#")[0] == a.split("#")[0]), PARES[-1])[3].append(a)


def ruta(h):
    """Where the picture of today really is."""
    return HOME / h[2:] if h.startswith("~/") else (OUT if h.startswith("img/") else PORTAL) / h


hoy = lambda h: "hoy-" + slug(pathlib.Path(h).stem)
if sys.argv[1:] == ["lista"]:
    print(json.dumps({"dibujo": [[slug(a), a] for _, _, a, o, _ in PARES for a in [a, *o]], "hoy": {hoy(h): str(ruta(h)) for *_, h in PARES if h}}))
    sys.exit()

N = len(PARES)
img = lambda n, alt: f'<img src="img/juntas/{n}.webp" alt="{alt}" width="1720" height="704" loading="lazy">'
cuando = lambda s: "".join(f'<p class="cuando"><time>{d}</time><time>{h}</time><span>{q}</span></p>' for d, h, q in CUANDO[s][1])
mapa = "".join(f'<section><div><h2 class="h2">{g}</h2><p>{CUANDO[s][0]}</p>{cuando(s)}</div><ul>' + "".join(f'<li><a href="#{slug(a)}">{img(slug(a), "")}<b>{T[a]["titulo"]}</b>{"<small>Ya en la agencia</small>" if a in YA else "<small>Construida. Falta ponerla en la agencia</small>" if a in PRONTO else ""}</a></li>' for a, _, _ in ps) + "</ul></section>" for g, s, ps in G)


def par(i, g, s, a, otros, h):
    x = T[a]
    ir = lambda j, t: f'<a href="#{slug(PARES[j][2])}">{t}</a>' if 0 <= j < N else ""
    antes = f'<a href="img/juntas/{hoy(h)}.png">{img(hoy(h), "Antes" if a in YA else "Hoy")}</a>' if h else f'<p class="nada">{x["por_que"]}</p>'
    mas = "".join(f'<li><a href="{o}">{img(slug(o), "")}<b>{T[o]["titulo"]}</b><small>{T[o]["cambia"]}</small></a></li>' for o in otros)
    hechas = "".join(f'<li><a href="img/juntas/{n}.png"><img src="img/juntas/{n}.png" alt="" width="{w}" height="{al}" loading="lazy"><b>{t}</b><small>{q}</small></a></li>' for n, (w, al), t, q in HECHAS.get(a, []))
    return f'''<section class="par" id="{slug(a)}"><header><div><p class="donde">{g} · {i + 1} de {N}</p><h2 class="big">{x["titulo"]}</h2><p>{x["cambia"]}</p>{f'<p class="va">{VA[a]}</p>' if a in VA else ""}{f'<p class="va"><strong>En la agencia.</strong> {YA[a][1]}</p>' if a in YA and YA[a][1] else ""}{f'<p class="va">{PRONTO[a]}</p>' if a in PRONTO else ""}</div><nav>{ir(i - 1, "Anterior")}{ir(i + 1, "Siguiente")}<a href="#todas">Todas</a>{f'<a href="{a}">Abrir el dibujo</a><a class="btn p" href="{AG}{YA[a][0]}" target="agencia">Abrirla en la agencia</a>' if a in YA and YA[a][0] else f'<a class="btn p" href="{a}">{"Abrir el dibujo" if a in YA or a in PRONTO else "Abrirla y probarla"}</a>'}</nav></header>
<div class="dos"><figure><figcaption>{"Construida, el 31 por la mañana" if s == "4" else "Antes" if a in YA else "Hoy"}</figcaption>{antes}</figure><figure><figcaption>Dibujada</figcaption><a href="{a}">{img(slug(a), "Dibujada")}</a></figure></div>{f'<h3>Así ha quedado</h3><ul class="mas">{hechas}</ul>' if hechas else ""}{"<h3>Cómo se dibujó lo demás</h3>" if hechas and mas else ""}{f'<ul class="mas">{mas}</ul>' if mas else ""}</section>'''


SIN = [a for _, s, a, _, _ in PARES if s in "67"]  # drawn, and nobody has built them yet
FALTAN = [a for _, _, a, _, _ in PARES if a not in YA and a not in SIN]
assert len(YA) + len(FALTAN) + len(SIN) == N and set(YA) <= {x[2] for x in PARES}, "a screen of en-la-agencia.json is not seen large"
assert set(PRONTO) == set(FALTAN), "a screen that is not in the agency does not say when"
ENTRA = f"{len(YA)} de estas {N} pantallas ya están en la agencia: lo pone debajo de cada una. <strong>Entra primero en <a href=\"{AG}/\" target=\"agencia\">la agencia</a></strong>, y cada enlace te lleva justo a la suya. Las cinco primeras son dos ideas sin construir. La sexta está construida, y llega con la siguiente actualización."
body = f'''<main class="jt"><div id="todas"><header><div><h1 class="big">Lo que faltaba del portal</h1><p>{ENTRA}</p></div><p>Pulsa una y la ves al lado de como era antes. Con las flechas ← → pasas a otra.<br>Desde ahí la abres en la agencia.</p><p class="pide"><strong>¿Algo no te gusta?</strong><br>Dilo en la ficha de Orca o en el chat, y se cambia.</p></header>{mapa}</div>
{"".join(par(i, *p) for i, p in enumerate(PARES))}<p class="pie">También: <a href="aprendido.html">lo que he copiado de otros</a> y <a href="antes.html">lo de antes</a>.</p></main>
<script>addEventListener('keydown',e=>{{const d={{ArrowRight:1,ArrowLeft:-1}}[e.key];if(!d||e.altKey||e.ctrlKey||e.metaKey)return;const s=[document.getElementById('todas'),...document.querySelectorAll('.par')],y=scrollY+60;let i=s.findLastIndex(x=>x.offsetTop<=y);i=Math.max(0,Math.min(s.length-1,i+d));e.preventDefault();s[i].scrollIntoView()}})</script>'''
CSS = """
html{scroll-padding-top:var(--top)}#todas li small{display:block;font-size:15px;margin-top:3px;color:light-dark(#0047ff,#19e3f0)}.jt{padding:0 var(--pad)}.jt img{display:block;width:100%;height:auto;background:var(--soft)}.jt a:hover b,.jt nav a:not(.btn):hover{text-decoration:underline;text-underline-offset:4px}
#todas>header{display:flex;align-items:end;gap:20px 64px;flex-wrap:wrap;padding:26px 0 24px}#todas>header>div{margin-right:auto}#todas h1{font-size:clamp(38px,2.5vw,86px);margin-bottom:12px}#todas>header p{font-size:19px;color:var(--ink2)}#todas>header>div p{max-width:88ch}#todas>header p a{text-decoration:underline;text-underline-offset:4px}#todas>header strong{color:var(--ink)}#todas .pide{color:var(--ink);padding-left:22px;border-left:4px solid var(--blue)}
#todas>section{display:grid;grid-template-columns:calc(var(--c1) - var(--pad)) 1fr;gap:20px 36px;padding:18px 0 20px;border-top:1px solid var(--line)}#todas section p{color:var(--ink2);margin-top:6px}#todas .cuando{display:grid;grid-template-columns:52px 50px 1fr;gap:0 6px;font-size:16px;line-height:1.3;margin-top:7px}#todas .cuando time{font:500 14px/1.5 var(--mono)}#todas .cuando span{color:var(--ink)}#todas ul{display:grid;grid-template-columns:repeat(6,1fr);gap:18px 24px}#todas b{display:block;margin-top:9px;font-weight:620;line-height:1.25}
.par{padding:30px 0 40px;border-top:1px solid var(--line);min-height:calc(100vh - var(--top))}.par>header{display:flex;align-items:end;gap:16px 48px;flex-wrap:wrap;margin-bottom:22px}.par>header>div{margin-right:auto}.par h2{font-size:clamp(32px,1.9vw,64px);margin:6px 0 8px}.par header p{font-size:21px;color:var(--ink2);max-width:120ch}.par .donde{font-size:16px}.par header .va{color:var(--ink);margin-top:4px}.par header .va a{text-decoration:underline;text-underline-offset:4px}.par nav{display:flex;align-items:center;gap:26px;font-weight:620}
.dos{display:grid;grid-template-columns:1fr 1fr;gap:24px}.par figcaption{font-weight:700;padding-bottom:9px}.dos figure>a,.dos .nada{display:block;aspect-ratio:3440/1409;background:var(--soft);overflow:hidden}.dos figure>a img{height:100%;object-fit:contain;object-position:left top}.dos .nada{display:grid;place-items:center;text-align:center;text-wrap:balance;font-size:25px;color:var(--ink2);padding:0 14%}.dos figure:last-child>a{outline:2px solid var(--blue);outline-offset:-1px}
.pie{padding:26px 0 60px;border-top:1px solid var(--line);color:var(--ink2)}.pie a{text-decoration:underline;text-underline-offset:4px}.par h3{font-size:23px;font-weight:700;margin-top:30px}.par h3+.mas{margin-top:14px}.mas{display:grid;grid-template-columns:repeat(4,1fr);gap:24px;margin-top:26px}.mas b{display:block;margin-top:10px;font-weight:650;font-size:18px}.mas small{display:block;margin-top:2px;max-width:60ch}
@media (max-width:1700px){#todas ul{grid-template-columns:repeat(3,1fr)}#todas>section{grid-template-columns:1fr}}@media (max-width:820px){#todas ul,.dos,.mas{grid-template-columns:1fr}.par nav a:not(.btn){display:none}}
"""
pc.page("juntas.html", "Lo que faltaba del portal · OikSys", body, extra=" ", css=CSS)
print("juntas.html", N, "pantallas,", len(T), "en las listas")
