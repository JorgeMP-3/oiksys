"""Clientes (clientes.html) and Aplicaciones (aplicaciones.html). python3 clientes.py writes both, and nothing else."""
import pathlib
import pc
from pc import ico
import clientes_datos as K
import clientes_comun as U
import oficina_datos as O

nv, fd = U.partes("clientes")
SEG = '<button data-f="todo" aria-pressed="true">Todos</button><button data-f="espera" aria-pressed="false">Te esperan</button><button data-f="marcha" aria-pressed="false">En marcha</button><button class="k-m" data-f="archivo" aria-pressed="false">Archivados</button>'
# la oficina no es un cliente: va aparte, con su frase y lo último que alguien ha escrito en ella
OFI = f'''<section class="k-ofi" aria-label="{O.NOMBRE}"><a class="k-ofa" href="oficina.html">{pc.lg(O.LOGO, 44)}<span><b class="h2">{O.NOMBRE}</b><small>{O.FRASE}</small></span></a><div class="k-ofu"></div><a class="btn o" href="oficina.html">Abrir {O.NOMBRE}</a></section>'''
clientes = f'''<div class="kli"><section class="k-lead on-blue" aria-label="El cliente elegido"><header class="hd">{pc.BRAND}{nv}{fd}</header><div class="k-in"></div></section>
<main class="k-list"><header class="k-top">{fd}{pc.ME}</header><div class="k-sc"><div class="bar2"><h2 class="h2" id="k-t"></h2><div class="f">{SEG}</div></div>
<div class="k-pide"><label class="ask1">{ico("buscar")}<input placeholder="Nombre, persona o teléfono…" aria-label="Busca un cliente por su nombre, por una persona o por su teléfono" autocomplete="off" spellcheck="false"></label><button class="btn p k-m" data-nuevo>{ico("mas")}Nuevo cliente</button></div>
{OFI}<div class="k-res"></div><p class="nof" hidden></p></div>
<form class="k-new" hidden autocomplete="off"><div class="bar2"><h2 class="h2">Un cliente nuevo</h2></div>
<label class="k-c k-gran"><span>Cómo se llama</span><input name="n" maxlength="200" placeholder="Taberna del Puerto"></label>
<div class="k-par" aria-live="polite"></div>
<label class="k-c"><span>Qué es</span><input name="q" maxlength="100" placeholder="Taberna con terraza"></label>
<div class="do"><button class="btn p">Crear cliente <kbd>Intro</kbd></button><button type="button" class="btn o" data-deja>Dejarlo <kbd>Esc</kbd></button></div></form></main></div>{U.capas()}'''

if __name__ == "__main__":
    pc.page("clientes.html", "Clientes · OikSys", clientes, css=U.leer("clientes_comun.css") + U.leer("clientes.css"),
            js=U.leer("clientes_comun.js") + f"\nconst K={U.js(K.todos())},AR={U.js(K.ARCHIVADOS)},OF={U.js([dict(s, i=n, cuando=pc.short(s["dia"])) for n, s in enumerate(O.SABE)])};\n" + U.solo("clientes.js"))
    if (pc.AQUI / "clientes_apps.py").exists():
        exec((pc.AQUI / "clientes_apps.py").read_text(encoding="utf-8"))
    print("ok", [(p, (pc.OUT / p).stat().st_size // 1024) for p in ("clientes.html", "aplicaciones.html") if (pc.OUT / p).exists()])
