"""Mi perfil (perfil.html, Bea looks). Takes the faces, the layers and the programs of administracion.py. python3 administracion_perfil.py"""
import muestra as M
import pc
import administracion as ad
import clientes_datos as K
from pc import use, lg, ico, fc, ag, sg

L = M.CLIENTES
AG = '''<p class="h2">Tu agente</p><p>Lee lo que tú puedes ver y te propone. No aprueba ni envía nada: decides tú.</p><ul><li><time>10:02</time><span>Ha escrito la respuesta para Luis.</span></li><li><time>9:40</time><span>Propone pasar una tarea al lunes.</span></li><li><time>9:38</time><span>Ha leído lo que sabemos de Obrador Lumbre.</span></li></ul><a class="lk" href="perfil.html#agente">Lo que le dejas, y cortarlo</a>'''
# what each switch says, whether it is on, and its program: the company can stop one (perfil.html#plane-parado)
DEJA = [("Ver tus tareas de Plane", "Las abiertas, con su cliente y su fecha", 1, "plane"), ("Ver la próxima cita de un cliente", "El día y la hora, en Citas", 1, "citas"),
        ("Prepararte el cierre de una tarea", "Lo apruebas tú, en Inicio", 1, "plane"), ("Prepararte el traspaso de una tarea", "Lo apruebas tú, en Inicio", 0, "plane")]
APPS = [("a-campanas", "Campañas", "Ves las piezas, subes versiones y las apruebas"), ("a-citas", "Citas", "Ves, apuntas y anulas citas"), ("a-tareas", "Plane", "Ves tus tareas"), ("a-tiradas", "Tiradas", "La usas")]
HOY = [("10:02", "Ha escrito la respuesta para Luis", "Espera tu sí", "index.html#c=pregunta", fc("luis", 52)), ("9:40", "Propone pasar una tarea al lunes", "Espera tu sí", "index.html#c=fotos", lg("a-tareas", 52)),
       ("9:38", "Ha leído lo que sabemos de Obrador Lumbre", "Dos veces hoy", "cliente.html", lg("l-lumbre", 52))]


def uno(x):
    """The logo of a client, or its letter, as in the lists. The five of the sample open their page."""
    d = lg(x["l"], 40) if x["l"] else f'<span class="lg no" style="--s:40px;--c:{x["c"]}">{x["n"][0]}</span>'
    ir = f'href="{pc.PC(x["id"])}"{pc.SAY(x["id"])}' if x["id"] in L else f'href="#" data-say="Aquí se abre {x["n"]}."'
    return f'<a {ir} title="{x["n"]}" aria-label="{x["n"]}">{d}</a>'


body = f'''<div class="mio"><aside class="id on-blue" aria-label="Tú">{pc.BRAND}<div class="in"><span class="cara">{fc("bea", 240)}</span><h1 class="big">Bea Soto</h1><p>Equipo</p>
<div class="foto"><button class="btn g" data-pon data-say="Aquí eliges una foto de tu ordenador y la encuadras.">Cambiar la foto</button><button class="btn g" data-inis>Mejor, mis iniciales</button><small>Las ve el equipo. Un cliente, nunca.</small></div>
<div class="modo" role="group" aria-label="Claro u oscuro"><button data-modo="light">{ico("sol")}Claro</button><button data-modo="dark"><i class="luna"></i>Oscuro</button></div>
<div class="fin"><button data-say="Aquí se abre tu cuenta: la contraseña y el segundo factor.">Contraseña y segundo factor</button><button data-say="Aquí se cierra la sesión.">{ico("salir")}Cerrar sesión</button><button class="cod" data-say="Aquí se abre el código de OikSys, el de esta versión.">Código de esta versión</button></div></div></aside>
<main class="cen"><header class="hd">{pc.nav("perfil")}</header>
<section class="agente" id="agente"><div class="con"><div class="sig">{ag(200)}</div><div><h2 class="big">Tu agente te propone dos cosas</h2><p class="lin">«Claude Code». Entró hoy a las 10:02, y lo conectaste el 2 de noviembre.</p></div>
<ul class="hoy">{"".join(f'<li><a href="{h}"><time>{t}</time>{p}<span><b>{a}</b><small>{b}</small></span></a></li>' for t, a, b, h, p in HOY)}</ul>
<a class="todo" href="agentes.html#mio"><span><b>Todo lo que ha hecho</b><small>Qué clientes ha consultado, qué ha pedido cambiar y qué contestaste tú</small></span></a></div>
<div class="sin" hidden><div class="sig">{ag(200)}</div><div><h2 class="big">No tienes ningún agente</h2><p class="lin">Es tu programa de inteligencia artificial, con tu cuenta. Lee lo que tú ves y te propone: decides tú.</p><div class="do"><button class="btn p" data-say="Aquí sale la línea que se pega en Claude Code.">Conectar Claude Code</button><button class="btn o" data-say="Aquí sale la dirección que se pega en ChatGPT.">Conectar ChatGPT</button></div></div></div></section>
<section class="sec deja"><h2 class="h2">Lo que le dejas</h2><ul>{"".join(f'<li><button class="sw" aria-pressed="{"true" if on else "false"}" data-deja="{t}" data-de="{p}"><span><b>{t}</b><small>{s}</small></span><i></i></button></li>' for t, s, on, p in DEJA)}</ul>
<p class="lin nunca"><b>Nunca</b> aprueba, envía ni borra. Y nunca ve más que tú.</p>
<div class="corta"><p>Si lo cortas, deja de entrar al momento. Para volver tendrás que conectarlo otra vez.</p><div class="do"><button class="btn o" data-corta>Cortar mi agente</button></div></div></section></main>
<aside class="know puedo" aria-label="Lo que puedes abrir">{ad.me("bea")}<div class="sc"><h2 class="h2">Ves los {len(K.todos())} clientes</h2><div class="cinco">{"".join(map(uno, K.todos()))}</div>
<h2 class="h2 dos2">Y abres</h2><ul class="abro">{"".join(f'<li><a href="#" data-say="Aquí se abre {n}.">{lg(i, 56)}<span><b>{n}</b><small>{t}</small></span></a></li>' for i, n, t in APPS)}<li><a href="#" data-say="Aquí se abre Slack.">{lg("a-slack", 56)}<span><b>Slack</b><small>Quién entra se decide allí</small></span></a></li></ul>
<div class="pide1">{fc("marta", 56)}<p><b>¿Te falta algo?</b><br>Pídeselo a Marta: administra ella.</p></div>
<div class="falta"><i>Por construir</i><p>Por qué abres cada una: «Por tu puesto», o «Te lo dio Marta el 3 de diciembre». Hoy solo lo ve quien administra.</p><p data-parado hidden>Que esta página sepa que la empresa ha parado un programa. Hoy solo se lo dice OikSys a tu agente.</p></div>
<h2 class="h2 dos2">Lo que se guarda de ti</h2><ul class="guar"><li>Tu nombre, tu correo y tu puesto</li><li data-foto>Tu foto</li><li>Si lo ves claro u oscuro</li><li>De qué cliente ha leído tu agente, y cuándo. También lo ve quien administra</li></ul></div></aside></div>{ad.layers("bea", AG, False)}{pc.TABS}'''.replace("Pídeselo a Marta: administra ella.", "Pídeselo a Marta, que administra.")

if __name__ == "__main__":
    rd = lambda n: (pc.AQUI / n).read_text(encoding="utf-8")
    # de administracion.css, solo la capa de la cara
    shared = "\n".join(x for x in rd("administracion.css").split("\n") if x.startswith((".pop.yo", ".falta")))
    pc.page("perfil.html", "Mi perfil · OikSys", body, css=shared + rd("administracion-perfil.css"), js=rd("administracion-perfil.js"))
    print("ok perfil.html")
