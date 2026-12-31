"""From «my page» to «our page», three screens: nuestra-compartir.html (Nora shares it), nuestra-encontrar.html (Bea finds it and makes hers), nuestra-mes.html (Marta, a month later). Invented data. python3 nuestra.py
The page that Nora's agent made is drawn here in HTML and measured against its own width, so that it is the same one at any size."""
import re
import clientes_datos as K  # noqa: F401  the logos of the other clients
import muestra as M
import pc
from pc import fc, ag, ico, use, lg, sg
import administracion as AD
import clientes_comun as U

TODOS = {x["id"]: x for x in K.todos()}
# somebody who is not here yet: a shape without a face. It was a «+», and whoever saw it for the first time took it for a button
ALG = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="16.500" r="7"/><path d="M5.500 42c0-9.600 6.200-15 14.500-15s14.500 5.400 14.500 15z"/></svg>'
SEIS = ["lumbre", "papel", "brizal", "timon", "plazuela", "planta"]


def marca(c):
    x = TODOS[c]
    return lg(x["l"], 40) if x["l"] else f'<span class="lg no" style="--s:40px;--c:{x["c"]}">{x["n"][0]}</span>'


def pg(cl=SEIS, ya=2, cls="", reloj=False, t="Reunión de los lunes"):
    """The page: who is left to talk about. reloj: the one Bea made from it, with five minutes for each client."""
    li = "".join(f'<li class="{"ya" if i < ya else "va" if reloj and i == ya else ""}">{marca(c)}<span>{TODOS[c]["n"]}</span></li>' for i, c in enumerate(cl))
    n = len(cl) - ya
    cab = f'<b class="num rel">3:42</b><span class="pq">para {TODOS[cl[ya]]["n"]}</span>' if reloj else f'<b class="num">{n}</b><span class="pq">{"clientes" if n > 1 else "cliente"} por hablar</span>'
    return f'<span class="pg {cls}"><span class="q"><span class="pcab"><span class="t">{t}</span>{cab}</span><ul>{li}</ul></span></span>'


def fan(quien, cls=""):
    """The same page for somebody else, as whoever shares it may see it: its shape and a face, and nothing of what is inside."""
    cara = fc(quien, 100) if quien in M.PERSONAS else f'<span class="fc mas" style="--s:100px">{ALG}</span>'
    return f'<span class="pg fan {cls}"><span class="q"><span class="pcab"><span class="t">Reunión de los lunes</span><span class="num"></span><span class="pq"></span></span><ul>{"<li></li>" * 6}</ul></span>{cara}</span>'


def capas(p, agente, mas=""):
    a, rest = pc.LAYERS.split('<div id="ag"', 1)
    return (a + f'<div id="ag" popover class="pop"><p class="h2">Tu agente</p><p>{agente}</p></div>' + pc.yo(fc(p, 64), M.PERSONAS[p]["nombre"], p == "marta", 'href="#" data-say="Aquí se abre tu perfil. En esta muestra solo está el de Bea."')
            + rest[rest.index('<div class="toast"'):] + mas + pc.TABS.replace('data-p="bea"', f'data-p="{p}"').replace("#f-bea", f"#f-{p}"))


CSS = U.leer("nuestra.css")
JS = U.leer("nuestra.js")

# ---------------------------------------------------------------- 1. Nora shares it, from the page itself
nav = pc.nav("").replace("</nav>", '<a href="#" aria-current="page">Reunión de los lunes</a></nav>')
via = lambda *x: f'<span class="via">{"".join(x)}</span>'
LI, NO = '<i class="li"></i>', '<i class="li no"></i>'
MAS = f'<span class="fc mas" style="--s:72px">{ALG}</span>'  # whoever joins later
otros = "".join(f'<figure data-de="{k}">{fan(q)}<figcaption><span>{t}</span></figcaption></figure>' for k, q, t in (
    ("bea", "bea", "<b>Bea</b>, con sus clientes"), ("luis", "luis", "<b>Luis</b>, con los suyos"), ("marta", "marta", "<b>Marta</b>, con los suyos"), ("nuevo", "", '<b>Quien entre después</b><span class="s-eq"> en Equipo</span>')))
compartir = f'''<div class="co" data-op="equipo"><header class="hd">{pc.BRAND}{nav}{AD.me("nora")}</header>
<main class="cu"><div class="pre"><h1 class="big" id="t">¿Quién más la usa?</h1><p class="solo"><span id="est">Ahora solo la abres tú</span></p></div>
<div class="ops" role="radiogroup" aria-label="Con quién la compartes">
<div class="op" data-op="una" role="radio" aria-checked="false" tabindex="0"><b>Una persona</b><small>Elige quién. La tiene al momento</small>{via(fc("nora", 72), LI, '<span class="gr">' + "".join(f'<button data-una="{p}" aria-label="{M.PERSONAS[p]["nombre"]}" aria-pressed="false">{fc(p, 72)}</button>' for p in ("bea", "luis", "marta")) + "</span>")}</div>
<div class="op" data-op="equipo" role="radio" aria-checked="true" tabindex="0"><b>Equipo</b><small>La tienen al momento</small>{via(fc("nora", 72), LI, '<span class="gr">' + "".join(fc(x, 72) for x in ("bea", "luis")) + MAS + "</span>")}</div>
<div class="op" data-op="toda" role="radio" aria-checked="false" tabindex="0"><b>Toda la agencia</b><small>Antes, Marta la mira y dice que sí</small>{via(fc("nora", 72), LI, f'<span class="pu">{fc("marta", 72)}<i>¿?</i></span>', NO, '<span class="gr">' + "".join(fc(x, 72) for x in ("bea", "luis", "marta")) + MAS + "</span>")}</div></div>
<div class="ven"><figure class="mia">{pg()}<figcaption><span><b>Tú</b>, con tus clientes</span></figcaption></figure>{otros}</div>
<div class="fin"><p class="dice"><b>Cada uno la abre con sus clientes y sus permisos.</b> Tú no ves lo que le sale a cada uno.</p>
<div class="do"><button class="btn p" id="si">Compartirla con Equipo</button><button class="btn o" id="no">Ahora no</button><p class="seg">{fc("luis", 44)}<span>Si un día faltas, responde <b id="seg">Luis</b>. <button data-seg><u>Cambiar</u></button></span></p></div></div></main></div>
{capas("nora", "Ha hecho esta página con lo que le has pedido. No la comparte: eso lo decides tú.")}'''

# ---------------------------------------------------------------- 2. Bea finds it in Aplicaciones, and makes hers from it
ns, real = {}, pc.page
pc.page = lambda *a, **k: None  # Aplicaciones as it is drawn, without writing it again
exec(compile(U.leer("clientes_apps.py"), "clientes_apps.py", "exec"), ns)
pc.page = real
cab = re.search(r'<header class="hd">.*?</header>', ns["apps"], re.S).group(0)
lead = f'''<section class="k-lead on-blue nu"><header class="hd">{cab[len('<header class="hd">'):]}
<div class="enc"><p class="dequien">{fc("nora", 60)}<span><b>Nora Vidal</b> la comparte con Equipo desde hoy</span></p><h1 class="big">Reunión de los lunes</h1>
<div class="par2"><figure>{pg(ya=0, cls="v")}<figcaption>{fc("nora", 60)}<span><b>La de Nora</b><small>La usáis Nora, Luis y tú, cada uno con sus clientes</small></span><button class="btn w" data-say="Aquí se abre la de Nora, con tus clientes.">Abrirla</button></figcaption></figure>
<figure class="pide">{'<div class="hueco">' + ag(104) + '<h2>¿La quieres un poco distinta?</h2><textarea aria-label="Qué cambiarías">Con cinco minutos para cada cliente</textarea><button class="btn w" id="mia">Hacer la mía</button><p>Tu agente la hace a partir de esta. La de Nora se queda como está.</p></div>'}</figure>
<figure class="hecha">{pg(ya=2, cls="v", reloj=True, t="Reunión con reloj")}<figcaption>{fc("bea", 60)}<span><b>La tuya</b><small>Solo la ves tú</small></span><button class="btn w" data-say="Aquí se abre la tuya. Solo la ves tú.">Abrirla</button><button class="btn g" data-say="Aquí se elige con quién, igual que hizo Nora.">Compartirla</button></figcaption></figure></div>
<div class="fue">{ag(76)}<p><q>Con cinco minutos para cada cliente</q><small>Se lo pediste a tu agente. La hizo a partir de la de Nora, que no ha cambiado</small></p><button id="borra"><u>Borrar la mía</u></button></div></div></section>
'''
apps = re.sub(r'<section class="k-lead on-blue">.*?</section>\s*(?=<aside class="k-citas">)', lambda _: lead, ns["apps"], flags=re.S)
apps = apps.replace('<section class="k-res" aria-label="Otras">', f'<section class="k-res" aria-label="Otras"><a href="#" data-say="Aquí se abre Campañas.">{lg("a-campanas", 56)}<span><b>Campañas</b><small>No te espera ninguna pieza</small></span></a>')
apps = re.sub(r'<p><span class="k-b">Según su archivo, responde «Luis Pardo»</span>', f'<p class="hizo">{fc("luis", 36)}<span class="k-b">La hizo Luis Pardo. La usáis cuatro desde el 14 de diciembre</span>', apps)
apps = apps.replace("Cuéntale a tu agente qué necesitas y te ayuda a hacerla. ", "Cuéntale a tu agente qué necesitas. Antes de hacerla, mira si alguien ya la tiene. ")
assert "nu\"><header" in apps and "hizo" in apps and "mira si alguien" in apps

# ---------------------------------------------------------------- 3. Marta, a month later
SECS = "".join(f'<a href="administracion.html#{i}"{" aria-current=page" if i == "aplicaciones" else ""}>{t}</a>' for i, t in AD.SECS)
mes = f'''<div class="adm nm"><header class="hd">{pc.BRAND}{AD.nav("administracion", True)}{AD.me("marta").replace("<b>Miércoles</b>30 de diciembre", "<b>Viernes</b>29 de enero")}</header>
<nav class="secs" aria-label="Administración">{SECS}</nav>
<section class="scr"><aside class="gente"><div class="bar2"><h1 class="h2">Aplicaciones</h1><div class="f"><a href="administracion.html#aplicaciones">Todas</a><a href="administracion.html#aplicaciones">A mano</a><a href="#" aria-current="true">Hechas aquí</a></div></div>
<label class="ask1">{ico("buscar")}<input placeholder="Nora, reunión, precios…" aria-label="Busca una hecha aquí" autocomplete="off"></label><div class="lista"></div></aside>
<main class="abre"><h2 class="big" id="t"></h2><p class="regla">La que nadie abre en 60 días se apaga sola. No se borra: quien la hizo la vuelve a encender.</p><ul class="vivas"></ul><div class="apa"><p></p><div class="cua"></div></div></main>
<aside class="una" aria-label="La que has elegido"></aside></section></div>
<template id="mini">{pg(ya=0)}</template><template id="mini-nuria">{pg(["plazuela"], ya=0)}</template>
{capas("marta", "Lee lo que tú puedes ver. En Administración no entra: aquí solo decides tú.")}'''

if __name__ == "__main__":
    pc.page("nuestra-compartir.html", "Compartir una página · OikSys", compartir, css=CSS, js=JS + U.solo("nuestra-compartir.js"))
    pc.page("nuestra-encontrar.html", "Aplicaciones · OikSys", apps, css=U.leer("clientes_comun.css") + U.leer("clientes_apps.css") + CSS, js=U.leer("clientes_comun.js") + "\n" + U.solo("nuestra-encontrar.js"))
    pc.page("nuestra-mes.html", "Aplicaciones hechas aquí · OikSys", mes, css="".join(U.leer(f"administracion{x}.css") for x in ("", "-empresa")) + CSS, js=JS + U.solo("nuestra-mes.js"))
    print("ok", [(p, (pc.OUT / p).stat().st_size // 1024) for p in ("nuestra-compartir.html", "nuestra-encontrar.html", "nuestra-mes.html")])
