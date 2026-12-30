"""que-falla.html: los diez fallos, cada uno con su foto y lo que hace otro programa en el mismo sitio. python3 fallos.py"""
import pathlib
OUT = pathlib.Path(__file__).resolve().parent.parent
W = {"li-inbox.png": (1600, 924), "cu-task.png": (3314, 1648), "cu-mytasks.png": (2590, 1636), "needs-you.webp": (1400, 1120), "readme-hero.jpg": (1920, 1324), "orca-frame.png": (1820, 588), "movil-02-ficha-solo-deja-preguntar.png": (780, 1688), "movil-light-cliente-entera.png": (780, 2272)}


def crop(f, x, y, w, h, alt, link=""):
    iw, ih = W.get(f, (1440, 900))
    return f'<span class="crop" style="aspect-ratio:{w}/{h}"><img loading="lazy" src="img/{f}" alt="{alt}" style="width:{iw / w * 100:.2f}%;left:{-x / w * 100:.2f}%;top:{-y / h * 100:.2f}%"></span>'


F = [
    ("Nada dice qué va primero",
     "Once filas iguales, con once botones «Abrir». El cartel que se imprime mañana pesa lo mismo que una idea para la primavera.",
     crop("pc-light-inicio.png", 236, 60, 1204, 660, "Inicio de hoy: una lista de once filas iguales"),
     "Linear", "Separa lo importante («Priority») del resto, y cada aviso dice con una frase qué ha pasado.",
     crop("li-inbox.png", 400, 90, 830, 480, "Bandeja de Linear, con lo prioritario aparte")),
    ("El trabajo no se ve",
     "Abres un anuncio que espera tu visto bueno y lees «Ábrela para ver la imagen». La imagen existe: está en Campañas.",
     crop("pc-light-abre-pieza.png", 775, 90, 665, 330, "Un anuncio abierto en Inicio, sin su imagen"),
     "ClickUp", "La tarea lleva dentro su texto, su imagen y sus comentarios.",
     crop("cu-task.png", 60, 420, 1960, 1000, "Una tarea de ClickUp con su imagen dentro")),
    ("No hay personas",
     "Ni una cara, tampoco en la página donde se administran las personas. En Inicio no pone quién espera tu respuesta.",
     crop("pc-light-administracion.png", 236, 90, 1204, 480, "La página de personas, sin caras"),
     "ClickUp", "Cada comentario empieza por la cara de quien lo escribe.",
     crop("cu-task.png", 2070, 230, 1244, 760, "Comentarios de ClickUp, con la cara de cada persona")),
    ("Los agentes no se ven",
     "Es lo que distingue a OikSys, y en Inicio no aparecen. Solo salen en la ficha de un cliente, en una línea gris.",
     crop("movil-02-ficha-solo-deja-preguntar.png", 0, 1110, 780, 460, "Una línea gris dice qué miró el agente"),
     "Orca", "Cada bot tiene cara. Se ve qué te espera, qué está haciendo y qué ha terminado.",
     crop("needs-you.webp", 850, 60, 550, 520, "Panel de un bot de Orca")),
    ("La ficha de un cliente está vacía",
     "Abre con «Aún no hay nada escrito» y un párrafo sobre permisos. No dice con quién se habla ni enseña lo que le hacéis.",
     crop("pc-light-cliente.png", 470, 60, 970, 840, "La página de un cliente hoy"),
     "ClickUp", "En una sola página están los datos, el texto, la imagen y lo último que ha pasado.",
     crop("cu-task.png", 0, 0, 3314, 1648, "Una tarea de ClickUp entera")),
    ("La puerta tiene carácter y la casa no",
     "La entrada es azul, con letra grande y una promesa. Dentro no queda nada de eso.",
     crop("pc-light-inicio.png", 0, 0, 1440, 900, "Inicio de hoy, blanco y gris"),
     "OikSys, una pantalla antes", "Es la misma marca, y se nota que es vuestra.",
     crop("escuela-entrada.png", 0, 0, 1440, 900, "La página de entrada de OikSys, azul")),
    ("Todo es pequeño y sobra media pantalla",
     "Letra de 12 a 14 puntos, casi toda gris. Entre un nombre y su dato hay 500 puntos vacíos, y debajo, nada.",
     crop("pc-light-clientes.png", 236, 0, 1204, 900, "La lista de clientes, casi vacía"),
     "ClickUp", "En el mismo espacio saluda por el nombre y reparte cuatro bloques. También es gris, pero se usa entero.",
     crop("cu-mytasks.png", 0, 0, 2590, 1636, "Mis tareas en ClickUp")),
    ("Las aplicaciones son un índice",
     "Un nombre, un dibujo gris y una frase. Hay que leer para encontrar la que quieres.",
     crop("pc-light-menu.png", 236, 90, 1204, 480, "El menú de hoy, todo gris"),
     "Tu móvil", "Cada aplicación tiene su color y su dibujo. Así quedarían las vuestras.", "@apps"),
    ("Cada aplicación parece de otra casa",
     "Subir una pieza, elegir cliente y mover la fecha cambian de sitio y de forma en Campañas, Anuncios y Citas.",
     '<span class="tri">' + crop("pc-light-campanas.png", 236, 0, 1204, 225, "Cabecera de Campañas") + crop("pc-light-anuncios.png", 236, 0, 1204, 250, "Cabecera del panel de anuncios") + crop("pc-light-citas.png", 236, 0, 1204, 250, "Cabecera de Citas") + "</span>",
     "Orca", "Su guía fija la misma cabecera para todas las páginas: título, pestañas, filtros y la acción, siempre en su sitio.",
     crop("orca-frame.png", 0, 0, 1820, 588, "La cabecera común de Orca")),
    ("Buscar no encuentra el trabajo",
     "Buscas «Factura», que está en la lista de debajo, y sale «Sin resultados».",
     crop("agencia-05-buscar-una-tarea-sin-resultados.png", 640, 0, 800, 330, "La búsqueda no encuentra una tarea que está en la pantalla"),
     "@bt", "@bx", "@busca"),
]

import arte
from arte import use

APPS = [("tareas", "Plane"), ("campanas", "Campañas"), ("citas", "Citas"), ("anuncios", "Anuncios"), ("webs", "Webs"), ("tiradas", "Tiradas")]
apps = '<span class="appt">' + "".join(f'<span><i>{use("a-" + i)}</i>{n}</span>' for i, n in APPS) + "</span>"
W["buscar-a.png"] = (780, 1800)
W["pa-movil.png"] = (390, 2517)
W["pb-movil.png"] = (390, 2216)
F[9] = F[9][:3] + ("ClickUp", "Desde cualquier página busca en tareas, documentos, comentarios y personas (lo dice su ayuda, no tengo foto). Así quedaría en la dirección A.", crop("buscar-a.png", 0, 80, 780, 1010, "El buscador de la dirección A, con «roscon» escrito"))

CSS = '''
@font-face{font-family:Archivo;src:url(archivo.woff2) format("woff2");font-weight:100 900;font-stretch:62% 125%;font-display:swap}
:root{color-scheme:light;--ink:#0b0b0f;--ink2:#444a58;--bg:#fff;--soft:#f2f4f9;--blue:#0047ff;--hero:#0047ff;--edge:rgb(11 11 15/.14)}
@media (prefers-color-scheme:dark){:root{color-scheme:dark;--ink:#eff1f6;--ink2:#bcc2ce;--bg:#0f1014;--soft:#191b22;--blue:#7ea0ff;--hero:#0a36c4;--edge:rgb(255 255 255/.2)}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}body{margin:0;font:400 18px/1.42 Archivo,system-ui,sans-serif;color:var(--ink);background:var(--bg);-webkit-font-smoothing:antialiased}
h1,h2,h3,p{margin:0}a{color:inherit}svg{display:block;width:100%;height:100%}
.w{max-width:1240px;margin:0 auto;padding-inline:40px}
.big{font-weight:820;font-stretch:112%;letter-spacing:-.035em;line-height:1.02;text-wrap:balance}
header{background:var(--hero);color:#fff;padding:56px 0 60px}header h1{font-size:clamp(40px,6vw,76px);max-width:15ch}header p{font-size:22px;line-height:1.36;max-width:40ch;margin-top:24px}header a{display:inline-block;margin-top:26px;font-weight:600;text-underline-offset:4px}
.f{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:24px 40px;padding-top:76px;align-items:start}.f h2{grid-column:1/-1;font-size:clamp(29px,3.500vw,42px);display:flex;gap:18px;align-items:baseline}.f h2 b{color:var(--blue);font-variant-numeric:tabular-nums;min-width:1.1em}
.s{display:flex;flex-direction:column;gap:14px}.s h3{font-size:18px;font-weight:700}.s p{line-height:1.4;color:var(--ink2);text-wrap:pretty}.s .tx{min-height:104px}
.crop{display:block;position:relative;overflow:hidden;width:100%;border-radius:4px;box-shadow:0 0 0 1px var(--edge);background:#fff}.crop img{position:absolute;max-width:none;display:block}.tri{display:grid;gap:10px}
.appt{display:grid;grid-template-columns:repeat(3,1fr);gap:22px 12px;background:var(--soft);padding:26px 20px;border-radius:4px;font-weight:600;font-size:16px;text-align:center}.appt i{display:block;width:74px;height:74px;margin:0 auto 9px;border-radius:4px;overflow:hidden}
.why{padding-top:84px}.why h2{font-size:clamp(32px,4vw,52px);max-width:18ch}.why p{max-width:62ch;margin-top:18px;font-size:20px}
.tres{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:28px;margin-top:34px}.tres h3{font-size:22px;font-weight:700;margin-bottom:4px}.tres p{font-size:17px;margin:0 0 16px;min-height:76px;color:var(--ink2)}
.end{margin-top:90px;padding:56px 0 72px;background:var(--soft)}.end h2{font-size:clamp(30px,4vw,46px)}.go{display:flex;flex-wrap:wrap;gap:12px;margin-top:24px}.go a{display:inline-flex;align-items:center;min-height:52px;padding:10px 24px;font-weight:650;text-decoration:none;border-radius:3px;background:#0047ff;color:#fff}.go a.o{background:none;color:var(--ink);box-shadow:inset 0 0 0 1.5px currentColor}
.src{font-size:15px;color:var(--ink2);margin-top:34px;line-height:1.5}
@media (max-width:760px){.w{padding-inline:20px}header{padding:34px 0 38px}header p{font-size:19px}.f{grid-template-columns:minmax(0,1fr);gap:16px;padding-top:58px}.f h2{gap:12px}.s .tx{min-height:0}.s{gap:10px}.s+.s{margin-top:14px}.tres{display:flex;overflow-x:auto;margin-inline:-20px;padding-inline:20px;scroll-snap-type:x mandatory;scroll-padding:20px;gap:16px}.tres>div{flex:0 0 74vw;scroll-snap-align:start}.tres p{min-height:96px}.why p{font-size:18px}}
'''


def fault(n, t, a, ia, who, b, ib):
    ib = apps if ib == "@apps" else ib
    return f'<section class="f" id="f{n}"><h2 class="big"><b>{n}</b><span>{t}</span></h2><div class="s"><h3>Hoy</h3><p class="tx">{a}</p>{ia}</div><div class="s"><h3>{who}</h3><p class="tx">{b}</p>{ib}</div></section>'


body = f'''<header><div class="w"><h1 class="big">Por qué el portal no gusta</h1><p>De Orca copiamos el marco, que es discreto para dejar sitio a lo de dentro. Y dentro no pusimos nada.</p><a href="index.html">Ver los dos caminos que propongo</a></div></header>
<main class="w">{"".join(fault(i + 1, *f) for i, f in enumerate(F))}
<section class="why" id="skill"><h2 class="big">La misma página, sin guía de diseño y con ella</h2><p>Dos agentes iguales hicieron la página de un cliente con los mismos datos y el mismo encargo, en unos diez minutos cada uno. Uno llevaba la guía que propongo, y el otro no.</p>
<div class="tres"><div><h3>Hoy</h3><p>Lo que hay ahora en la muestra.</p>{crop("movil-light-cliente-entera.png", 0, 0, 780, 1688, "La página de un cliente hoy, en el móvil")}</div><div><h3>Sin guía</h3><p>Ya es mejor. Pero son filas iguales, y el cartel sale pequeño.</p>{crop("pa-movil.png", 0, 0, 390, 844, "La página hecha sin guía")}</div><div><h3>Con guía</h3><p>Una cosa manda, el trabajo se ve grande y solo destaca un botón.</p>{crop("pb-movil.png", 0, 0, 390, 844, "La página hecha con guía")}</div></div></section></main>
<div class="end"><div class="w"><h2 class="big">Y esto es lo que propongo</h2><div class="go"><a href="index.html">Los dos caminos</a><a class="o" href="a-inicio.html">A · La portada</a><a class="o" href="b-inicio.html">B · La conversación</a></div>
<p class="src">Las fotos de OikSys son de la muestra con datos inventados, del 30 de diciembre. Las de ClickUp salen de su ayuda pública: <a href="https://help.clickup.com/hc/en-us/articles/12157360089495">Mis tareas</a>, <a href="https://help.clickup.com/hc/en-us/articles/12724229385623-Intro-to-Inbox">bandeja</a> y <a href="https://help.clickup.com/hc/en-us/articles/6533695640343-Intro-to-Command-Center">búsqueda</a>. La de Linear, de <a href="https://linear.app/changelog/2026-09-03-priority-inbox">sus novedades</a>. Las de Orca, de <a href="https://github.com/stablyai/orca">su código público</a>.</p></div></div>'''
(OUT / "que-falla.html").write_text(f'<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Por qué el portal no gusta</title><style>{CSS}</style></head><body>{arte.sprite()}{body}</body></html>', encoding="utf-8")
print("que-falla.html")
