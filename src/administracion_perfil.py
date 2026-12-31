"""Mi perfil (perfil.html, Bea looks). Takes the faces, the layers and the programs of administracion.py. python3 administracion_perfil.py"""
import muestra as M
import pc
import administracion as ad
import clientes_datos as K
from pc import use, lg, ico, fc, ag, sg

L = M.CLIENTES
AG = '''<p class="h2">Tu agente</p><p>Lee lo que tú puedes ver y te propone. No aprueba ni envía nada: decides tú.</p><ul><li><time>10:02</time><span>Ha escrito la respuesta para Luis.</span></li><li><time>9:40</time><span>Propone pasar una tarea al lunes.</span></li><li><time>9:38</time><span>Ha leído lo que sabemos de Obrador Lumbre.</span></li></ul><a class="lk" href="perfil.html#agente">Lo que le dejas, y cortarlo</a>'''
# What an agent can be given today, all of it: the program with its mark, and under it each thing with the words of its card and whether Bea gives it.
# Each line is one yes. The button of a group gives what is written under it, and never what goes «aparte».
DEJA = [("leer", "Leer", "Lo que lea puede quedar en el chat.", [
            ("inicio", "Inicio", "a-inicio", [("Leer lo que te espera en Inicio y qué ha pasado con lo que te preparó", 1)]),
            ("buscar", "Búsqueda", "a-buscar", [("Buscar en OikSys lo mismo que encuentras tú", 0)]),
            ("citas", "Citas", "a-citas", [("Ver la fecha y hora de la próxima cita de un cliente", 1)]),
            ("plane", "Plane", "a-tareas", [("Ver tus tareas abiertas con cliente, estado y fecha", 1)]),
            ("slack", "Slack", "a-slack", [("Leer lo que se ha dicho en los últimos 7 días en un canal tuyo", 0)]),
            ("buzon", "Buzón", "a-buzon", [("Leer en tu correo lo que te ha escrito alguien en los últimos 90 días", 0, "aparte")])]),
        ("preparar", "Preparar cambios", "Lo revisas y lo apruebas tú, en Inicio.", [
            ("citas", "Citas", "a-citas", [("Preparar una cita nueva con un cliente", 1), ("Preparar un cambio de día u hora de una cita", 1)]),
            ("plane", "Plane", "a-tareas", [("Preparar una tarea nueva para otra persona", 0), ("Preparar tareas tuyas para darlas por terminadas", 1), ("Preparar tareas tuyas para pasarlas a otra persona", 0), ("Preparar copias de una pieza para otros clientes", 0)]),
            ("buzon", "Buzón", "a-buzon", [("Preparar la respuesta a un correo", 0, "lee"), ("Preparar un correo nuevo a un contacto de un cliente, o a quien te haya escrito", 0)]),
            ("telegram", "Telegram", "a-telegram", [("Preparar un mensaje de Telegram para alguien de la empresa", 0)]),
            ("slack", "Slack", "a-slack", [("Preparar un mensaje tuyo en un canal", 0)])])]
APPS = [("a-campanas", "Campañas", "Ves las piezas, subes versiones y las apruebas"), ("a-citas", "Citas", "Ves, apuntas y anulas citas"), ("a-tareas", "Plane", "Ves tus tareas"), ("a-tiradas", "Tiradas", "La usas"), ("a-buzon", "Buzón", "Tu correo, con lo que te prepara tu agente"), ("a-telegram", "Telegram", "Tus avisos, y mensajes a la empresa")]
HOY = [("10:02", "Ha escrito la respuesta para Luis", "Espera tu sí", "index.html#c=pregunta", fc("luis", 52)), ("9:40", "Propone pasar una tarea al lunes", "Espera tu sí", "index.html#c=fotos", lg("a-tareas", 52)),
       ("9:38", "Ha leído lo que sabemos de Obrador Lumbre", "Dos veces hoy", "cliente.html", lg("l-lumbre", 52))]

# Why each one is open: the words of the product (es-profile.js), with invented dates.
POR = {"Campañas": "Por tu puesto", "Citas": "Por tu puesto", "Plane": "Por tu puesto", "Tiradas": "Te la dio Marta el 3 de diciembre", "Buzón": "Te lo dio Marta el 12 de noviembre", "Telegram": "Por ser del equipo", "Slack": ""}


def muro(x):
    """A client on the wall: its logo and its name under it."""
    return uno(x).replace("</a>", f'<b>{x["n"]}</b></a>')


def permisos():
    """The second page: what is seen, what is opened and why, what is not, and whom to ask."""
    abre = APPS + [("a-slack", "Slack", "Quién entra se decide allí")]
    return f'''<section class="p2" hidden aria-label="Qué puedes ver y por qué"><nav class="y-tabs" aria-label="Mi perfil"><a href="perfil.html">Mi perfil</a><a href="#permisos" aria-current="page">Qué puedes ver y por qué</a></nav>
<div class="p2s"><section><h2 class="big">Ves los {len(K.todos())} clientes</h2><p class="lin">Por tu puesto: los ve todo el equipo. También lees <a href="oficina.html">La oficina</a>.</p><div class="p2l">{"".join(map(muro, K.todos()))}</div></section>
<section><h2 class="big">Y abres siete programas</h2><ul class="p2a">{"".join(f'<li><a href="#" data-say="Aquí se abre {n}.">{lg(i, 60)}<span><b>{n}</b><small>{t}</small></span><i>{POR[n]}</i></a></li>' for i, n, t in abre)}</ul>
<div class="p2n">{fc("marta", 72)}<p><b>No abres Canales ni Anuncios.</b>¿Te falta algo? Pídeselo a Marta.</p></div></section></div></section>'''


def uno(x):
    """The logo of a client, or its letter, as in the lists. The five of the sample open their page."""
    d = lg(x["l"], 40) if x["l"] else f'<span class="lg no" style="--s:40px;--c:{x["c"]}">{x["n"][0]}</span>'
    ir = f'href="{pc.PC(x["id"])}"{pc.SAY(x["id"])}' if x["id"] in L else f'href="#" data-say="Aquí se abre {x["n"]}."'
    return f'<a {ir} title="{x["n"]}" aria-label="{x["n"]}">{d}</a>'


def linea(de, t, on, como=""):
    """One yes. The first word is the same in most of them, so what tells them apart is what stands out."""
    verbo, resto = t.split(" ", 1)
    dice = "Se decide aparte, porque es tu correo." if como == "aparte" else ""
    return f'<li><button class="sw" aria-pressed="{"true" if on else "false"}" data-deja="{t}" data-de="{de}"{f" data-{como}" if como else ""}><span>{verbo} <b>{resto}</b><small{"" if dice else " hidden"}>{dice}</small></span><i></i></button></li>'


def grupo(g, n, nota, programas):
    """Closed, it says how many are given and in which programs. Open, each program once, with its mark and what is of it."""
    prs = "".join(f'<li class="pr" data-app="{n1}"><span title="{n1}">{lg(m, 44)}</span><ul aria-label="{n1}">{"".join(linea(i, *x) for x in ls)}</ul></li>' for i, n1, m, ls in programas)
    return f'<details class="gr" id="{g}"><summary><h3>{n}</h3><span class="cu"></span><small class="en"></small>{ico("atras")}</summary><div class="cab"><p>{nota}</p><button class="btn o" data-todo></button></div><p class="queda" role="status" hidden></p><ul class="prs">{prs}</ul></details>'


body = f'''<div class="mio"><aside class="id on-blue" aria-label="Tú">{pc.BRAND}<div class="in"><span class="cara">{fc("bea", 240)}</span><h1 class="big">Bea Soto</h1><p>Equipo</p>
<div class="foto"><button class="btn g" data-pon data-say="Aquí eliges una foto de tu ordenador y la encuadras.">Cambiar la foto</button><button class="btn g" data-inis>Mejor, mis iniciales</button><small>Las ve el equipo. Un cliente, nunca.</small></div>
<div class="modo" role="group" aria-label="Claro u oscuro"><button data-modo="light">{ico("sol")}Claro</button><button data-modo="dark"><i class="luna"></i>Oscuro</button></div>
<div class="fin"><button data-say="Aquí se abre tu cuenta: la contraseña y el segundo factor.">Contraseña y segundo factor</button><button data-say="Aquí se cierra la sesión.">{ico("salir")}Cerrar sesión</button><button class="cod" data-say="Aquí se abre el código de OikSys, el de esta versión.">Código de esta versión</button></div></div></aside>
<main class="cen"><header class="hd">{pc.nav("perfil")}</header>
<section class="agente" id="agente"><div class="con"><div class="sig">{ag(200)}</div><div><h2 class="big">Tu agente te propone dos cosas</h2><p class="lin">«Claude Code». Entró hoy a las 10:02, y lo conectaste el 2 de noviembre.</p></div>
<ul class="hoy">{"".join(f'<li><a href="{h}"><time>{t}</time>{p}<span><b>{a}</b><small>{b}</small></span></a></li>' for t, a, b, h, p in HOY)}</ul>
<a class="todo" href="agentes.html#mio"><span><b>Todo lo que ha hecho</b><small>Qué clientes ha consultado, qué ha pedido cambiar y qué contestaste tú</small></span></a></div>
<div class="sin" hidden><div class="sig">{ag(200)}</div><div><h2 class="big">¿Qué programa usas?</h2><p class="lin">Tu agente es tu programa de inteligencia artificial, con tu cuenta. Lee lo que tú ves y te propone: decides tú.</p></div>
<p class="alli">Se conecta desde el ordenador donde lo usas. Abre allí esta página.</p>
<ul class="cual">
<li data-prog="claude"><span class="ven" aria-hidden="true"><i>Claude</i><u></u><u></u><b></b></span><h3>Claude</h3><p>La aplicación de tu ordenador</p><button class="btn o">Descargar para Claude</button></li>
<li data-prog="chatgpt"><span class="ven" aria-hidden="true"><i>chatgpt.com</i><u></u><u></u><b></b></span><h3>ChatGPT</h3><p>En el navegador, en chatgpt.com</p><button class="btn o" data-say="Aquí se abre la guía de ChatGPT, con la dirección para copiar.">Ver los pasos</button></li>
<li data-prog="terminal"><span class="ven ter" aria-hidden="true"><i>Terminal</i><code>$ claude</code></span><h3>El terminal</h3><p>Con Claude Code o Codex. Si no sabes qué es, no es el tuyo</p><button class="btn o">Ver la línea</button></li></ul>
<section class="pasos" hidden tabindex="-1" aria-live="polite"></section></div></section>
<section class="sec deja" id="deja"><header><h2 class="h2">Lo que le dejas</h2><p><b>Nunca</b> aprueba, envía ni borra. Y nunca ve más que tú.</p></header><div class="grs">{"".join(grupo(*g) for g in DEJA)}</div>
<div class="corta"><p>Si lo cortas, deja de entrar al momento. Para volver tendrás que conectarlo otra vez.</p><div class="do"><button class="btn o" data-corta>Cortar mi agente</button></div></div></section></main>
<aside class="know puedo" aria-label="Lo que puedes abrir">{ad.me("bea")}<div class="sc"><h2 class="h2">Ves los {len(K.todos())} clientes</h2><div class="cinco">{"".join(map(uno, K.todos()))}</div>
<h2 class="h2 dos2">Y abres</h2><ul class="abro">{"".join(f'<li><a href="#" data-say="Aquí se abre {n}.">{lg(i, 56)}<span><b>{n}</b><small>{t}</small></span></a></li>' for i, n, t in APPS)}<li><a href="#" data-say="Aquí se abre Slack.">{lg("a-slack", 56)}<span><b>Slack</b><small>Quién entra se decide allí</small></span></a></li></ul>
<div class="pide1">{fc("marta", 56)}<p><b>¿Te falta algo?</b><br>Pídeselo a Marta: administra ella.</p></div>
<p class="p2v"><a href="#permisos">Qué puedes ver y por qué</a></p><p data-parado hidden></p>
<h2 class="h2 dos2">Lo que se guarda de ti</h2><ul class="guar"><li>Tu nombre, tu correo y tu puesto</li><li data-foto>Tu foto</li><li>Si lo ves claro u oscuro</li><li>De qué cliente ha leído tu agente, y cuándo. También lo ve quien administra</li></ul></div></aside>{permisos()}</div>{ad.layers("bea", AG, False)}{pc.TABS}'''.replace("Pídeselo a Marta: administra ella.", "Pídeselo a Marta, que administra.")

if __name__ == "__main__":
    rd = lambda n: (pc.AQUI / n).read_text(encoding="utf-8")
    # de administracion.css, solo la capa de la cara
    shared = "\n".join(x for x in rd("administracion.css").split("\n") if x.startswith((".pop.yo", ".falta")))
    pc.page("perfil.html", "Mi perfil · OikSys", body, css=shared + rd("administracion-perfil.css"), js=rd("administracion-perfil.js"))
    print("ok perfil.html")
