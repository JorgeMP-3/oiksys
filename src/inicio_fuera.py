"""inicio-fuera.html: the accepted Inicio (pc.py), and in its same list what waits for this person outside OikSys, left there by their agent, and the answer to a question of theirs. Notes: inicio-fuera-notas.md. python3 inicio_fuera.py"""
import pc
from pc import BRAND, C, ag, fc, ico, lg, sg, use

FUERA = [
    dict(id="pago", app="slack", prog="Slack", cl="brizal", fila="El pago de Cocinas Brizal", pide="Luis espera tu respuesta, en Slack",
         h="El pago de Cocinas Brizal, antes del lunes", cara=fc("luis", 44), quien="Luis espera tu respuesta", cuando="Te escribió ayer a las 18:05",
         sitio="cocinas-brizal", que="Canal de Slack", dice="Julia acepta 2.400 €: la mitad ahora y la mitad el 15 de enero. ¿Se lo confirmo?", abre="Abrir en Slack", say="Aquí se abre Slack, en ese mensaje."),
    dict(id="invitaciones", app="buzon", prog="tu correo", cl="brizal", fila="Invitaciones para 60 personas", pide="Julia Brizal espera, en tu correo",
         h="Invitaciones para 60 personas", cara='<span class="fc" style="--s:44px"><i>JB</i></span>', quien="Julia Brizal espera tu respuesta", cuando="Te escribió ayer a las 19:40",
         sitio="Inauguración del 9 de enero", que="Tu correo", dice="Al final seremos unas 60. ¿Cambia algo en las invitaciones o sirven las que aprobamos?", abre="Abrir el correo", say="Aquí se abre tu programa de correo, en ese mensaje."),
]
nb = lambda t: t.replace(" €", "\u00a0€")


def fila(x):
    return f'<button class="row fuera" data-id="{x["id"]}"><span class="th">{use("a-" + x["app"])}{ag(24)}</span><span><b>{x["fila"]}</b><small>{x["pide"]}</small></span>{lg(C[x["cl"]]["logo"], 26)}</button>'


def grande(x):
    return f'''<section class="cover long fuera" data-id="{x["id"]}" hidden><div class="say"><a class="cl" href="#" data-say="En esta muestra solo se abre la página de Obrador Lumbre.">{sg(x["cl"], 32)}{C[x["cl"]]["nombre"]}</a><h1 class="big">{x["h"]}</h1><div class="talk"><p>{x["cara"]}<span>{x["quien"]}<small>{x["cuando"]}</small></span></p></div><div class="do"><button class="btn w" data-say="{x["say"]}" data-go1>{x["abre"]}{ico("fuera")} <kbd>Intro</kbd></button><button class="btn g" data-hecho>Hecho</button><button class="btn g" data-later>Más tarde <kbd>M</kbd></button></div></div>
<div class="qa"><span class="marca">{use("a-" + x["app"])}</span><div class="paper"><p class="sitio">{lg("a-" + x["app"], 40)}<span><b>{x["sitio"]}</b><small>{x["que"]}</small></span></p><q class="ans">{nb(x["dice"])}</q><p class="by">{ag(36)}<span><b>Te lo ha dejado aquí tu agente</b> Solo lo ves tú. Se quita con «Hecho», o cuando vea que has contestado.</span></p></div></div></section>'''


# The answer to a question of mine is not one more thing that waits for me: it goes above the count, until it is opened.
fila_r = f'''<button class="row resp" data-id="respuesta"><span class="th">{fc("nora", 60).replace('class="fc"', 'class="fc whole"')}</span><span><b>Nora te ha contestado</b><small>¿Qué fotos llevan los cuentos?</small></span>{lg(C["papel"]["logo"], 26)}</button>'''
grande_r = f'''<section class="cover long resp" data-id="respuesta" hidden><div class="say"><a class="cl" href="#" data-say="En esta muestra solo se abre la página de Obrador Lumbre.">{sg("papel", 32)}{C["papel"]["nombre"]}</a><h1 class="big">¿Qué fotos llevan los cuentos?</h1><div class="talk"><p>{fc("bea", 44)}<span>Lo preguntaste tú<small>Ayer a las 17:10</small></span></p></div><div class="do"><button class="btn w" data-say="Aquí se abre Librería Papel de Río, con esta respuesta en lo que sabemos." data-go1>Abrir Librería Papel de Río <kbd>Intro</kbd></button></div></div>
<div class="qa">{use("f-nora")}<div class="paper"><p class="by">{fc("nora", 36)}<span><b>Nora te ha contestado</b> Hoy a las 9:15</span></p><q class="ans">Las del taller del sábado. Están en su carpeta, en “Cuentos”.</q><p class="src">{ico("ok")}<span>Queda escrito en lo que sabemos de la librería</span></p></div></div></section>'''


def pagina():
    b = pc.inicio
    # the order of what waits is home-model.js's: here, people who wait for me, wherever they wrote, before what my agent proposes
    b = b.replace('<h2 class="h2" id="n">', fila_r + '<h2 class="h2" id="n">', 1)
    a, z = b.split('<button class="row" data-id="fotos">', 1)
    b = a + "".join(map(fila, FUERA)) + '<button class="row" data-id="fotos">' + z
    b = b.replace('<div class="stage on-blue">', '<div class="stage on-blue">' + grande_r + "".join(map(grande, FUERA)), 1)
    b = b.replace("<ul><li><time>10:02</time>", "<ul><li><time>10:05</time><span>Te ha dejado dos mensajes que te esperan fuera.</span></li><li><time>10:02</time>", 1).replace("<li><time>9:38</time><span>Ha leído lo que sabemos de Obrador Lumbre.</span></li>", "", 1)
    return b


if __name__ == "__main__":
    rd = lambda n: (pc.AQUI / n).read_text(encoding="utf-8")
    pc.page("inicio-fuera.html", "Inicio · OikSys", pagina(), css=rd("inicio-fuera.css"), js=rd("inicio-fuera.js"))
    print("ok inicio-fuera.html")
