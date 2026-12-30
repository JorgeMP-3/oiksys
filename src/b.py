# =============================================================================================== B · LA CONVERSACIÓN
# Se ejecuta desde build.py, con sus mismas funciones.
B = '''
:root{--rag:12px;--rlg:12px;--rt:22px;--talk:#eef2fb;--bub:#fff;--list:#fff;--rail:#0a1440;--wash:#dfe8ff}
@media (prefers-color-scheme:dark){:root{--talk:#0c0d12;--bub:#1e212b;--list:#14161c;--rail:#090d1f;--wash:#1a2347}}
html,body{height:100%}body{display:flex;flex-direction:column;overflow:hidden;height:100dvh}
.sample{flex:none}
.app{flex:1;min-height:0;display:grid;grid-template-columns:92px 364px minmax(0,1fr) 352px}
.rail{background:var(--rail);color:#fff;display:flex;flex-direction:column;align-items:center;gap:6px;padding:18px 0 16px;overflow-y:auto;scrollbar-width:none;--m1:#9db8ff;--m2:#5f8dff;--m3:#fff}
.rail .mk{margin-bottom:14px}.rail .mk svg{width:44px;height:44px}.rail a,.rail button{display:grid;justify-items:center;gap:6px;width:84px;padding:7px 0;font-size:13px;font-weight:560;line-height:1.1;text-align:center;border-radius:14px}.rail a:hover{background:rgb(255 255 255/.1)}.rail .lg{--s:46px!important;border-radius:14px}.rail .me{margin-top:auto}
.list{background:var(--list);border-right:1px solid var(--line);display:flex;flex-direction:column;min-height:0}
.lh{padding:20px 20px 12px;display:flex;align-items:center;gap:12px}.lh .mk{display:none;--m1:#80a3ff;--m2:#4277ff;--m3:var(--blue)}.lh .mk svg{width:42px;height:42px}.lh h1{flex:1;font-size:16.5px;line-height:1.2;font-weight:400}.lh h1 b{display:block;font-size:26px;font-weight:820;font-stretch:115%;letter-spacing:-.03em;line-height:1}.lh h1 span{display:block;margin-top:5px;color:var(--ink2)}
.sf{display:flex;align-items:center;gap:12px;margin:0 16px 12px;height:48px;padding:0 18px;background:var(--soft);border-radius:99px;color:var(--ink2);font-size:16px;width:calc(100% - 32px)}.sf:hover{background:var(--wash)}
.ths{overflow-y:auto;padding:4px 10px 20px;flex:1;min-height:0}
.th{display:grid;grid-template-columns:56px minmax(0,1fr) auto;gap:2px 14px;align-items:center;padding:12px 10px;border-radius:18px}.th:hover{background:var(--soft)}.th[aria-current]{background:var(--wash)}
.th .av{grid-row:1/3;--around:var(--list)}.th .av .lg{--s:56px!important;border-radius:17px}.th b.n{font-size:17.5px;font-weight:650;letter-spacing:-.01em;align-self:end;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.th time{font-size:14px;color:var(--ink3);align-self:end}.th .l{font-size:16px;color:var(--ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;align-self:start}.th .nw{justify-self:end;align-self:start;min-width:24px;height:24px;border-radius:99px;background:var(--blue);color:var(--onblue);display:grid;place-items:center;font-size:14px;font-weight:700;padding:0 7px}.th.un .l{color:var(--ink);font-weight:560}
.grp{font-size:15px;color:var(--ink3);padding:18px 12px 6px}
.strip{display:none}
.talk{background:var(--talk);display:flex;flex-direction:column;min-height:0;min-width:0;--around:var(--talk)}
.hd{flex:none;display:flex;align-items:center;gap:14px;padding:14px 28px;min-height:78px;background:var(--list);border-bottom:1px solid var(--line)}.hd h2{font-size:23px;font-weight:760;letter-spacing:-.03em;line-height:1.1}.hd p{font-size:16px;color:var(--ink2);line-height:1.3}.hd .r{margin-left:auto;display:flex;gap:8px}
.rb{width:46px;height:46px;border-radius:50%;display:grid;place-items:center;background:var(--soft);font-size:18px}.rb:hover{background:var(--wash)}.back,.inf{display:none}
.pin{flex:none;display:flex;gap:12px;align-items:center;padding:12px 28px;background:var(--list);border-bottom:1px solid var(--line);font-size:16px;line-height:1.3}.pin .ic{color:var(--blue)}
.msgs{flex:1;min-height:0;overflow-y:auto;padding:26px 28px 30px;display:flex;flex-direction:column;gap:26px}.msgs>*{width:100%;max-width:760px;margin-inline:auto}
.dd{text-align:center;font-size:15px;color:var(--ink3)}
.m{display:grid;grid-template-columns:46px minmax(0,1fr);gap:0 14px;align-items:start}.m>.fc,.m>.ag{margin-top:2px}.nm{display:flex;flex-wrap:wrap;gap:3px 9px;align-items:center;font-size:16px;margin-bottom:7px;color:var(--ink2);line-height:1.25}.nm b{color:var(--ink)}.nm .lg{border-radius:6px}.nm time{color:var(--ink3);font-size:15px}
.bub{display:inline-block;background:var(--bub);padding:13px 18px;border-radius:6px 22px 22px 22px;font-size:18px;line-height:1.4;max-width:100%}.bub+.bub,.bub+.att{margin-top:8px}
.att{background:var(--bub);border-radius:22px;padding:14px 26px 14px 14px;display:inline-flex;gap:20px;align-items:center;margin-top:8px;max-width:100%}.att .shot{border-radius:12px;flex:none;width:auto}.att .big1{height:350px}.att h3{font-size:22px;font-weight:700;letter-spacing:-.02em;line-height:1.18}.att p{margin-top:9px;line-height:1.38;color:var(--ink2)}.att .tx{padding:4px 12px 4px 0;max-width:270px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:9px;min-height:48px;padding:9px 22px;border-radius:99px;font-weight:650;font-size:17px;line-height:1.15;white-space:nowrap}.btn.p{background:var(--blue);color:var(--onblue)}.btn.p:hover{filter:brightness(.93)}.btn.o{background:var(--bub);box-shadow:inset 0 0 0 1.5px var(--blue);color:var(--blue)}.btn.o:hover{background:var(--wash)}
.do{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}.done{font-weight:560}.done button{text-decoration:underline;text-underline-offset:3px;padding:8px 4px}
.prv{display:block;background:var(--wash);border:1.5px dashed var(--blue);border-radius:22px;padding:18px 20px;margin-top:10px}.prv .k{display:flex;gap:13px;align-items:center;font-size:16px;color:var(--ink2);line-height:1.3;--around:var(--wash)}.prv .v{font-size:21px;font-weight:620;letter-spacing:-.012em;line-height:1.3;margin-top:13px}.prv .s{font-size:16px;color:var(--ink2);margin-top:5px}
.chg{display:flex;flex-wrap:wrap;gap:4px 14px;align-items:baseline;margin-top:13px;font-size:18px}.chg s{color:var(--ink2)}.chg b{font-size:27px;font-weight:740;letter-spacing:-.025em}
.mine{display:flex;justify-content:flex-end}.mine .bub{background:var(--blue);color:var(--onblue);border-radius:22px 6px 22px 22px;max-width:82%}
.duo{display:flex;gap:12px;margin-top:8px;flex-wrap:wrap}.duo a{background:var(--bub);border-radius:22px;padding:12px 12px 14px;display:block}.duo .shot{height:236px;width:auto;border-radius:12px}.duo b{display:block;margin-top:11px;font-weight:650;line-height:1.2}.duo small{font-size:15px;color:var(--ink2);display:block;margin-top:3px}.duo a:hover b{text-decoration:underline;text-underline-offset:3px}
.comp{flex:none;padding:0 28px 22px;background:var(--talk)}.comp form{max-width:760px;margin:0 auto;display:flex;align-items:center;gap:10px;background:var(--bub);border-radius:99px;padding:6px 6px 6px 24px;box-shadow:0 2px 14px rgb(10 30 90/.1)}.comp input{flex:1;min-width:0;border:0;background:none;outline:0;height:48px;font-size:18px}.comp input::placeholder{color:var(--ink3);opacity:1}.snd{width:48px;height:48px;border-radius:50%;background:var(--blue);color:var(--onblue);display:grid;place-items:center;font-size:19px;flex:none}
.info{background:var(--list);border-left:1px solid var(--line);overflow-y:auto;padding:26px 24px 32px;min-height:0;--around:var(--list)}.info .t{margin:34px 0 14px}.info>.t:first-child{margin-top:0}
.ev{display:grid;grid-template-columns:84px minmax(0,1fr);gap:12px;padding:8px 0 14px;line-height:1.3}.ev b{font-size:29px;font-weight:740;letter-spacing:-.04em;line-height:1;font-variant-numeric:tabular-nums}.ev small{display:block;color:var(--ink2);font-size:15.500px;margin-top:3px}.ev:hover span{text-decoration:underline;text-underline-offset:3px}.ev:hover small{text-decoration:none}
.log li{display:grid;grid-template-columns:52px 1fr;gap:10px;padding:7px 0;line-height:1.35;font-size:16px}.log time{color:var(--ink3);font-variant-numeric:tabular-nums}
.cid{text-align:center}.cid .lg{border-radius:26px}.cid h2{font-size:28px;font-weight:800;font-stretch:106%;letter-spacing:-.035em;line-height:1.05;margin-top:14px}.cid p{color:var(--ink2);margin-top:6px}.ct{display:flex;align-items:center;gap:12px;background:var(--soft);border-radius:20px;padding:12px;margin-top:20px;line-height:1.25;--around:var(--soft)}.ct span b{display:block}.ct .rb{background:var(--list);margin-left:0}.ct .rb:first-of-type{margin-left:auto}
.kn li{padding:0 0 16px;line-height:1.35}.kn p:first-child{font-weight:560;font-size:17px}.kn .s{display:flex;gap:8px;align-items:center;font-size:15px;color:var(--ink2);margin-top:5px}
.tg{display:flex;gap:10px}.tg svg{height:116px;width:auto;border-radius:10px}.opn a{display:flex;gap:13px;align-items:center;padding:8px 0;line-height:1.3}.opn .lg{border-radius:11px}.opn small{display:block;font-size:15.500px;color:var(--ink2)}.opn a:hover b{text-decoration:underline;text-underline-offset:3px}
@media (max-width:1240px){.app{grid-template-columns:88px 320px minmax(0,1fr)}.info{display:none}}
@media (min-width:761px){.asklist{display:none}}
@media (max-width:760px){
.app{display:block;position:relative}.rail{display:none}.list,.talk,.info{position:absolute;inset:0;border:0}.talk,.info{display:none}.open .list{display:none}.open .talk{display:flex}.showinfo .talk{display:none}.showinfo .info{display:block}
.lh{padding:16px 18px 10px}.sf{display:none}.lh .rb{display:grid}
.strip{display:flex;gap:4px;overflow-x:auto;padding:4px 14px 12px;scrollbar-width:none;flex:none}.strip a{flex:0 0 74px;display:grid;justify-items:center;gap:7px;font-size:13.500px;font-weight:560;text-align:center;line-height:1.1}.strip .lg{--s:56px!important;border-radius:18px}
.hoy{margin:2px 14px 6px;flex:none}.ths{padding-bottom:110px}
.asklist{position:absolute;inset:auto 0 0;padding:14px 14px calc(16px + env(safe-area-inset-bottom));background:linear-gradient(transparent,var(--list) 30%)}.asklist form{background:var(--bub);box-shadow:0 0 0 1.5px var(--line),0 6px 22px rgb(10 30 90/.16)}
.hd{padding:10px 14px;gap:10px;min-height:68px}.hd h2{font-size:20px}.hd p{font-size:14.500px}.back,.inf{display:grid}.hd .rb{width:44px;height:44px}.hd>.back{background:none;margin:0 -6px 0 -8px}.pin{padding:11px 16px;font-size:15.500px}
.msgs{padding:18px 14px 22px;gap:24px}.m{grid-template-columns:38px minmax(0,1fr);gap:0 10px}.m>.fc{--s:38px!important}.m>.ag{--s:36px!important}.bub{font-size:17.500px;padding:11px 16px}.att{display:block;padding:10px}.lh .mk{display:block}.att .shot.big1{width:100%;height:auto;max-height:none}.att .tx{max-width:none;padding:14px 6px 4px}.att h3{font-size:21px}.att .btn,.prv .btn{flex:1 1 auto}.prv{padding:16px;margin-left:-48px}.duo .shot{height:186px}.duo a{padding:9px 9px 12px}
.comp{padding:0 12px calc(12px + env(safe-area-inset-bottom))}.info{padding-top:12px}.info .back{margin-bottom:4px}}
'''


def thread(cur, i, name, t, last, n, href, un=True):
    a = ' aria-current="page"' if cur == i else ""
    act = f'href="{href}"' if href else 'href="#" data-say="En esta muestra solo se abre Obrador Lumbre."'
    b = f'<span class="nw" aria-label="{n} te esperan">{n}</span>' if n else "<span></span>"
    return f'<a class="th{" un" if n else ""}" {act}{a}><span class="av">{lg(i, 56)}</span><b class="n">{name}</b><time>{t}</time><span class="l">{last}</span>{b}</a>'


APPS = [("tareas", "Plane"), ("campanas", "Campañas"), ("citas", "Citas"), ("anuncios", "Anuncios"), ("webs", "Webs"), ("tiradas", "Tiradas")]


def shell(cur, talk, info, b2):
    rail = "".join(f'<a href="#" data-say="Aquí se abre {n}, con tu misma cuenta.">{ap(i, 46)}{n}</a>' for i, n in APPS)
    strip = "".join(f'<a href="#" data-say="Aquí se abre {n}, con tu misma cuenta.">{ap(i, 56)}{n}</a>' for i, n in APPS)
    hoy = f'<a class="th un hoy" href="b-inicio.html#hoy" data-hoy{" aria-current=page" if cur == "hoy" else ""}><span class="av">{ag("bea", 52)}</span><b class="n">Hoy, con tu agente</b><time>10:02</time><span class="l">Te esperan seis cosas</span><span class="nw" aria-label="6 te esperan">6</span></a>'
    return f'''{sample("b", b2)}<div class="app"><nav class="rail" aria-label="Aplicaciones"><a class="mk" href="b-inicio.html" aria-label="OikSys, inicio">{use("marca")}</a>{rail}<button class="me" data-say="Aquí está tu cuenta: tus datos, claro u oscuro, y salir." aria-label="Tu cuenta">{fc("bea", 46)}</button></nav>
<aside class="list" aria-label="Conversaciones"><div class="lh"><a class="mk" href="b-inicio.html" aria-label="Inicio">{use("marca")}</a><h1><b>OikSys</b><span>Agencia Tejado</span></h1><button class="rb inf" data-find aria-label="Buscar">{ico("buscar")}</button><button class="inf" data-say="Aquí está tu cuenta." aria-label="Tu cuenta">{fc("bea", 44)}</button></div>
<button class="sf" data-find>{ico("buscar")}Busca lo que sea</button><div class="strip">{strip}</div>
<div class="ths">{hoy}<p class="grp">Tus clientes</p>
{thread(cur, "lumbre", "Obrador Lumbre", "10:00", "Nora: ¿Lo ves bien?", 2, "b-cliente.html")}
{thread(cur, "papel", "Librería Papel de Río", "9:40", "La factura de noviembre venció ayer", 1, "")}
{thread(cur, "brizal", "Cocinas Brizal", "9:12", "Nora ha subido la historia", 1, "")}
{thread(cur, "timon", "Autoescuela Timón", "9:05", "Nora ha subido el horario", 1, "")}</div>
<div class="comp asklist"><form data-ask="b-inicio.html"><input placeholder="Pregunta a tu agente" aria-label="Pregunta a tu agente" autocomplete="off"><button class="snd" aria-label="Enviar">{ico("enviar")}</button></form></div></aside>
<section class="talk">{talk}</section><aside class="info">{info}</aside></div>'''


def msg(av, name, where, t, body):
    return f'<div class="m">{av}<div><p class="nm"><b>{name}</b>{where}<time>{t}</time></p>{body}</div></div>'


def en(i, n):
    return f'<span>en</span>{lg(i, 22)}<span>{n}</span>'


cartel_att = f'''<div class="att"><a href="#" data-say="Aquí se abre Campañas, en el cartel de Reyes.">{use("p-cartel", "shot big1", "Cartel de Reyes, versión 2")}</a><div class="tx"><h3>Cartel de Reyes, versión 2</h3><p>De 21 a 18 €, y el roscón más grande. Se imprime <b>mañana a las 9:00</b>.</p><div class="do"><a class="btn p" href="#" data-say="Aquí se abre Campañas, en el cartel de Reyes. Allí se aprueba o se pide un cambio.">Verlo en Campañas</a></div></div></div>'''
borrador = f'''<div class="prv" data-card><p class="k">{ag("bea", 34)}<span>Tu agente propone esta respuesta. Solo la ves tú.</span></p><p class="v">Hasta el 4 de enero a las 20:00.</p><p class="s">Lo confirmó Inés, la dueña, el 28 de diciembre.</p><div class="do"><button class="btn p" data-done="Enviada a Luis.">Enviársela</button><button class="btn o" data-say="Aquí escribes tú la respuesta.">Cambiarla</button></div></div>'''

hoy_talk = f'''<div class="hd"><button class="rb back" data-back aria-label="Volver">{ico("atras")}</button><span class="fx">{ag("bea", 44)}</span><div style="margin-left:6px"><h2>Hoy</h2><p>Todo lo que te espera, en orden</p></div></div>
<div class="msgs"><p class="dd">Miércoles, 30 de diciembre</p>
{msg(fc("nora", 46), "Nora", en("lumbre", "Obrador Lumbre"), "10:00", '<p class="bub">Ya está con el precio nuevo. ¿Lo ves bien?</p>' + cartel_att)}
{msg(fc("luis", 46), "Luis", en("lumbre", "Obrador Lumbre"), "9:55", '<p class="bub">¿Hasta cuándo se puede encargar el roscón?</p>' + borrador)}
{msg(ag("bea", 42), "Tu agente", en("papel", "Librería Papel de Río"), "9:40", '<div class="prv" style="margin-top:0" data-card><p class="k">Propone pasar «Pedir las fotos nuevas» al lunes, porque el viernes es fiesta.</p><p class="chg"><s>viernes, 1 de enero</s><b>lunes, 4 de enero</b></p><div class="do"><button class="btn p" data-done="Hecho. En Plane ya pone el lunes.">Sí, pásala</button><button class="btn o" data-done="Se queda el viernes.">No</button></div></div>')}
{msg(fc("nora", 46), "Nora", "", "9:12", f'<p class="bub">Estas dos también son para mañana.</p><div class="duo"><a href="#" data-say="Aquí se abre Campañas, en la historia de la inauguración.">{use("p-inaugura", "shot")}<b>Inauguración</b><small>Cocinas Brizal</small></a><a href="#" data-say="Aquí se abre Campañas, en el horario de enero.">{use("p-horario", "shot")}<b>Horario de enero</b><small>Autoescuela Timón</small></a></div>')}
{msg(ap("tareas", 46), "Plane", en("papel", "Librería Papel de Río"), "ayer", '<p class="bub">«Factura de noviembre» venció ayer.</p><div class="do" style="margin-top:10px"><a class="btn o" href="#" data-say="Aquí se abre Plane, en la factura de noviembre.">Abrirla en Plane</a></div>')}
</div><div class="comp"><form data-ask><input placeholder="Pregunta a tu agente" aria-label="Pregunta a tu agente" autocomplete="off"><button class="snd" aria-label="Enviar">{ico("enviar")}</button></form></div>'''

hoy_info = f'''<h2 class="t">Tu día</h2><a class="ev" href="b-cliente.html"><b>12:30</b><span>Enseñar a Inés los carteles de enero<small>Obrador Lumbre, en 2 h 10 min</small></span></a><a class="ev" href="#" data-say="Aquí se abre Citas, en esta cita."><b>17:15</b><span>Repasar el presupuesto<small>Cocinas Brizal</small></span></a>
<h2 class="t">Lo que ha hecho tu agente</h2><ul class="log"><li><time>10:02</time><span>Preparó la respuesta para Luis.</span></li><li><time>9:40</time><span>Propuso pasar una tarea al lunes.</span></li><li><time>9:38</time><span>Leyó lo que sabemos de Obrador Lumbre.</span></li><li><time>ayer</time><span>Quiso mirar Café de la Plazuela y no pudo, porque no llevas ese cliente.</span></li></ul>'''

cl_talk = f'''<div class="hd"><a class="rb back" href="b-inicio.html" aria-label="Volver">{ico("atras")}</a>{lg("lumbre", 46)}<div><h2>Obrador Lumbre</h2><p>Nora, Luis, tú y vuestros agentes</p></div><div class="r"><a class="rb" href="tel:600000000" aria-label="Llamar a Inés">{ico("tel")}</a><button class="rb inf" data-info aria-label="Todo sobre Obrador Lumbre">{ico("info")}</button></div></div>
<button class="pin" data-info>{ico("chincheta")}<span>Los encargos de roscón se cierran <b>el 4 de enero a las 20:00</b></span></button>
<div class="msgs"><p class="dd">Ayer</p><div class="mine"><p class="bub">Nora, el roscón se ve pequeño. Y el precio nuevo es 18 €.</p></div>
<p class="dd">Hoy</p>
{msg(ag("luis", 42), "El agente de Luis", "", "8:10", f'<div class="att" style="margin-top:0"><div class="tx" style="padding:6px 8px;max-width:none"><p style="margin:0;color:inherit;font-size:18px">Tres días sin encargos en el anuncio del roscón. En diciembre van 38, siete más que en noviembre.</p><span class="bars">{bars}</span><div class="do"><a class="btn o" href="#" data-say="Aquí se abre Anuncios, en Obrador Lumbre.">Abrir Anuncios</a></div></div></div>')}
{msg(fc("luis", 46), "Luis", "", "9:55", '<p class="bub">Lo miro ahora. ¿Hasta cuándo se puede encargar el roscón?</p>' + borrador)}
{msg(fc("nora", 46), "Nora", "", "10:00", '<p class="bub">Ya está con el precio nuevo. ¿Lo ves bien?</p>' + cartel_att)}
</div><div class="comp"><form data-post><input placeholder="Escribe sobre Obrador Lumbre" aria-label="Escribe sobre Obrador Lumbre" autocomplete="off"><button class="snd" aria-label="Enviar">{ico("enviar")}</button></form></div>'''

cl_info = f'''<button class="rb back" data-info aria-label="Volver a la conversación">{ico("atras")}</button><div class="cid">{lg("lumbre", 92)}<h2>Obrador Lumbre</h2><p>Panadería con tres tiendas</p></div>
<div class="ct">{fc("ines", 48)}<span><b>Inés Lumbre</b>La dueña</span><a class="rb" href="tel:600000000" aria-label="Llamar">{ico("tel")}</a><a class="rb" href="mailto:ines@obradorlumbre.example" aria-label="Escribir">{ico("correo")}</a></div>
<h2 class="t">Lo que sabemos</h2><ul class="kn"><li><p>Los encargos de roscón se cierran el 4 de enero a las 20:00.</p><p class="s">{fc("ines", 24)}Inés, el 28 de diciembre</p></li><li><p>Solo fotos hechas en el obrador, nunca de archivo.</p><p class="s">{fc("bea", 24)}Bea, el 12 de diciembre</p></li><li><p>El roscón sin azúcar se hace por encargo, y solo en la calle Real.</p><p class="s">{fc("ines", 24)}Inés, el 9 de diciembre</p></li></ul>
<h2 class="t">Lo que viene</h2><a class="ev" href="#" data-say="Aquí se abre Citas, en esta cita."><b>12:30</b><span>Los carteles de enero<small>Hoy, con Inés</small></span></a><a class="ev" href="#" data-say="Aquí se abre Citas, en esta cita."><b>8 ene</b><span>Fotos del obrador<small>A las 7:00, con Nora</small></span></a>
<h2 class="t">Lo que estáis haciendo</h2><a class="tg" href="#" data-say="Aquí se abre Campañas, en Obrador Lumbre.">{use("p-boceto", "shot", "Historia del roscón, en diseño")}{use("p-desayuno", "shot", "Desayunos de enero, publicado")}{use("p-cartel", "shot", "Cartel de Reyes, por aprobar")}</a>
<h2 class="t">Abrir</h2><div class="opn"><a href="#" data-say="Aquí se abre Plane, en Obrador Lumbre.">{ap("tareas", 42)}<span><b>Plane</b><small>4 tareas, ninguna con retraso</small></span></a><a href="#" data-say="Aquí se abre Campañas, en Obrador Lumbre.">{ap("campanas", 42)}<span><b>Campañas</b><small>4 piezas, una te espera</small></span></a><a href="#" data-say="Aquí se abre Anuncios, en Obrador Lumbre.">{ap("anuncios", 42)}<span><b>Anuncios</b><small>38 encargos en diciembre</small></span></a></div>'''

B_JS = '''<script>
const D=document.body,wide=()=>innerWidth>760;
if(location.hash==='#hoy')D.classList.add('open');
$$('[data-hoy]').forEach(a=>a.addEventListener('click',e=>{if(D.dataset.p==='inicio'){e.preventDefault();D.classList.add('open')}}));
$$('[data-back]').forEach(a=>a.addEventListener('click',()=>{D.classList.remove('open');history.replaceState(null,'','#')}));
$$('[data-info]').forEach(a=>a.addEventListener('click',()=>{if(!wide())D.classList.toggle('showinfo');else $('.info').scrollTo({top:200,behavior:'smooth'})}));
const M=$('.msgs'),end=()=>M.scrollTo({top:M.scrollHeight,behavior:'smooth'});
const mine=v=>{const d=document.createElement('div');d.className='mine';d.innerHTML='<p class="bub"></p>';d.firstChild.textContent=v;M.append(d)};
const bot=()=>{const d=document.createElement('div');d.className='m';d.innerHTML='<span class="ag" style="--s:42px"><svg viewBox="6 6 88 88"><use href="#agente"/></svg></span><div><p class="nm"><b>Tu agente</b></p><p class="bub">En la muestra no hay ningún agente detrás. Aquí contestaría con lo que sabe la empresa, y diría de dónde lo ha sacado.</p></div>';M.append(d);end()};
$$('form[data-ask],form[data-post]').forEach(f=>f.addEventListener('submit',e=>{e.preventDefault();const i=$('input',f),v=i.value.trim();if(!v)return i.focus();i.value='';if(f.dataset.ask&&D.dataset.p!=='inicio'){location.href='b-inicio.html#hoy';return}D.classList.add('open');mine(v);end();if('ask' in f.dataset)setTimeout(bot,700)}));
if(D.dataset.p==='cliente'){const l=M.lastElementChild;M.scrollTop=l.offsetTop-M.offsetTop-14}
</script>'''
EXTRA = ".bars{display:flex;gap:4px;align-items:flex-end;height:74px;margin-top:14px}.bars i{flex:1;background:var(--blue);min-height:4px;border-radius:3px 3px 0 0}.bars i.z{background:var(--bad)}"

page("b-inicio.html", "B · Inicio", B + EXTRA, shell("hoy", hoy_talk, hoy_info, "inicio"), "b-cliente.html")
page("b-cliente.html", "B · Obrador Lumbre", B + EXTRA, shell("lumbre", cl_talk, cl_info, "cliente"), "b-cliente.html", "open")
for n, p in (("b-inicio.html", "inicio"), ("b-cliente.html", "cliente")):
    f = OUT / n
    f.write_text(f.read_text(encoding="utf-8").replace("<body class=", f'<body data-p="{p}" class=').replace("</body>", B_JS + "</body>"), encoding="utf-8")
