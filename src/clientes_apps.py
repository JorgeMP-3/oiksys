"""Aplicaciones (aplicaciones.html). Run by clientes.py: what each application says today, and not a grid of doors."""
import pc
from pc import M, P, C, fc, lg, sg, ico, art, ratio, day, MESES, DIAS, X_, H0, H1, NOW
import clientes_comun as U

nv, fd = U.partes("aplicaciones")
ESPERAN = ["cartel-reyes", "historia-inauguracion", "horario-enero"]
tres = "".join(f'<a class="k-p" style="--r:{ratio(P[i]["versiones"][-1]["arte"]):.3f}" href="#" data-big="{i}" data-wait="{i}"><span class="im">{art(P[i]["versiones"][-1]["arte"], "", P[i]["nombre"])}</span><span class="k-pn">{lg(C[P[i]["cliente"]]["logo"], 30)}<b>{P[i]["nombre"]}</b></span></a>' for i in ESPERAN)

# Nobody waits for a yes of theirs: the three that were approved last among the ones they see, and not half a page about nothing
ULTIMAS = [("cuentos-tarde", "Marta la aprobó hoy"), ("desayunos-enero", "Bea la aprobó ayer"), ("invitacion-inauguracion", "Bea la aprobó ayer")]
ult = "".join(f'<a class="k-p" style="--r:{ratio(P[i]["versiones"][-1]["arte"]):.3f}" href="#" data-say="Aquí se abre Campañas, en esta pieza."><span class="im">{art(P[i]["versiones"][-1]["arte"], "", P[i]["nombre"])}</span><span class="k-pn">{lg(C[P[i]["cliente"]]["logo"], 30)}<span><b>{P[i]["nombre"]}</b><small>{s}</small></span></span></a>' for i, s in ULTIMAS)


def nombre(i, n, extra=""):
    """The application: its mark and its name, that open it. What a person needs to know about getting in is said only when it is not OikSys that lets them in."""
    return f'<p class="k-ap"><a href="#" data-say="Aquí se abre {n}.">{lg("a-" + i, 44)}<b>{n}</b></a>{extra}</p>'


# el día, de arriba abajo
hoy = [c for c in M.CITAS if c["dia"] == M.AHORA[:10]]
horas = "".join(f'<s style="top:{(h - H0) / (H1 - H0) * 100:.2f}%">{h}</s>' for h in range(H0, H1 + 1))
dia = f'<div class="k-dia"><i></i><i class="past" style="height:{pc.now:.2f}%"></i>{horas}<span class="now" style="top:{pc.now:.2f}%"><b>10:20</b></span>' + "".join(
    f'<a style="top:{X_(c["hora"]):.2f}%" href="#" data-say="Aquí se abre Citas, en esta cita.">{lg(C[c["cliente"]]["logo"], 52)}<span><b>{c["hora"]}</b>{c["que"]}<small>{C[c["cliente"]]["nombre"]}</small></span></a>' for c in hoy) + "</div>"


def tarea(t):
    d = day(t["dia"])
    n = (d - NOW.date()).days
    cu = "Venció ayer" if n == -1 else f'El {DIAS[d.weekday()]}'
    return f'<a class="k-ta" href="#" data-say="Aquí se abre Plane, en esta tarea."><span class="k-hoja{" tarde" if n < 0 else ""}" style="--h:88px"><i>{MESES[d.month - 1][:3]}</i><strong>{d.day}</strong></span><span><b>{t["que"]}</b><small{" class=tarde" if n < 0 else ""}>{cu}</small><small class="k-de">{sg(t["cliente"], 24)}{C[t["cliente"]]["nombre"]}</small></span></a>'


# The ones that have nothing to say today, and any other that this page does not know: its mark, its name and the sentence of its card
RESTO = [("buzon", "Buzón", "Lee tu correo con tu agente, revisa lo que te prepara y envíalo desde tu buzón"), ("telegram", "Telegram", "Recibe tus avisos y escribe a alguien de la empresa")]
resto = "".join(f'<a href="#" data-say="Aquí se abre {n}.">{lg("a-" + i, 56)}<span><b>{n}</b><small>{d}</small></span></a>' for i, n, d in RESTO)
tareas = "".join(tarea(t) for t in M.TAREAS if t["quien"] == "bea")
apps = f'''<div class="kap"><section class="k-lead on-blue"><header class="hd">{pc.BRAND}{nv}{fd}</header>
<div class="k-dos3"><div class="k-dice">{nombre("campanas", "Campañas")}<h1 class="big" id="k-n">Tres piezas te esperan</h1><p class="k-nora">{fc("nora", 48)}<span>Nora las necesita mañana</span></p><div class="do"><button class="btn w" data-go1 data-big="cartel-reyes">Verlas en grande <kbd>Intro</kbd></button></div></div><div class="k-tres">{tres}</div></div>
<div class="k-dos3 k-ult"><div class="k-dice">{nombre("campanas", "Campañas")}<h1 class="big">Lo último aprobado</h1><p class="k-nora"><span>No te espera ninguna pieza</span></p><div class="do"><button class="btn w" data-say="Aquí se abre Campañas.">Abrir Campañas</button></div></div><div class="k-tres">{ult}</div></div></section>
<aside class="k-citas"><header class="k-top">{pc.ME}</header><div class="k-hoy">{nombre("citas", "Citas")}<h2 class="big">Dos citas hoy</h2>{dia}</div></aside>
<div class="k-mas"><div class="k-me2">{pc.ME}</div>
<section class="k-plane">{nombre("tareas", "Plane", '<span class="k-fuera">Se abre aparte, con tu cuenta de Plane</span>')}<div class="k-b"><h2 class="big">Una tarea venció ayer</h2><div class="k-tas">{tareas}</div><p class="k-todas"><a href="#" data-say="Aquí se abren todas tus tareas de Plane, para terminarlas sin salir de OikSys."><u>Todas tus tareas</u></a><a class="k-eq" href="#" data-say="Aquí se abre Plane, con las tareas de todo el equipo que ya han vencido."><u>Lo de todo el equipo, en Plane</u>{ico("fuera")}</a></p></div><div class="k-m"><h2 class="big">No tienes tareas a tu nombre</h2><p class="k-todas"><a class="k-eq" href="#" data-say="Aquí se abre Plane, con las tareas de todo el equipo que ya han vencido."><u>Lo de todo el equipo, en Plane</u>{ico("fuera")}</a></p></div><div class="k-cx"><h2 class="big">Tus tareas aún no salen aquí</h2><p>Saldrán en cuanto conectes tu cuenta de Plane. Se hace una vez.</p><div class="do"><button class="btn p" data-say="Aquí se conecta tu cuenta de Plane, paso a paso.">Conectar mi cuenta</button></div></div></section>
<section class="k-casa"><div class="k-tir" data-tiradas>{lg("a-tiradas", 112)}<div><p class="k-ap"><a href="#" data-say="Aquí se abre Tiradas."><b>Tiradas</b></a></p><h3>Cuántas copias pedir a la imprenta, y lo que cuestan</h3><p><span class="k-b">Según su archivo, responde «Luis Pardo»</span><span class="k-m">Según su archivo, responde «Luis Pardo». La usáis los cuatro</span></p><button class="k-quita k-m" data-retira><u>Retirarla</u></button></div></div>
<div class="k-nueva k-m" data-entrega>{fc("nora", 112)}<div><h3>Medidas espera tu sí</h3><p>El tamaño de cada formato, para no buscarlo. Según su archivo, la hizo Nora</p><div class="do"><button class="btn p" data-publica>Que la use el equipo</button><button class="btn o" data-say="Aquí se abre Medidas, para probarla antes.">Probarla</button></div></div></div>
<div class="k-otra k-b">{pc.ag(76)}<div><h3>¿Te falta una?</h3><p>Cuéntale a tu agente qué necesitas y te ayuda a hacerla. <a href="#" data-say="Aquí se abre la guía para hacer una aplicación con tu agente."><u>Cómo la hizo Luis</u></a></p></div></div></section>
<section class="k-res" aria-label="Otras">{resto}</section>
<section class="k-sl">{nombre("slack", "Slack")}{nombre("claves", "Contraseñas")}<p class="k-fuera">Se abren aparte, con la cuenta que tienes allí. Aquí no sabemos qué pasa dentro</p></section>
<p class="k-baja k-m">Quien deja la empresa pierde a la vez las aplicaciones de OikSys. De Plane, Slack y Contraseñas hay que quitarlo allí. <a href="administracion.html#aplicaciones"><u>Quién lo quita</u></a></p></div></div>{U.capas()}'''
pc.page("aplicaciones.html", "Aplicaciones · OikSys", apps, css=U.leer("clientes_comun.css") + U.leer("clientes_apps.css"), js=U.leer("clientes_comun.js") + "\n" + U.solo("clientes_apps.js"))
