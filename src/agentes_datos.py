"""diez-datos.html: the first facts of a client, proposed by an agent and decided one by one (oiksys.proposed-texts.v1, branch ten-facts).
#primero (as it opens: one that takes the place of another) · #cuarto · #corregir · #final · #reciente (what it says now is the newer one).
diez-datos-nuevo.html: the same page for a client created today, as Marta sees it alone (cliente-nuevo.html#propuesta leads to it).   python3 agentes_datos.py"""
import json
import pathlib
import pc
from pc import ag, fc, ico, sg, M

AQUI = pathlib.Path(__file__).resolve().parent
R, I = "Rosa, la dueña", "Iván, su hijo"
# title, text, said.by, said.on; over: the text of that client in whose place it would go, who confirmed it and when (it is one of the texts of the client).
DATOS = [  # what contradicts something known goes first: the rows with `over`, and then the order in which they were proposed
    ["Horario", "Abre de 8 a 20 h, y los domingos cierra.", I, "2026-12-02", "Abre de 8 a 16 h.", "nora", "2026-11-20"],
    ["Quién aprueba", "Los carteles los aprueba Rosa. Su hijo Iván, solo las historias del día.", R, "2026-11-26"],
    ["Cómo hablarle", "A la gente se le habla de tú, como hace Rosa en la barra.", R, "2026-11-04"],
    ["Nada en inglés", "En sus textos no va ni una palabra en inglés, tampoco «brunch».", R, "2026-11-04"],
    ["Fotos", "Solo fotos hechas en el café, nunca de archivo ni con IA.", R, "2026-11-13"],
    ["Alérgenos", "Si se ve comida, va esta frase: «Hecho en una cocina donde se usan gluten, huevo, leche y frutos secos».", R, "2026-11-11"],
    ["Precios", "Los carteles van sin precios, salvo el del menú del día.", R, "2026-11-20"],
    ["Con cuánto tiempo", "Quiere ver las cosas dos días antes, como poco.", R, "2026-11-30"],
    ["Cuándo escribirle", "Contesta a mediodía, y antes a un audio de WhatsApp que a una llamada.", R, "2026-11-23"],
    ["La terraza", "De noviembre a marzo no se enseña la terraza, porque está cerrada.", I, "2026-11-17"],
]
ficha = lambda x: {"t": x[0], "d": pc.nb(x[1]), "q": x[2], "i": x[2][0], "f": pc.dm(pc.day(x[3])), "o": pc.nb(x[4]) if len(x) > 4 else None, **({"ow": x[5], "oc": M.PERSONAS[x[5]]["corto"], "of": pc.dm(pc.day(x[6])), "on": x[6] > x[3]} if len(x) > 4 else {})}
D = [ficha(x) for x in DATOS]
C = M.CLIENTES["plazuela"]
body = f'''<div class="cli datos"><aside class="id on-blue" aria-label="Quién es">{pc.BRAND}<div class="in">{sg("plazuela", 84)}<h1 class="big">{C["nombre"].replace("de la", "de&nbsp;la")}</h1><p>{C["que_es"]}</p><ol class="diez" aria-label="Los diez datos"></ol></div></aside>
<main class="cen"><header class="hd on-blue">{pc.nav("clientes")}</header>
<section class="uno on-blue" aria-live="polite"><p class="by">{ag(48)}<span><b>Tu agente propone diez datos de este cliente</b><small>Salen de la conversación que le has pasado hoy. Solo los ves tú</small></span></p>
<div class="dato"><h2 class="tt"></h2><div class="par"><div class="antes" hidden><small>Ahora pone</small><p class="big"></p><p class="conf"></p></div><div><small class="seria" hidden>Tu agente propone</small><p class="frase big" role="textbox" aria-label="El dato"></p><p class="dijo"></p></div></div><p class="ojo" hidden></p></div>
<div class="do"><button class="btn c" data-d="si">Sí, guardarlo <kbd>S</kbd></button><button class="btn g" data-d="cambia">Corregirlo <kbd>C</kbd></button><button class="btn g" data-d="no">Tirarlo <kbd>T</kbd></button></div>
<p class="leen">Lo que guardes lo leerán las cuatro personas que llevan este cliente, y sus agentes.</p></section>
<section class="fin on-blue" hidden><p class="by">{ag(48)}<span><b class="cuenta"></b><small>Todo lo que has guardado está en «Lo que sabemos»</small></span></p><h2 class="big">Falta saber cómo paga</h2>
<form class="paga"><label for="paga">No salía en la conversación, y nadie lo ha escrito.</label><input id="paga" placeholder="A 30 días, por transferencia…" autocomplete="off"><div class="do"><button class="btn w">Guardarlo <kbd>Intro</kbd></button><button class="btn g" type="button" data-say="Aquí se escribe la pregunta, y se elige a quién. Su respuesta se guarda en este cliente.">Preguntárselo a alguien</button></div></form><div class="tirados"></div></section>
<section class="todos" aria-label="Los diez, enteros"><h2 class="h2">Los diez</h2><ol class="diez larga"></ol></section></main>
<aside class="know" aria-label="Lo que sabemos">{pc.ME}<div class="sc"><h2 class="h2">Lo que sabemos</h2><ul class="facts"></ul><div class="falta"><h3>Aún no sabemos</h3><button data-falta><b>Cómo paga</b><span>{ico("mas")}Escribirlo</span></button></div></div></aside></div>{pc.LAYERS}{pc.TABS}'''
CSS = (AQUI / "agentes_datos.css").read_text(encoding="utf-8")
JS = "const DZ=" + json.dumps(D, ensure_ascii=False) + ";\n" + (AQUI / "agentes_datos.js").read_text(encoding="utf-8")
pc.page("diez-datos.html", "Diez datos de Café de la Plazuela · OikSys", body, css=CSS, js=JS)
print("diez-datos.html")

# ---------------------------------------------------------------- the same page for a client created today: Marta looks, alone on it, and nothing was known
import administracion as adm


def cambia(t, *pares):
    for a, b in pares:
        assert a in t, a
        t = t.replace(a, b)
    return t


NUEVOS = [DATOS[1], DATOS[0][:4], *DATOS[2:]]  # no fact takes the place of another, so an ordinary one opens
SOLA = cambia(body, (pc.nav("clientes"), pc.nav("clientes", True)), (pc.ME, adm.me("marta")), (pc.LAYERS, adm.layers("marta", adm.AGENT, True)), (pc.TABS, pc.TABS.replace(fc("bea", 28), fc("marta", 28)).replace(ag(26), ag(26, "marta"))), (ag(48), ag(48, "marta")),
              ("Lo que guardes lo leerán las cuatro personas que llevan este cliente, y sus agentes.", "Por ahora, este cliente solo lo ves tú. Cuando alguien lo lleve contigo, también lo leerá."),
              ("Aquí se escribe la pregunta, y se elige a quién. Su respuesta se guarda en este cliente.", "Aquí eliges quién lleva este cliente contigo, y se lo preguntas. Su respuesta se guarda en este cliente."))
JSOLA = cambia(JS[JS.index("\n"):], ("fc('bea',", "fc('marta',"), ("ya lo leen los demás.", "ya está guardado."), ("Guardado. Lo lee el equipo de este cliente, y sus agentes.", "Guardado. Por ahora solo lo ves tú."))
pc.page("diez-datos-nuevo.html", "Diez datos de Café de la Plazuela, creado hoy · OikSys", SOLA, css=CSS, js="const DZ=" + json.dumps([ficha(x) for x in NUEVOS], ensure_ascii=False) + ";" + JSOLA)
print("diez-datos-nuevo.html")
