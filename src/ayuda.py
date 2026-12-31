"""Ayuda (ayuda.html, Bea looks): the answers large and by groups, the one that is open beside them, and what one told. python3 ayuda.py
The guides are the ones of the product (ayuda_datos.json, taken from es-help.js as somebody of the team sees them)."""
import json
import muestra as M
import pc
import administracion as ad
import administracion_perfil as pf
from pc import ag, fc, ico

CAMPANA = '<svg class="cam" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.6 2H4.4zM10 21h4"/></svg>'
G = json.loads((pc.AQUI / "ayuda_datos.json").read_text(encoding="utf-8"))
for g in G:
    if g["id"] == "problema":  # it is told from the face, on any page
        g["p"][0] = "Pulsa tu foto, arriba, y elige «Contar un problema»."
    if g["id"] == "sitios":  # the bell and the square have no word beside them, so each line carries its mark
        g["a"] = "Las tres páginas, y los tres botones de arriba"
        g["p"] = g["p"][:3] + ["En la campana, lo que te cuentan otras personas y las aplicaciones.", "En el cuadrado, tu agente: lo que ha hecho y lo que le dejas. Un cuadrado siempre es un agente, y un círculo, una persona.", "En tu foto, tu perfil, la ayuda, contar un problema, el aspecto y la salida."]
        g["m"] = ["", "", "", CAMPANA, ag(44, "bea"), fc("bea", 44)]
GRUPOS = [("first", "Lo primero"), ("work", "Tu trabajo"), ("account", "Tu cuenta"), ("admin", "Si administras")]
# What Bea told: who has the last word, and what was said, the last below.
PROB = [
    {"id": "video", "t": "No me deja subir el vídeo de las migas", "g": "Te han contestado", "s": "Contestó Marta ayer a las 17:05", "q": "marta", "m": [
        ("bea", "Ayer, 16:20", "Llega hasta la mitad y se para. Lo he probado dos veces.", 1),
        ("marta", "Ayer, 17:05", "Pesaba más de lo que dejamos subir. Ya caben vídeos de hasta 100 MB: prueba otra vez.", 0)], "de": "Se envió desde Campañas, con Chrome en Windows"},
    {"id": "etiquetas", "t": "Una herramienta: etiquetas para las cajas", "g": "Sin contestar todavía", "s": "Se lo contaste a Marta el lunes", "q": "bea", "m": [
        ("bea", "El lunes, 12:10", "Hoy las hago una a una en Word. Me gustaría pegar la lista y que salga la hoja lista para imprimir.", 0)], "de": "Se envió desde Aplicaciones, con Chrome en Windows"},
    {"id": "aviso", "t": "Me llega dos veces el mismo aviso", "g": "Resueltos", "s": "Lo diste por resuelto el 19 de diciembre", "q": "marta", "m": [
        ("bea", "El 18 de diciembre, 9:40", "Los de Citas me llegan al correo y también a Telegram.", 0),
        ("marta", "El 18 de diciembre, 10:15", "En Mi perfil, en «Tus avisos», elige solo uno de los dos.", 0)], "de": "Se envió desde Mi perfil, con Safari en el iPhone"}]

fila = lambda h, t, a, x="": f'<li><a class="y-g{" y-cara" if x else ""}" href="#{h}" data-id="{h}">{x}<span><b>{t}</b><small>{a}</small></span></a></li>'
lista = "".join(f'<section data-g="{i}"{" hidden" if i == "admin" else ""}><h2 class="h2">{n}</h2><ul>{"".join(fila(g["id"], g["t"], g["a"]) for g in G if g["g"] == i)}</ul></section>' for i, n in GRUPOS)
probs = "".join(f'<section><h2 class="h2">{p["g"]}</h2><ul>{fila(p["id"], p["t"], p["s"], fc(p["q"], 52))}</ul></section>' for p in PROB)

body = f'''<div class="ayu"><aside class="id on-blue" aria-label="Ayuda">{pc.BRAND}<div class="in"><h1 class="big">Ayuda</h1><p>Cómo se hace cada cosa, en pocos pasos.</p>
<div class="y-pie"><div class="y-quien">{fc("marta", 72)}<p><b>¿No está aquí?</b>Pregunta a Marta.</p></div><button class="btn w" data-contar>Contar un problema</button></div></div></aside>
<header class="hd">{pc.nav("")}</header>{ad.me("bea")}
<nav class="y-tabs" aria-label="Ayuda"><a href="#guias" data-v="guias">Guías</a><a href="#problemas" data-v="problemas">Problemas</a></nav>
<main class="y-lista" aria-label="Guías"><div data-v="guias"><label class="ask1">{ico("buscar")}<input placeholder="iPhone, permisos, tu agente…" aria-label="Buscar en la ayuda" autocomplete="off" maxlength="80"></label><div class="y-gs">{lista}</div><p class="nof" hidden></p><div class="y-nada" hidden><h2 class="big">Nada con esas palabras</h2><p>Prueba con otra, o cuenta qué te pasa.</p><button class="btn p" data-contar>Contar un problema</button></div></div><div data-v="problemas" hidden><div class="y-gs">{probs}</div></div></main>
<article class="y-abre" hidden tabindex="-1" aria-live="polite"></article></div>
<dialog class="y-cuenta" aria-label="Contar un problema"><form autocomplete="off" novalidate><header>{fc("marta", 88)}<div><h2 class="big">Contar un problema</h2><p>Le llega a Marta. No sale de OikSys.</p></div></header>
<label><span>Qué ha pasado</span><input name="t" maxlength="200" placeholder="No me deja guardar los cambios"></label><p class="y-mal" role="alert" hidden>Di qué ha pasado, con una frase.</p>
<label><span>Más detalle, si ayuda</span><textarea name="x" rows="3" placeholder="Qué hacías y qué esperabas que pasara"></textarea></label>
<label class="y-si"><input type="checkbox" checked><span>Enviar también dónde estabas y con qué<small>Ayuda · Chrome en Windows, <i data-ven></i></small></span></label>
<footer><button class="btn p">Enviar</button><button type="button" class="btn o" data-cap>{ico("mas")}Añadir una captura</button><button type="button" class="btn y-no" data-deja>Cancelar <kbd>Esc</kbd></button><p>No pongas datos de nadie.</p></footer></form></dialog>{ad.layers("bea", pf.AG, False)}{pc.TABS}'''

if __name__ == "__main__":
    rd = lambda n: (pc.AQUI / n).read_text(encoding="utf-8")
    caras = {k: fc(k, 60) for k in ("bea", "marta")}
    nombres = {k: M.PERSONAS[k]["corto"] for k in caras}
    pc.page("ayuda.html", "Ayuda · OikSys", body, css=rd("ayuda.css"), js=f"const GU={json.dumps(G, ensure_ascii=False)},PR={json.dumps(PROB, ensure_ascii=False)},CA={json.dumps(caras)},NO={json.dumps(nombres)};\n" + rd("ayuda.js"))
    print("ok ayuda.html", (pc.OUT / "ayuda.html").stat().st_size // 1024)
