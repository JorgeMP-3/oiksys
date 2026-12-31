"""cliente-mensajes.html: the page of a client with everything drawn for it (equipo.py), and one thing more: the last messages between whoever looks and that client, from their own mail and their own channels. Notes: mensajes-notas.md. python3 mensajes.py"""
import html
import json
import pc
import equipo

# who spoke (a contact, or «yo»), the sentence, when, what it was about or in which channel, how it begins, and where it opens. The mail is the one of IONOS: a letter has no address of its own there
M = [("ines", "Inés te escribió", "ayer, 18:40", "correo", "Cartel de Reyes", "¿La corona puede ir un poco más grande? Por lo demás me encanta, y a mi madre también."),
     ("yo", "Escribiste a Inés", "ayer, 17:05", "correo", "Cartel de Reyes", "Te paso el cartel para que lo veas antes de mañana. Dime si cambiarías algo."),
     ("ines", "Inés escribió", "el lunes, 9:12", "slack", "#obrador-lumbre", "Buenos días. El horno ya está listo para las fotos del día 8, a las siete."),
     ("pau", "Pau te escribió", "el 23 dic, 12:30", "correo", "Bolsas de papel", "En la calle Real se nos acaban. ¿Sabes cuándo llegan las nuevas?"),
     ("yo", "Escribiste", "el 22 dic, 10:05", "slack", "#obrador-lumbre", "Ya está la portada de la web. Os dejo el enlace para que la miréis con calma.")]
IR = {"correo": ("Abrir tu correo", "Aquí se abre tu correo. El de IONOS no deja abrir una carta concreta; con Google y con Microsoft 365 se abre esa misma."), "slack": ("Abrir en Slack", "Aquí se abre Slack, en ese mensaje.")}
quien = {"ines": '<span class="fc"><i>IL</i></span>', "pau": '<span class="fc"><i>PR</i></span>', "yo": pc.fc("bea", 44)}
e = html.escape


def cosa(x, enlace=True):
    q, frase, cuando, donde, asunto, texto = x
    dentro = f'{quien[q]}<span class="mj-q"><b>{e(frase)}</b> <time>{e(cuando)}</time><span class="mj-x"><b>{e(asunto)}</b> {e(texto)}</span></span>'
    if not enlace:
        return dentro
    ir, dice = IR[donde]
    return f'<li><a class="mj{" mio" if q == "yo" else ""}" href="#" data-say="{e(dice)}" title="{ir}">{dentro}<span class="mj-d"><time>{e(cuando)}</time><u>{ir}</u>{pc.ico("correo") if donde == "correo" else pc.use("a-slack", "sl")}</span></a></li>'


LISTA = "".join(cosa(x) for x in M)
VA = '<li class="mj va" aria-hidden="true"><i></i><span><i></i><i></i></span></li>' * 5
TITULO, DE = "Tus últimos mensajes con ellos", "De tu correo y de tus canales"
# la franja: lo último, en una línea, con su sitio guardado desde el principio
FRANJA = f'<section class="mj-1" aria-label="{TITULO}"><div class="mj-u"><div class="mj-a mj{" mio" if M[0][0] == "yo" else ""}">{cosa(M[0], False)}</div><p class="mj-v">Mirando en tu correo y en tus canales…</p><p class="mj-n"><b>No tienes mensajes con Inés ni con Pau</b><small>{DE}</small></p></div><button class="btn o" popovertarget="cinco">Los cinco últimos</button></section>'
# en su pantalla ancha, los cinco a la vista, abajo, donde no había nada
SECCION = f'<section class="sec mj-t" aria-labelledby="mj-t"><div class="bar2"><h2 class="h2" id="mj-t">{TITULO}</h2><span class="mj-de">{DE}</span></div><div class="mj-u"><ul class="mj-l mj-a">{LISTA}</ul><ul class="mj-l mj-v">{VA}</ul><p class="mj-n"><b>No tienes mensajes con Inés ni con Pau</b></p></div></section>'
MOVIL = f'<button class="mj-m" popovertarget="cinco" aria-label="{TITULO}"><span class="mj-u"><span class="mj-a">{cosa(M[0], False)}</span><span class="mj-v">Mirando en tu correo y en tus canales…</span><span class="mj-n">No tienes mensajes con Inés ni con Pau</span></span></button>'
CINCO = f'<div id="cinco" popover role="dialog" class="pop mj-h" aria-labelledby="mj-h"><h2 class="h2" id="mj-h">{TITULO}</h2><p class="mj-de">{DE}</p><ul class="mj-l">{LISTA}</ul></div>'


def pagina():
    a = equipo.pagina()
    a = a.replace('<div class="eq" data-eq></div>', MOVIL + '<div class="eq" data-eq></div>', 1)
    i = a.index('<section class="sec">')
    a = a[:i] + FRANJA + '<section class="sec obra">' + a[i + len('<section class="sec">'):]
    i = a.index('<section class="sec">')
    a = a[:i] + SECCION + '<section class="sec falta">' + a[i + len('<section class="sec">'):]
    return a.replace('<div id="equipo"', CINCO + '<div id="equipo"', 1)


if __name__ == "__main__":
    rd = lambda n: (pc.AQUI / n).read_text(encoding="utf-8")
    js = f'const EQ={json.dumps({"g": equipo.G, "e": equipo.ESTADOS, "administra": equipo.ADMINISTRA}, ensure_ascii=False)};\n' + rd("equipo.js") + rd("mensajes.js")
    pc.page("cliente-mensajes.html", "Obrador Lumbre · OikSys", pagina(), css=rd("equipo.css") + rd("mensajes.css"), js=js)
    print("ok cliente-mensajes.html")
