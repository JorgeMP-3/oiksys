"""The mail and the account: correo.html and cuenta.html. python3 primer-dia-cuenta.py
correo.html: what is inside .carta is a mail, with what Gmail and Outlook read: tables, Arial, no letter of ours, no SVG and no colour but the button.
cuenta.html: pages of Authentik. Only what its CSS, its titles and its texts can do."""
import importlib
import random
import sys
sys.dont_write_bytecode = True
import arte
import pc
from pc import AQUI, BRAND, fc, who, page, use
pd = importlib.import_module("primer-dia")

MODE = '''const $=(s,e=document)=>e.querySelector(s),$$=(s,e=document)=>[...e.querySelectorAll(s)];
const MB=$('.mode'),night=matchMedia('(prefers-color-scheme:dark)'),dark=()=>(document.documentElement.dataset.mode||(night.matches?'dark':'light'))==='dark',lab=()=>MB.textContent=dark()?'Verlo en claro':'Verlo en oscuro';MB.hidden=false;lab();night.addEventListener('change',lab);MB.onclick=()=>{const m=document.documentElement.dataset.mode=dark()?'light':'dark';try{localStorage.modo=m}catch{}lab()};
const T=$('.toast');let tt;function say(m){clearTimeout(tt);T.textContent=m;try{T.showPopover()}catch{}requestAnimationFrame(()=>T.classList.add('on'));tt=setTimeout(()=>T.classList.remove('on'),3600)}
document.addEventListener('click',e=>{const x=e.target.closest('[data-say]');if(x){e.preventDefault();say(x.dataset.say)}});
'''
TOAST = '<div class="toast" popover="manual" role="status"></div>'

# ---------------------------------------------------------------- el correo
A = 'style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;padding:0 0 18px"'


def letter(extra=""):
    """The mail itself, as it would be sent. Without a ground or a colour of letter, it takes those of the program where it is read."""
    return f'''<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px">
<tr><td {A}>Hola, Nuria:</td></tr>{extra}
<tr><td {A}><b>Marta Roble te ha abierto una cuenta en OikSys.</b> Es el sitio donde Agencia Tejado tiene su trabajo: los clientes, las citas y lo que hay que saber de cada uno.</td></tr>
<tr><td {A}>Ábrelo en el ordenador con el que vas a trabajar. No hay que inventar ninguna contraseña: te pedirá la cara, la huella o el PIN con el que ya lo enciendes.</td></tr>
<tr><td style="padding:4px 0 24px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#0047ff"><a href="cuenta.html" style="display:inline-block;padding:14px 26px;font-family:Arial,Helvetica,sans-serif;font-size:17px;line-height:22px;font-weight:bold;color:#ffffff;text-decoration:none">Abrir mi cuenta</a></td></tr></table></td></tr>
<tr><td {A}>El botón sirve una sola vez, hasta el jueves 31 de diciembre a las 10:05.</td></tr>
<tr><td {A}>¿Dudas de si este correo es de verdad? Haces bien. Pregúntaselo a Marta antes de pulsar.</td></tr>
<tr><td style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:21px;padding:14px 0 0">OikSys, el portal de Agencia Tejado<br>Lo recibes porque te ha invitado Marta Roble.</td></tr></table>'''


note = f'''<tr><td style="padding:0 0 22px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td valign="top" style="padding:2px 14px 0 0">{fc("marta", 52)}</td><td style="font-family:Arial,Helvetica,sans-serif;font-size:18px;line-height:26px">«Hoy a las 12:30 viene Inés, de Obrador Lumbre. Entra antes y mira su cartel.»<br><span style="font-size:14px;line-height:21px">Marta Roble</span></td></tr></table></td></tr>'''


def mail(i, state, body):
    return f'''<article class="abierto" id="{i}"><p class="est{" no" if i == "palabras" else ""}">{state}</p><h1>Nuria, ya puedes entrar en Agencia Tejado</h1><div class="de"><span class="ini1">M</span><span><b>Marta Roble, de Agencia Tejado</b> <i>&lt;oiksys@agenciatejado.example&gt;</i><small>para mí</small></span><time>10:05</time></div><div class="carta">{body}</div></article>'''


def item(who_, subject, text, when, on=False):
    return f'<li{" aria-current=true" if on else ""}><b>{who_}</b><time>{when}</time><span>{subject}</span><small>{text}</small></li>'


correo = f'''<div class="buzon"><aside><p class="bz">Correo de Nuria</p><ul>{item("Marta Roble, de Agencia Tejado", "Nuria, ya puedes entrar en Agencia Tejado", "Hola, Nuria: Marta Roble te ha abierto una cuenta en OikSys.", "10:05", True)}{item("Julia Vega", "¡Suerte hoy!", "Cuéntame luego qué tal el primer día.", "8:12")}{item("Marta Roble", "Te esperamos el miércoles", "A las diez, en la segunda planta. Pregunta por mí.", "28 dic")}{item("Julia Vega", "La cena del 31", "Al final somos siete.", "27 dic")}</ul></aside>
<div class="lee"><div class="f"><button data-c="ya" aria-pressed="true">Listo para hacer</button><button data-c="palabras" aria-pressed="false">Con unas palabras de Marta (falta construirlo)</button></div>{mail("ya", "Listo para hacer", letter())}{mail("palabras", "Falta construirlo: que Marta escriba una línea al invitar, y que el correo lleve su foto", letter(note))}</div></div>{TOAST}'''
CCSS = '''
.buzon{display:grid;grid-template-columns:360px minmax(0,1fr);min-height:calc(100vh - var(--top));font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.4;letter-spacing:0;background:light-dark(#fff,#1b1b1c);color:light-dark(#1c1c1e,#e4e4e6)}
.buzon aside{background:light-dark(#f3f4f6,#131314);padding:26px 0}.bz{padding:0 24px 18px;font-size:17px;font-weight:bold}.buzon li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 12px;padding:14px 24px;color:light-dark(#55585f,#a9abb1)}.buzon li b{font-weight:normal;color:inherit;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.buzon li time{font-size:13px}.buzon li span,.buzon li small{grid-column:1/-1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:14px;color:inherit}
.buzon li[aria-current]{background:light-dark(#fff,#1b1b1c);color:inherit}.buzon li[aria-current] b,.buzon li[aria-current] span{font-weight:bold}.buzon li[aria-current] small{color:light-dark(#55585f,#a9abb1)}
.lee{padding:24px 56px 60px;min-width:0}.lee>.f{display:flex;gap:4px;margin:0 0 26px -12px;font-family:Archivo,sans-serif}.lee .f button{padding:8px 12px;font-weight:620;font-size:16px;color:var(--ink2);border-radius:2px}.lee .f button[aria-pressed=true]{background:var(--ink);color:var(--bg)}
.est{display:none}.abierto h1{font:bold 25px/1.25 Arial,Helvetica,sans-serif;margin-bottom:22px}.de{display:grid;grid-template-columns:44px minmax(0,1fr) auto;gap:14px;align-items:center;margin-bottom:28px}.de i{font-style:normal;color:light-dark(#55585f,#a9abb1)}.de small,.de time{font-size:14px;color:light-dark(#55585f,#a9abb1)}.de small{display:block}.ini1{display:grid;place-items:center;width:44px;height:44px;border-radius:50%;background:light-dark(#5b6270,#6d7482);color:#fff;font-size:20px}
.carta{padding-left:58px}.lee:not(.dos) #palabras,.lee.dos #ya{display:none}.carta a:focus-visible{outline:3px solid light-dark(#0b0b0f,#fff);outline-offset:3px}
@media (min-width:2200px) and (min-height:900px){.buzon{grid-template-columns:520px minmax(0,1fr);font-size:18px}.lee{display:grid;grid-template-columns:1fr 1fr;padding:0;align-items:stretch}.lee>.f{display:none}.lee .abierto,.lee:not(.dos) #palabras,.lee.dos #ya{display:block;padding:44px 90px 60px}.lee #palabras{background:light-dark(#f8f9fb,#171718)}
.est{display:inline-block;margin:0 0 40px -14px;padding:9px 14px;font:620 18px/1.3 Archivo,sans-serif;background:light-dark(#0047ff,#e9ebef);color:light-dark(#fff,#0b0b0f)}.est.no{background:none;box-shadow:inset 0 0 0 2px currentColor;color:var(--ink)}
.abierto h1{font-size:38px;margin-bottom:34px}.de{font-size:19px;grid-template-columns:56px minmax(0,1fr) auto;gap:18px;margin-bottom:40px}.ini1{width:56px;height:56px;font-size:25px}.de small,.de time{font-size:16px}.carta{padding-left:74px;zoom:1.32}.carta{padding-left:56px}.buzon aside{padding:44px 0}.bz{font-size:21px;padding:0 34px 24px}.buzon li{padding:20px 34px}.buzon li time{font-size:15px}.buzon li span,.buzon li small{font-size:16.500px}}
@media (max-width:820px){.buzon{display:block}.buzon aside{display:none}.lee{padding:18px 20px 40px}.carta{padding-left:0}.de i{display:none}.abierto h1{font-size:22px}body{padding-bottom:0}}
'''
CJS = MODE + '''const L=$('.lee'),put=k=>{L.classList.toggle('dos',k==='palabras');$$('[data-c]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.c===k))};$$('[data-c]').forEach(b=>b.onclick=()=>put(b.dataset.c));if(location.hash==='#palabras')put('palabras');'''

# ---------------------------------------------------------------- la cuenta
fino = lambda i, body: arte.sym("i-" + i, "0 0 24 24", f'<g fill="none" stroke="currentColor" stroke-width="1.500" stroke-linecap="round" stroke-linejoin="round">{body}</g>')
fino("cara", '<path d="M4 8V5.500A1.500 1.500 0 0 1 5.500 4H8M16 4h2.500A1.500 1.500 0 0 1 20 5.500V8M20 16v2.500a1.500 1.500 0 0 1-1.500 1.500H16M8 20H5.500A1.500 1.500 0 0 1 4 18.500V16M9 9.500v1M15 9.500v1M9 14.500c1.800 1.600 4.200 1.600 6 0"/>')
fino("huella", '<path d="M3.800 15.500V11a8.200 8.200 0 0 1 13.600-6.200M19.500 7.600c.5 1 .7 2.200.7 3.400v4M6.800 18.800c-.2-1.500-.2-3-.2-7.800a5.400 5.400 0 0 1 10.800 0v5.800M9.700 20.600c-.4-2-.4-4.600-.4-9.600a2.700 2.700 0 0 1 5.400 0c0 4 0 6.500-.3 9.200M12 11c0 4.200 0 7.200.2 10.200"/>')
fino("pin", '<rect x="3" y="7.500" width="18" height="9" rx="1"/><path d="M7.500 12h.01M12 12h.01M16.500 12h.01" stroke-width="3"/>')
random.seed(7)
eye = lambda x, y: f'<path d="M{x} {y}h7v7h-7z"/><path d="M{x+1} {y+1}h5v5h-5z" fill="#fff"/><path d="M{x+2} {y+2}h3v3h-3z"/>'
qr = "".join(f'<path d="M{x} {y}h1v1h-1z"/>' for y in range(25) for x in range(25) if random.random() < .48 and not ((x < 8 or x > 16) and y < 8 or x < 8 and y > 16))
QR = f'<svg class="qr" viewBox="-2 -2 29 29" role="img" aria-label="Dibujo de muestra. No lleva a ningún sitio" shape-rendering="crispEdges"><path d="M-2-2h29v29h-29z" fill="#fff"/><g fill="#0b0b0f">{qr}{eye(0, 0)}{eye(18, 0)}{eye(0, 18)}</g></svg>'
ways = "".join(f'<li>{pc.ico(i)}{t}</li>' for i, t in (("cara", "La cara"), ("huella", "La huella"), ("pin", "El PIN")))
ACC = '<p class="acc">Tu cuenta: <b>nuria@agenciatejado.example</b></p>'


def step(i, title, body, does):
    return f'<section class="paso" data-p="{i}" hidden>{pc.lg("c-tejado", 64)}<h2 class="big">{title}</h2>{body}<div class="do">{does}</div></section>'


to = lambda p, t, k="p", key="": f'<button class="btn {k}" data-to="{p}">{t}{" <kbd>Intro</kbd>" if key else ""}</button>'
cuenta = f'''<div class="puerta"><main class="fondo on-blue">{BRAND.replace(' href="index.html"', "").replace("<a ", "<span ").replace("</a>", "</span>")}
<div class="lema mio1"><h1 class="big">Nuria, ya tienes sitio en Agencia Tejado</h1><p>{who("Marta Roble", 56)}<span>Te ha invitado Marta Roble<small>Hoy a las 10:05</small></span></p></div>
<div class="lema suyo"><h1 class="big">Todo tu trabajo, bajo un mismo techo.</h1></div></main>
<div class="lado">
{step("inicio", "Entra sin contraseña", f'<p>Este aparato te pedirá lo mismo que al desbloquear la pantalla.</p><ul class="ways">{ways}</ul><p>Después te preguntará si quieres guardar una llave para esta cuenta. <b class="nb">Di que sí.</b></p>', to("ventana", "Abrir mi cuenta", key=1)) .replace("</section>", f'{ACC}<p class="peq">Quien sepa el PIN de este aparato podrá entrar como tú. Al seguir tienes 15 minutos, y si aquí hay otra cuenta abierta, se cerrará.</p><p class="otra"><button data-to="sin-cara"><u>Este aparato no puede</u></button></p></section>')}
{step("ventana", "Mira tu aparato", '<p>La ventana que se ha abierto es suya, no de OikSys. Te pide la cara, la huella o el&nbsp;PIN.</p><p>Lo que le enseñes no sale de este aparato.</p>', to("sin-cara", "Usar contraseña y códigos", "o"))}
{step("no-ha-podido", "No se ha podido", '<p>Prueba otra vez: a veces basta con mirar a la cámara o elegir el&nbsp;PIN.</p><p>Si este aparato no puede, usa contraseña y códigos.</p>', to("ventana", "Volver a intentarlo") + to("sin-cara", "Usar contraseña y códigos", "o"))}
{step("sin-cara", "Ten el móvil a mano", '<p>Entrarás con una contraseña y con un código que te da el móvil.</p><p>Hace falta una aplicación de códigos: <b>Google Authenticator</b>, <b>Microsoft Authenticator</b> o la que ya uses. Si no tienes ninguna, instálala antes de seguir.</p>', to("contrasena", "Ya la tengo", key=1) + to("inicio", "Prefiero la cara o el PIN", "o")).replace("</section>", f'{ACC}<p class="peq">Al seguir tienes 15 minutos, y si aquí hay otra cuenta abierta, se cerrará.</p></section>')}
{step("contrasena", "Inventa una contraseña", '<form id="fc" novalidate><label>Contraseña nueva (12 caracteres como mínimo)<input type="password" id="c1" autocomplete="off"></label><label>Repite la contraseña<input type="password" id="c2" autocomplete="off"></label><p class="err" role="alert" hidden></p></form>', '<button class="btn p" form="fc">Seguir <kbd>Intro</kbd></button>').replace("</section>", ACC + "</section>")}
{step("codigos", '<span class="enpc">Apunta con el móvil a este dibujo</span><span class="enmovil">Copia la clave en tu aplicación</span>', f'''<div class="dosc"><div>{QR}<button class="btn o" data-say="Aquí se copia la clave, para pegarla en la aplicación.">Copiar la clave</button></div><form id="fq" novalidate><p class="enpc">En la aplicación de códigos, pulsa añadir y apunta aquí con la cámara. Si la tienes en este mismo aparato, copia la clave y pégala en ella.</p><label>Código de 6 cifras<input id="c6" inputmode="numeric" maxlength="6" autocomplete="off"></label><p class="err" role="alert" hidden></p><button class="btn p">Entrar <kbd>Intro</kbd></button></form></div>''', "").replace('<div class="dosc">', '<p class="enmovil">Pulsa «Copiar la clave». En tu aplicación de códigos, añade una cuenta escribiendo la clave y pégala allí. Después vuelve aquí y escribe las 6 cifras que te da.</p><div class="dosc">')}
{step("entrar", "Entra en Agencia Tejado", '<p>Con tu cuenta de siempre.</p>', '<button class="btn p" data-say="Aquí se abre tu Inicio.">Entrar <kbd>Intro</kbd></button>').replace("</section>", '<p class="peq">¿Primera vez? Pide una invitación a quien administra.</p></section>')}
{step("usado", "Este enlace ya no sirve", '<p>Vale una sola vez, y como mucho 24 horas.</p><p><b>Si ya entraste alguna vez,</b> entra como siempre.</p>', '<button class="btn p" data-say="Aquí se abre la entrada, con la cara, la huella o el PIN.">Entrar en Agencia Tejado</button>').replace("</section>", '<p class="tras"><b>Si es la primera vez,</b> pide otro a quien te invitó. Su nombre está en el correo. Si lo dejaste a medias, no se ha guardado nada.</p></section>')}
</div></div>
<div class="so" hidden><p class="deq">Esta ventana la pone el ordenador. Cada uno tiene la suya.</p><div role="dialog" aria-label="Ventana del ordenador">{pc.ico("cara")}<b>¿Guardar una llave para entrar?</b><p>agenciatejado.example<br>nuria@agenciatejado.example</p><p>Mira a la cámara, pon el dedo o escribe tu PIN.</p><div><button data-to="no-ha-podido">Cancelar</button><button data-in>Continuar</button></div></div></div>{TOAST}'''
PCSS = '''
.puerta{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);min-height:calc(100vh - var(--top))}
.fondo{background:var(--lead);color:var(--onlead);display:flex;flex-direction:column;padding:28px 64px 64px;--m1:light-dark(#80a3ff,#0e8f99);--m2:light-dark(#b9cbff,#14b9c4);--m3:light-dark(#fff,#19e3f0);box-shadow:inset -3px 0 0 light-dark(transparent,#19e3f0)}.fondo .brand{padding:0}
.lema{margin-top:auto}.lema h1{font-size:clamp(44px,5vw,124px);max-width:8.700em}.lema p{display:flex;gap:16px;align-items:center;margin-top:34px;font-size:19px;line-height:1.3;--fb:light-dark(#fff,#e9ebef)}.lema .fc>i:only-child{background:light-dark(#fff,#e9ebef);color:light-dark(#0047ff,#0b0b0f)}.lema small{display:block;color:inherit;opacity:.88;margin-top:2px}
.puerta:not(.pers) .mio1,.puerta.pers .suyo{display:none}
.lado{display:grid;align-items:center;padding:40px 72px;background:var(--side)}.paso{max-width:520px;animation:come .2s ease-out}.paso h2{font-size:clamp(34px,2.9vw,64px);margin:26px 0 18px}.paso>p{font-size:18px;line-height:1.42;margin-bottom:14px}.paso .do{margin-top:26px}.paso .acc{margin:26px 0 0;font-size:16px}.paso .peq{font-size:15px;color:var(--ink2);margin:10px 0 0;line-height:1.4}.paso .otra{margin:18px 0 0;font-size:16px;color:var(--act)}.paso .otra u{text-underline-offset:4px}.paso .tras{margin-top:28px}
.ways{display:flex;gap:12px;margin:22px 0 24px}.ways li{flex:1;display:grid;gap:12px;padding:18px 16px 14px;background:var(--soft);font-weight:640;font-size:16px}.ways .ic{width:52px;height:52px;color:var(--blue)}
.paso h2+form{padding-top:8px}.paso label{display:block;font-size:16px;font-weight:620;margin-bottom:16px}.paso input{display:block;width:100%;height:54px;margin-top:7px;padding:0 14px;border:0;border-radius:2px;background:var(--field);box-shadow:inset 0 0 0 1.5px light-dark(#7f8592,#6f7582);font-size:19px}.paso input:focus{outline:0;box-shadow:inset 0 0 0 3px var(--blue)}#c6{font:700 30px/1 var(--mono);letter-spacing:.3em}.err{color:var(--bad);font-weight:620}
.dosc{display:grid;grid-template-columns:210px minmax(0,1fr);gap:24px;align-items:start}.dosc .qr{width:210px;height:210px;box-shadow:0 0 0 1px var(--line)}.dosc p{font-size:17px;line-height:1.4;margin-bottom:16px}.dosc>div .btn{width:100%;margin-top:14px}.paso .enmovil{display:none}
.so{position:fixed;inset:0;z-index:50;display:grid;place-content:center;justify-items:center;gap:16px;background:rgb(6 8 18/.62);font-family:system-ui,-apple-system,"Segoe UI",sans-serif}.so{padding-top:190px}.so[hidden]{display:none}.nb{white-space:nowrap}.so .deq{color:#fff;font:620 17px/1.3 Archivo,sans-serif}.so [role=dialog]{width:min(430px,calc(100vw - 40px));padding:28px;border-radius:14px;background:light-dark(#f6f6f7,#2c2c2e);color:light-dark(#1c1c1e,#f2f2f4);text-align:center;font-size:15px;line-height:1.45;box-shadow:0 30px 80px rgb(0 0 0/.5)}.paso[data-p=ventana]{align-self:start}.paso[data-p=ventana]>.lg{display:none}.so .ic{display:block;margin:0 auto;width:64px;height:64px;color:light-dark(#4a4d55,#c9cbd1)}.so b{display:block;font-weight:700;font-size:19px;margin:14px 0 8px}.so [role=dialog]>div{display:flex;gap:10px;margin-top:22px}.so p{margin-bottom:8px}.so button{flex:1;padding:12px;border-radius:9px;text-align:center;font-weight:600;background:light-dark(#dedfe3,#48484b)}.so button[data-in]{background:light-dark(#3a3d45,#e4e4e8);color:light-dark(#fff,#1c1c1e)}
@media (max-height:830px) and (min-width:1000px){.lado{padding-block:18px}.paso h2{margin:16px 0 12px;font-size:34px}.paso>.lg{--s:48px!important}.ways{margin:14px 0}.ways li{padding:12px}.ways .ic{width:38px;height:38px}.paso .do{margin-top:16px}.paso .acc{margin-top:16px}}
@media (min-width:2200px) and (min-height:900px){.puerta{grid-template-columns:minmax(0,1.5fr) minmax(0,1fr)}.fondo{padding:44px 96px 110px}.fondo .brand>svg{width:52px;height:52px}.fondo .brand b{font-size:29px}.fondo .brand i{font-size:20px}.lema h1{font-size:172px}.lema p{font-size:26px;margin-top:56px;gap:22px}.lema p .fc{--s:80px!important}.lema small{font-size:21px}.lado{padding:60px 130px}.paso{max-width:860px}.paso>.lg{--s:104px!important}.paso h2{font-size:78px;margin:44px 0 30px}.paso>p{font-size:27px;margin-bottom:22px}.ways{gap:18px;margin:36px 0 38px}.ways li{padding:30px 26px 24px;font-size:23px;gap:20px}.ways .ic{width:92px;height:92px}.paso .do{margin-top:44px;gap:16px}.paso .btn{min-height:72px;padding:14px 32px;font-size:23px}.paso .acc{font-size:22px;margin-top:44px}.paso .peq{font-size:20px;margin-top:14px;max-width:44ch}.paso .otra{font-size:21px;margin-top:26px}.paso label{font-size:22px;margin-bottom:26px}.paso input{height:76px;font-size:26px;padding:0 20px}#c6{font-size:44px}.dosc{grid-template-columns:340px minmax(0,1fr);gap:40px}.dosc .qr{width:340px;height:340px}.dosc p{font-size:23px}.paso .tras{margin-top:44px}.so [role=dialog]{zoom:1.35}.so .deq{font-size:23px}}
@media (max-width:820px){body{padding-bottom:0}.puerta{display:block}.fondo{padding:6px 20px 28px;box-shadow:none}.fondo .suyo,.puerta:has([data-p=contrasena]:not([hidden])) .mio1{display:none}.so .deq{margin:0 20px;padding:8px 12px;background:#0b0b0f}.lema h1{font-size:40px;margin-top:20px}.lema p{margin-top:18px}.lado{padding:28px 20px 40px}.dosc{grid-template-columns:minmax(0,1fr)}.ways li{padding:14px 12px}.paso .btn{width:100%}}
@media (max-width:560px){.enpc,.dosc .qr{display:none}.paso .enmovil{display:revert}.dosc{gap:22px}.dosc>div .btn{margin-top:4px}}
'''
PJS = MODE + '''const W=$('.so'),D0=$('.puerta');
function go(p,push){if(!$(`.paso[data-p="${p}"]`))p='inicio';$$('.paso').forEach(x=>x.hidden=x.dataset.p!==p);W.hidden=p!=='ventana';D0.classList.toggle('pers',p==='inicio'||p==='contrasena'||p==='sin-cara');if(push)history.pushState(null,'','#'+p);const f=p==='ventana'?$('[data-in]'):$(`.paso[data-p="${p}"] :is(input,.btn)`);if(push)f?.focus({preventScroll:true})}
document.addEventListener('click',e=>{const x=e.target.closest('[data-to]');if(x)go(x.dataset.to,1);if(e.target.closest('[data-in]'))location.href='primer-dia.html'});
const bad=(f,m)=>{const p=$('.err',f);p.hidden=!m;p.textContent=m||''};
$('#fc').onsubmit=e=>{e.preventDefault();const a=$('#c1').value,b=$('#c2').value;if(a.length<12){bad(e.target,'La contraseña debe tener al menos 12 caracteres.');return $('#c1').focus()}if(a!==b){bad(e.target,'No son iguales. Escríbela otra vez.');return $('#c2').focus()}bad(e.target);go('codigos',1)};
$('#fq').onsubmit=e=>{e.preventDefault();if(!/^\\d{6}$/.test($('#c6').value)){bad(e.target,'Son 6 cifras. Cambian cada medio minuto.');return $('#c6').focus()}location.href='primer-dia.html'};
const at=()=>go(location.hash.slice(1)||'inicio');addEventListener('popstate',at);addEventListener('hashchange',at);at();
addEventListener('keydown',e=>{if(e.key==='Escape'&&!W.hidden)go('no-ha-podido',1);if(e.key==='Enter'&&!e.repeat&&!e.target.closest('button,a,input')){e.preventDefault();(W.hidden?$('.paso:not([hidden]) .btn.p'):$('[data-in]'))?.click()}});'''

if __name__ == "__main__":
    page("correo.html", "El correo que recibe Nuria · OikSys", correo + f"<script>{CJS}</script>", extra=CCSS)
    page("cuenta.html", "Abrir la cuenta · OikSys", cuenta + f"<script>{PJS}</script>", extra=pd.CSS + PCSS)
    print("ok")
