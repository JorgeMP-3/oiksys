"""The page of the office (oficina.html): the one of a client with other words, and without phones or pieces. python3 oficina.py"""
import pc
import clientes_comun as U
import oficina_datos as O
from pc import BRAND, LAYERS, ME, TABS, day, dm, e, fc, ico, lg, nav, ok_by, short, who

Q = O.PREGUNTA
TEAM = ["bea", "nora", "luis", "marta", Q["de"]]
nombre = lambda p: pc.M.PERSONAS[p]["nombre"] if p in pc.M.PERSONAS else p


def dato(n, s):
    return f'<li class="fact" data-i="{n}"><h3>{s["titulo"]}</h3><p>{s["texto"]}</p><div class="src">{fc(s["confirma"], 26)}{ok_by(s)}</div></li>'


body = f'''<div class="cli ofi"><aside class="id on-blue" aria-label="{O.NOMBRE}">{BRAND}<div class="in"><span class="flame">{lg(O.LOGO, 84)}</span><h1 class="big">{O.NOMBRE}</h1><p>{O.FRASE}</p>
<div class="o-lee"><h2>Lo lee todo el equipo</h2><ul>{"".join(f"<li>{who(p, 48)}{nombre(p)}</li>" for p in TEAM)}</ul></div>
<div class="when">{"".join(f'<a href="#" data-say="Aquí se abre Citas, en esta cita."><b>{d}</b><span>{t}</span></a>' for d, t in O.CITAS)}</div></div></aside>
<header class="hd">{nav("clientes")}</header>
<section class="wait o-pide" aria-label="Lo que alguien pregunta"><div><div class="talk"><p>{who(Q["de"], 44)}<span>{Q["corto"]} lo pregunta al equipo<small>{Q["cuando"]}</small></span></p></div><h2 class="big">{Q["texto"]}</h2>
<form class="o-res" autocomplete="off"><input class="o-ti" hidden maxlength="120" aria-label="El título" value="{Q["titulo"]}"><textarea rows="3" placeholder="Escribe la respuesta para {Q["corto"]}" aria-label="La respuesta para {Q["corto"]}"></textarea><div class="o-ve" hidden tabindex="-1" aria-label="Así queda"><h3></h3><p></p><div class="src">{fc("bea", 26)}Confirmado con tu nombre</div></div><div class="do"><button class="btn p"><span>Ver cómo queda</span> <kbd>Intro</kbd></button><button type="button" class="btn o" data-cambia hidden>Cambiar</button></div><p class="o-nota">Se queda escrito aquí, para el siguiente que lo pregunte.</p></form></div></section>
<main class="know" aria-label="Lo que sabemos">{ME}<div class="o-top"><h2 class="h2">Lo que sabemos</h2><label class="ask1">{ico("buscar")}<input placeholder="Vacaciones, furgoneta, impresora…" aria-label="Busca en lo que sabemos de la oficina" autocomplete="off"></label><button class="btn p" data-nuevo>{ico("mas")}Apuntar algo</button><button class="btn o" data-pregunta>Preguntar</button></div><div class="sc"><form class="o-new" hidden autocomplete="off"><label><span>Qué te preguntan</span><input name="t" maxlength="120" placeholder="Qué día sale el contenedor del papel"></label><label><span>Qué contestas</span><textarea name="x" rows="2" placeholder="El martes. Hasta diciembre era el lunes"></textarea></label><div class="do"><button class="btn p">Guardar</button><button type="button" class="btn o" data-deja>Dejarlo <kbd>Esc</kbd></button><p>Lo lee todo el equipo. Nada de contraseñas.</p></div></form><div class="o-nada" hidden><h3 class="big">Se llena con lo que preguntáis</h3><p>Quien lo sabe contesta una vez, y se queda escrito para todos.</p><div class="o-hueco">{who(Q["de"], 48)}<span><b>{Q["titulo"]}</b><small>{Q["corto"]} lo ha preguntado. Aquí irá la respuesta</small></span></div></div><ul class="facts">{"".join(dato(n, s) for n, s in enumerate(O.SABE))}</ul><p class="nof" hidden></p></div></main></div>{LAYERS}{TABS}'''

if __name__ == "__main__":
    pc.page("oficina.html", "La oficina · OikSys", body, css=U.leer("oficina.css"), js=f"const OF={U.js(O.SABE)},PG={U.js(Q)};\n" + U.solo("oficina.js"))
    print("ok oficina.html", (pc.OUT / "oficina.html").stat().st_size // 1024)
