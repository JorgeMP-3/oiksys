"""What Clientes and Aplicaciones share: the header, the layers, and the menu that hangs from one's own face (it takes the place of Menú completo)."""
import json
import re
import pc
from pc import fc, ag, ico, use, lg


def partes(cur):
    """The three words of the bar, and the search apart."""
    n, b = pc.nav(cur).split("</nav>")
    return n + '<a class="k-m" href="administracion.html">Administración</a></nav>', b


# de la cara cuelga lo que no es una aplicación. La segunda línea solo está si hay algo que decir
def lleva(n, say): return f'href="{n}"' if (pc.OUT / n).exists() else f'href="#" data-say="{say}"'


CARA = f'''<div id="yo" popover class="pop k-yo"><a class="k-soy" {lleva("perfil.html", "Aquí se abre Mi perfil.")}>{fc("bea", 64)}<span><b class="h2" data-yo="nombre">Bea Soto</b><small>Mi perfil</small></span></a>
<a href="#" data-say="Aquí se cuenta un problema, sin salir de donde estás."><b>Contar un problema</b><small class="k-b">Marta contestó ayer al último</small><small class="k-m">Nora contó uno hace una hora</small></a>
<a href="#" data-say="Aquí se abre Ayuda, con las guías y las novedades."><b>Ayuda</b></a>
<a class="k-m" {lleva("administracion.html", "Aquí se abre Administración.")}><b>Administración</b><small>Falta sacar a Hugo de tres programas</small></a>
<div class="k-modo" role="group" aria-label="Claro u oscuro"><button data-kmodo="light">Claro</button><button data-kmodo="dark">Oscuro</button></div>
<button class="btn o" data-say="Aquí se cierra la sesión.">Salir</button></div>'''
AGENTE = f'''<div id="ag" popover class="pop"><p class="h2">Tu agente</p><p>Lee lo que tú puedes ver y te propone. No aprueba ni envía nada: decides tú.</p><ul class="k-b"><li><time>10:02</time><span>Ha escrito la respuesta para Luis.</span></li><li><time>9:40</time><span>Propone pasar una tarea al lunes.</span></li><li><time>9:38</time><span>Ha leído lo que sabemos de Obrador Lumbre.</span></li></ul><ul class="k-m"><li><time>9:15</time><span>Ha leído las citas de hoy.</span></li></ul></div>'''


def capas():
    x = re.sub(r'<div id="ag" popover.*?(?=<div class="menu")', lambda _: AGENTE + "\n" + CARA + "\n", pc.LAYERS, flags=re.S)
    assert "k-yo" in x
    return x + pc.TABS + '<div class="cen" hidden><div class="wall"></div></div>'


def leer(n): return (pc.AQUI / n).read_text(encoding="utf-8")
def js(o): return json.dumps(o, ensure_ascii=False)
def solo(n): return "(()=>{" + leer(n) + "\n})();"  # in its own scope: the names of pc.js stay as they are
