"""The first day: correo, cuenta, primer-dia, cliente-nuevo and clientes-vacio. python3 primer-dia.py
Takes the header, faces, logos and layers from pc.py. CSS and JS of its own: primer-dia.css and primer-dia.js."""
import sys
sys.dont_write_bytecode = True
import pc
import arte
import muestra as M
from pc import AQUI, C, P, e, fc, who, lg, sg, ico, use, art, ratio, client, page, dm, day, BRAND, APPS, LAYERS, TABS

NURIA = "Nuria Vega"
CSS = (AQUI / "primer-dia.css").read_text(encoding="utf-8")
JS = (AQUI / "primer-dia.js").read_text(encoding="utf-8")
arte.sym("c-tejado", "0 0 64 64", '<rect width="64" height="64" fill="#b4412c"/><path d="M8 33L32 13l24 20" fill="none" stroke="#fff" stroke-width="7"/><path d="M18 37v13h28V37" fill="none" stroke="#fff" stroke-width="5"/>')
arte.ic("foto", '<path d="M4 8h4l1.500-2.500h5L16 8h4v11H4z"/><circle cx="12" cy="13" r="3.300"/>')


def me(name, agent=True):
    """The top right corner, for somebody who is not Bea. Without an agent, its square is only an outline."""
    a = f'<span class="ag{"" if agent else " none"}" style="--s:40px">{use("agente")}{who(name, 21)}</span>'
    return f'<div class="me"><time><b>Miércoles</b>30 de diciembre</time><button popovertarget="ag" aria-label="Tu agente">{a}</button><button popovertarget="yo" aria-label="Tu cuenta">{who(name, 44)}</button></div>'


def layers(name, agent, does, role="Equipo"):
    """The same layers, with the person and the agent of this page."""
    a, z = LAYERS.index('<div id="ag"'), LAYERS.index('<div class="menu"')
    foto = '<label class="btn o ph1">Poner mi foto<input type="file" accept="image/*" data-foto></label>' if name == NURIA else ""
    mio = 'href="#" data-say="Aquí se abre tu perfil. En esta muestra solo está el de Bea."'
    own = f'<div id="ag" popover class="pop"><p class="h2">Tu agente</p>{agent}</div>' + pc.yo(who(name, 64), name, name != NURIA, mio, "" if name == NURIA else None, foto)
    return LAYERS[:a] + own + LAYERS[z:]


NONE = '<p>Aún no has conectado ninguno. Leerá lo que tú puedes ver y te propondrá. Decides tú.</p><a class="btn p" href="perfil.html#sin-agente">Conectar mi agente</a>'
tabs = lambda name: TABS.replace(fc("bea", 28), who(name, 28)).replace(pc.ag(26), f'<span class="ag none" style="--s:26px">{use("agente")}</span>')


# ---------------------------------------------------------------- Inicio, el primer día
# de cada cliente, lo último que se ha subido; y lo que puede escribir una regla: la cita de hoy; si no, la fecha de esa pieza; si no, quién aprobó lo último
MINE = [("lumbre", "p-cartel", "Cita hoy, a las 12:30"), ("brizal", "p-inaugura", "Cita hoy, a las 17:15"), ("timon", "p-horario", "Una pieza, para mañana"), ("papel", "p-cuentos", "Marta aprobó esta hoy")]
R = sum(ratio(a) for _, a, _ in MINE)
four = "".join(f'<a class="mio" style="--r:{ratio(a):.4f}" href="{pc.PC(c)}"{pc.SAY(c)}><span class="im">{use(a, "", "Lo último de " + C[c]["nombre"])}</span><span class="n">{lg(C[c]["logo"], 36)}<span><b>{C[c]["nombre"]}</b><small>{t}</small></span></span></a>' for c, a, t in MINE)


def prow(face, title, sub, right="", tag="a", attrs=""):
    return f'<{tag} class="row" {attrs}><span class="th">{face}</span><span><b>{title}</b><small>{sub}</small></span>{right}</{tag}>'


big = lambda p: fc(p, 60).replace('class="fc"', 'class="fc whole"')
team = (prow(big("bea"), "Bea Soto", "A las 12:30, enseñar a Inés los carteles de enero", lg("l-lumbre", 26), attrs='href="cliente.html"')
        + prow(big("nora"), "Nora Vidal", "Hace 20 minutos subió el «Cartel de Reyes»", lg("l-lumbre", 26), attrs='href="cliente.html"')
        + prow(big("luis"), "Luis Pardo", "Apuntó el horario de fiestas", lg("l-lumbre", 26), attrs='href="cliente.html#s=4"')
        + prow(big("marta"), "Marta Roble", "Administra. Si te falta algo, pídeselo", "", attrs='href="#" data-say="Aquí se abre un mensaje para Marta Roble."'))
you = (prow(f'<span class="fc whole" style="--s:60px"><i>NV</i></span>', "Pon tu foto", "Hoy te ven con tus iniciales", '<input type="file" accept="image/*" data-foto>', "label")
       + prow(f'<span class="ag none" style="--s:60px">{use("agente")}</span>', "Conecta tu agente", "Lee lo que tú ves y te propone. Decides tú", "", attrs='href="perfil.html#sin-agente"'))
# lo último que se ha confirmado de esos clientes. Lumbre sale de muestra.py; los otros dos, de lo que ya dicen sus piezas y la propuesta del agente
KNOW = [("lumbre", "Encargos de roscón", "Se cierran el 4 de enero a las 20:00. Nos lo dijo Inés.", "bea", "28 de diciembre"),
        ("brizal", "Inauguración", "Es el 9 de enero a las 19:00, en la calle del Molino, 4.", "marta", "28 de diciembre"),
        ("papel", "Fiestas", "El viernes 1 la librería cierra. Vuelve a abrir el lunes 4.", "bea", "22 de diciembre")]
know = "".join(f'<a class="sab" href="{"cliente.html#s=0" if c == "lumbre" else "#"}"{pc.SAY(c)}>{lg(C[c]["logo"], 40)}<span><b>{t}</b><span>{x}</span><small>{fc(p, 26)}Lo confirmó {M.PERSONAS[p]["corto"]} el {d}</small></span></a>' for c, t, x, p, d in KNOW)
apps = "".join(f'<a href="#" data-say="Aquí se abre {n}.">{lg("a-" + i, 48)}<span><u>{n}</u><small>{s}</small></span></a>' for i, n, s in APPS if i != "tiradas")

inicio = f'''<div class="ini pd"><main class="left"><header class="hd on-blue">{BRAND}{pc.nav("inicio")}</header><div class="stage on-blue"><section class="cover dado" style="--R:{R:.4f}"><div class="say"><h1 class="big">Marta te ha dado cuatro clientes</h1><div class="talk"><p>{fc("marta", 44)}<span>Te ha invitado Marta Roble<small>Hoy a las 10:05</small></span></p></div></div><div class="cuatro">{four}</div></section></div><div class="under">
<section class="day" aria-label="Hoy"><h2 class="h2">Hoy<small>Dos citas de tus clientes</small></h2><div class="rule">{pc.rule}</div></section>
<section class="sec"><h2 class="h2">Aprobado desde ayer</h2><div class="wall one">{pc.new}</div></section>
<section class="sec"><h2 class="h2">Lo último que sabemos de ellos</h2><div class="sabe">{know}</div></section>
<section class="sec" id="aplicaciones"><h2 class="h2">Aplicaciones</h2><div class="apps four">{apps}</div></section></div></main>
<aside class="queue" aria-label="Con quién trabajas">{me(NURIA, False)}<h2 class="h2">Con quién vas a trabajar</h2><div class="rows">{team}</div><p class="lat">Y tú</p><div class="rows">{you}</div><p class="foot">Hoy no te espera nada. Lo que te pidan saldrá en esta columna.</p></aside></div>{layers(NURIA, NONE, "")}{tabs(NURIA)}<script>document.querySelector(".ini").classList.remove("ini")</script>'''

if __name__ == "__main__":
    import json
    import oficina_datos as O
    page("primer-dia.html", "Inicio, el primer día · OikSys", inicio, css=CSS, js=f"{json.dumps([[s['titulo'] + '. ' + s['texto'], O.NOMBRE, O.LOGO, 'oficina.html#s=' + str(n), ''] for n, s in enumerate(O.SABE)], ensure_ascii=False)}.forEach(x=>D.cosas.push(x));\n" + JS)
    print("ok")
