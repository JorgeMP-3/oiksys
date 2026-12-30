"""A question that becomes a short conversation (oiksys.requests.v1, branch talking), in the two places where questions are.
conversacion.html, in Inicio: #te-toca (as it opens) · #guardar · #visto
conversacion-cliente.html, on the page of the client: #te-toca · #le-toca · #guardar · #guardada.   python3 agentes_conversacion.py"""
import pathlib
import re
import pc
from pc import ag, fc, ico, lg, M

AQUI = pathlib.Path(__file__).resolve().parent
P = lambda n: M.PERSONAS[n]["corto"]
PREG = "¿Se puede publicar el día\u00a02?"
# who, when, the words, whether their agent wrote them (messages[].program)
HILO = [("luis", "9:50", PREG, False), ("bea", "9:58", "¿La de roscones o la de desayunos?", False), ("luis", "10:14", "La de roscones.", False)]
RESP = ("bea", "10:20", "Sí, si Inés aprueba la foto mañana.", True)
GUARDA_T, GUARDA = "La historia del roscón", "Sale el 2 de enero si Inés aprueba la foto el 31."
HORNO = [("bea", "ayer", "¿Cuándo hay fotos nuevas del horno?", False), ("nora", "10:05", "El 8 de enero voy a las siete, con el pan saliendo.", False)]


def msg(m, s):
    w, h, t, a = m
    return f'<li class="{"yo" if w == "bea" else ""}">{fc(w, s)}<div><p class="qn"><b>{"Tú" if w == "bea" else P(w)}</b><time>{h}</time>{"<i>Lo escribió su agente</i>" if a and w != "bea" else "<i>Lo escribió tu agente</i>" if a else ""}</p><q>{t}</q></div></li>'


def paper(by, text, buttons, extra="", title=""):
    return f'<div class="paper"><p class="by">{ag(36)}<span>{by}</span></p>{title}<div class="ans" role="textbox" aria-multiline="true" aria-label="Lo que se enviará">{text}</div>{extra}<div class="do">{buttons}</div></div>'


def turno(who_, a, b):
    return f'<div class="talk turno"><p>{fc(who_, 44)}<span><strong>{a}</strong><small>{b}</small></span></p></div>'


ENVIA = '<button class="btn p" data-ok="Se le envía a Luis…|Luis ya lo tiene. Ahora le toca a él.|No se le ha enviado a Luis." data-go1>Enviársela a Luis <kbd>Intro</kbd></button><button class="btn o" data-edit>Cambiarla</button>'
LEEN = '<p class="leen">Lo leerán las cuatro personas que llevan Obrador Lumbre, y sus agentes.</p>'
TARDE = '<button class="btn g" data-later>Más tarde <kbd>M</kbd></button>'


def cover(i, h, t, hilo, final, vis=""):
    return f'<section class="cover habla" data-id="{i}" hidden><div class="say">{pc.client("lumbre")}<h1 class="big">{h}</h1>{t}<div class="do">{vis}{TARDE}</div></div><div class="hilo"><ol>{hilo}</ol>{final}</div></section>'


charla = cover("charla", PREG, turno("luis", "Te toca a ti", "Luis te lo preguntó a las 9:50, y te ha contestado hace 6 minutos"), "".join(msg(m, 52) for m in HILO[1:]),
               paper("<b>Tu agente ha escrito tu respuesta.</b> Solo la ves tú", RESP[2], ENVIA))
guardar = cover("guardar", PREG, turno("luis", "Te toca a ti", "Luis lo ha visto. Queda guardar en qué habéis quedado"), "".join(msg(m, 52) for m in [*HILO[1:], RESP]),
                paper("<b>Para que no haya que preguntarlo otra vez.</b> Lo ha escrito tu agente", GUARDA, '<button class="btn p" data-ok="Se guarda en Obrador Lumbre…|Guardado en lo que sabemos de Obrador Lumbre.|No se ha guardado." data-go1>Guardarla y terminar <kbd>Intro</kbd></button><button class="btn o" data-edit>Cambiarla</button>', LEEN, f'<p class="tg">{GUARDA_T}</p>'))
horno = cover("horno", HORNO[0][2], turno("nora", "Nora te ha contestado", "Se lo preguntaste ayer"), "".join(msg(m, 52) for m in HORNO[1:]),
              '<form class="contesta"><input placeholder="Contéstale, si hace falta" aria-label="Contestar a Nora" autocomplete="off"><button class="btn o">Enviar</button></form>',
              '<button class="btn w" data-ok="Se le dice a Nora que lo has visto…|Nora sabe que lo has visto. No tiene que contestar.|Nora sigue esperando." data-go1>Visto <kbd>Intro</kbd></button>')


def fila(i, w, t, s):
    return pc.row(i, fc(w, 60).replace('class="fc"', 'class="fc whole"'), t, s, "lumbre")


NUEVAS = {"charla": fila("charla", "luis", PREG, "Luis te ha contestado"), "guardar": fila("guardar", "luis", PREG, "Queda guardar lo acordado"), "horno": fila("horno", "nora", HORNO[0][2], "Nora te ha contestado")}
CSS = (AQUI / "agentes_conversacion.css").read_text(encoding="utf-8")
JS = (AQUI / "agentes_conversacion.js").read_text(encoding="utf-8")
# The question that was already in Inicio, of one answer, is this one now: it goes away.
ini = re.sub(r'<button class="row" data-id="pregunta">.*?</button>', "", pc.inicio, count=1, flags=re.S)
ini = ini.replace('<div class="stage on-blue">', '<div class="stage on-blue">' + charla + guardar + horno, 1).replace('<div class="rows now">', '<div class="rows now">' + NUEVAS["charla"] + NUEVAS["guardar"] + NUEVAS["horno"], 1)
pc.page("conversacion.html", "¿Se puede publicar el día 2? · OikSys", ini, css=CSS, js=JS)

# ---- on the page of the client, first in «Lo que sabemos»
F = lambda b, c="p": f'<button class="btn {c}"'
SITIO = f'''<section class="charla" data-turno="te-toca" aria-label="Lo que se está preguntando"><header>{fc("luis", 44)}<div><h3>{PREG}</h3><p class="tu" role="status"></p></div></header>
<ol>{"".join(msg(m, 30) for m in HILO[1:])}{msg(RESP, 30).replace('class="yo"', 'class="yo tras"').replace("</q>", '</q><button class="cie" data-c="cierra">Esto lo contesta: guardarlo y terminar</button>')}</ol>
<div class="caja" data-de="te-toca"><p class="by">{ag(30)}<span><b>Tu agente ha escrito tu respuesta.</b> Solo la ves tú</span></p><p class="ans">{RESP[2]}</p><div class="do"><button class="btn p" data-c="envia">Enviársela a Luis</button><button class="btn o" data-c="edita">Cambiarla</button></div></div>
<div class="caja" data-de="guardar"><p class="by">{ag(30)}<span><b>Para guardar.</b> Lo ha escrito tu agente</span></p><p class="tg">{GUARDA_T}</p><p class="ans">{GUARDA}</p><div class="do"><button class="btn p" data-c="guarda">Guardarla y terminar</button><button class="btn o" data-c="edita">Cambiarla</button></div></div>
<form class="contesta" data-de="le-toca"><input placeholder="Añadir algo" aria-label="Añadir algo a la conversación" autocomplete="off"><button class="btn o">Enviar</button></form></section>
<section class="charla corta" data-corta><header>{fc("nora", 44)}<div><h3>{HORNO[0][2]}</h3><p class="tu"><b>Nora te ha contestado</b></p></div></header><p class="ans">{HORNO[1][2]}</p><div class="do"><button class="btn p" data-c="visto">Visto</button><button class="btn o" data-c="contesta">Contestarle</button></div></section>'''
NUEVO = f'<li class="fact nuevo" hidden><h3>{GUARDA_T}</h3><p>{GUARDA}</p><div class="src">{fc("bea", 26)}Lo has confirmado ahora mismo</div><details><summary>La conversación con Luis</summary><ol>{"".join(msg(m, 26) for m in [*HILO, RESP])}</ol><small>Solo la veis quienes habéis hablado y quienes podían contestar.</small></details></li>'
cli = re.sub(r'<div class="q1">.*?</button></div>', "", pc.cliente, count=1, flags=re.S)
cli = cli.replace('<h2 class="h2">Lo que sabemos</h2>', SITIO + '<h2 class="h2">Lo que sabemos</h2>', 1).replace('<ul class="facts">', '<ul class="facts">' + NUEVO, 1)
pc.page("conversacion-cliente.html", "Obrador Lumbre · OikSys", cli, css=CSS, js=JS)
print("conversacion.html conversacion-cliente.html")
