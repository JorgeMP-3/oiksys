"""Construye las cuatro páginas de las dos direcciones. Datos inventados. python3 build.py"""
import json
import pathlib
import arte
from arte import use

OUT = pathlib.Path(__file__).resolve().parent.parent


def fc(i, s=36, label=None):
    return f'<span class="fc" style="--s:{s}px">{use("f-" + i, "", label)}</span>'


def ag(owner="bea", s=36):
    return f'<span class="ag" style="--s:{s}px">{use("agente")}{fc(owner, round(s * .52))}</span>'


def lg(i, s=28):
    return f'<span class="lg" style="--s:{s}px">{use("l-" + i)}</span>'


def ap(i, s=28):
    return f'<span class="lg" style="--s:{s}px">{use("a-" + i)}</span>'


def ico(i):
    return use("i-" + i, "ic")


BASE = '''
@font-face{font-family:Archivo;src:url(archivo.woff2) format("woff2");font-weight:100 900;font-stretch:62% 125%;font-display:swap}
:root{color-scheme:light;--ink:#0b0b0f;--ink2:#444a58;--ink3:#626877;--bg:#fff;--soft:#f2f4f9;--line:#dfe3ec;--blue:#0047ff;--onblue:#fff;--bsoft:#e4ecff;--onsoft:#0a2a7d;--hero:#0047ff;--onhero:#fff;--bad:#b3261e;--badsoft:#fdebe8;--good:#1b7a2b;--card:#fff;--night:#0b0b0f;--cyan:#5ee7f2;--m1:#80a3ff;--m2:#4277ff;--m3:#0047ff}
@media (prefers-color-scheme:dark){:root{color-scheme:dark;--ink:#eff1f6;--ink2:#bcc2ce;--ink3:#9aa1af;--bg:#0f1014;--soft:#191b22;--line:#2d303a;--blue:#7ea0ff;--onblue:#07112e;--bsoft:#172654;--onsoft:#d3deff;--hero:#0a36c4;--bad:#ff9a90;--badsoft:#3a1a17;--good:#7fd48c;--card:#1d2028;--night:#1a2350}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{margin:0;font:400 17px/1.45 Archivo,system-ui,-apple-system,sans-serif;color:var(--ink);background:var(--bg);-webkit-font-smoothing:antialiased}
h1,h2,h3,p,ul,ol,figure{margin:0;padding:0}ul,ol{list-style:none}a{color:inherit;text-decoration:none}button,input,textarea{font:inherit;color:inherit}button{cursor:pointer;background:none;border:0;padding:0;text-align:inherit}
svg{display:block}.ps{font-family:Archivo;font-weight:820;font-stretch:112%;letter-spacing:-.03em}.pt{font-family:Archivo;font-weight:560}
.big{font-weight:820;font-stretch:112%;letter-spacing:-.035em;line-height:1;text-wrap:balance}
.t{font-size:20px;font-weight:650;letter-spacing:-.01em;line-height:1.25}
.fc{display:inline-block;flex:none;width:var(--s);height:var(--s);border-radius:50%;overflow:hidden}.fc svg{width:100%;height:100%}
.ag{position:relative;display:inline-grid;place-items:center;flex:none;width:var(--s);height:var(--s);background:var(--blue);color:var(--onblue);border-radius:var(--rag,3px)}.ag>svg{width:70%;height:70%}.ag>.fc{position:absolute;right:-18%;bottom:-18%;box-shadow:0 0 0 2px var(--around,var(--bg))}
.lg{display:inline-block;flex:none;width:var(--s);height:var(--s);border-radius:var(--rlg,3px);overflow:hidden}.lg svg{width:100%;height:100%}
.ic{width:1.25em;height:1.25em;flex:none}
.shot{display:block;box-shadow:0 0 0 1px rgb(127 127 127/.18);background:var(--soft)}
:focus-visible{outline:3px solid var(--blue);outline-offset:3px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.sample{display:flex;gap:4px 14px;align-items:center;justify-content:center;background:#0b0b0f;color:#c9cedb;font-size:14px;line-height:1.2;padding:0 12px;height:40px;white-space:nowrap}
.sample a{padding:7px 12px;border-radius:99px;color:#fff}.sample a[aria-current]{background:#fff;color:#0b0b0f;font-weight:650}
.toast{position:fixed;z-index:60;left:50%;bottom:104px;transform:translate(-50%,30px);opacity:0;pointer-events:none;max-width:min(92vw,520px);background:#0b0b0f;color:#fff;padding:14px 20px;font-size:16px;line-height:1.35;border-radius:var(--rt,4px);box-shadow:0 12px 40px rgb(0 0 0/.35);transition:.18s ease-out}.toast.on{opacity:1;transform:translate(-50%,0)}
.finder{position:fixed;inset:0;z-index:50;background:rgb(8 10 20/.55);display:none;padding:8vh 16px 16px}.finder.on{display:block}
.finder>div{max-width:680px;margin:0 auto;background:var(--bg);border-radius:var(--rt,4px);overflow:hidden;display:flex;flex-direction:column;max-height:80vh;box-shadow:0 24px 80px rgb(0 0 0/.4)}
.finder label{display:flex;align-items:center;gap:14px;padding:6px 12px 6px 20px;border-bottom:1px solid var(--line)}.finder input{flex:1;min-width:0;border:0;background:none;outline:0;font-size:21px;height:56px}.finder label button{padding:12px}
.finder ul{overflow:auto;padding:8px}.finder li a{display:flex;gap:14px;align-items:center;padding:9px 12px;border-radius:var(--rlg,3px)}.finder li a:hover,.finder li:first-child a{background:var(--soft)}
.finder li .th{width:44px;height:44px;flex:none;display:grid;place-items:center}.finder li .th svg{max-width:44px;max-height:44px;height:44px;width:auto;border-radius:var(--rlg,3px)}.finder li b{display:block;font-weight:600}.finder li small{color:var(--ink2);font-size:15px}.finder .no{padding:22px 20px;color:var(--ink2)}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
'''

COSAS = [
    ["Obrador Lumbre", "Cliente. Panadería con tres tiendas", "l-lumbre", "CLIENTE"],
    ["Cartel de Reyes", "Pieza de Obrador Lumbre para el roscón. Espera tu visto bueno", "p-cartel", ""],
    ["Los encargos de roscón se cierran el 4 de enero a las 20:00", "Lo que sabemos de Obrador Lumbre. Lo confirmó Inés", "f-ines", "CLIENTE"],
    ["El roscón sin azúcar solo se hace por encargo", "Lo que sabemos de Obrador Lumbre", "f-ines", "CLIENTE"],
    ["Historia del roscón", "Pieza de Obrador Lumbre. Nora la está diseñando", "p-boceto", ""],
    ["Vídeo del horno", "Pieza de Obrador Lumbre. Sale el 2 de enero", "p-horno", ""],
    ["Autoescuela Timón", "Cliente", "l-timon", ""], ["Cocinas Brizal", "Cliente", "l-brizal", ""], ["Librería Papel de Río", "Cliente", "l-papel", ""],
    ["Historia de la inauguración", "Pieza de Cocinas Brizal. Para mañana", "p-inaugura", ""],
    ["Horario de enero", "Pieza de Autoescuela Timón. Para mañana", "p-horario", ""],
    ["Factura de noviembre", "Tarea de Librería Papel de Río, en Plane. Venció ayer", "a-tareas", ""],
    ["Pedir las fotos nuevas", "Tarea de Librería Papel de Río, en Plane", "a-tareas", ""],
    ["Nora Vidal", "Diseño. Lleva contigo cuatro clientes", "f-nora", ""], ["Luis Pardo", "Anuncios", "f-luis", ""], ["Inés Lumbre", "La dueña de Obrador Lumbre", "f-ines", "CLIENTE"],
    ["Plane", "Aplicación. Tareas", "a-tareas", ""], ["Campañas", "Aplicación. Piezas y vistos buenos", "a-campanas", ""], ["Citas", "Aplicación", "a-citas", ""], ["Anuncios", "Aplicación", "a-anuncios", ""], ["Webs", "Aplicación", "a-webs", ""], ["Tiradas de imprenta", "Aplicación. La hizo Luis", "a-tiradas", ""],
]

JS = '''
const $=(s,e=document)=>e.querySelector(s),$$=(s,e=document)=>[...e.querySelectorAll(s)];
let tt;const say=m=>{const t=$('.toast');t.textContent=m;t.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('on'),3400)};
const plain=s=>s.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase();
const COSAS=%s,F=$('.finder'),FI=$('.finder input'),FL=$('.finder ul');
const VB=id=>document.getElementById(id).getAttribute('viewBox');
function find(){const q=plain(FI.value.trim()).split(/\\s+/).filter(Boolean);const r=COSAS.filter(c=>q.every(w=>plain(c[0]+' '+c[1]).includes(w))).slice(0,q.length?9:6);
FL.innerHTML=r.length?r.map(c=>`<li><a href="${c[3]?'%s':'#'}" ${c[3]?'':'data-say="Aquí se abre «'+c[0]+'»"'}><span class="th"><svg viewBox="${VB(c[2])}"><use href="#${c[2]}"/></svg></span><span><b>${c[0]}</b><small>${c[1]}</small></span></a></li>`).join(''):`<li class="no">Nada con ese nombre. ¿Se lo preguntas al equipo?</li>`}
const openF=()=>{F.classList.add('on');FI.value='';find();FI.focus()},shut=()=>F.classList.remove('on');
FI.addEventListener('input',find);F.addEventListener('click',e=>{if(e.target===F||e.target.closest('[data-shut]'))shut()});
addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openF()}if(e.key==='Escape')shut()});
document.addEventListener('click',e=>{const f=e.target.closest('[data-find]');if(f){e.preventDefault();openF();return}
const s=e.target.closest('[data-say]');if(s){e.preventDefault();shut();say(s.dataset.say)}
const d=e.target.closest('[data-done]');if(d){const c=d.closest('[data-card]');const b=$('.do',c);b.dataset.old=b.innerHTML;b.innerHTML='<p class="done">'+d.dataset.done+' <button data-undo>Deshacer</button></p>';c.classList.add('isdone')}
const u=e.target.closest('[data-undo]');if(u){const c=u.closest('[data-card]');const b=$('.do',c);b.innerHTML=b.dataset.old;c.classList.remove('isdone')}});
'''


def tail(client):
    return f'''<div class="toast" role="status"></div><div class="finder" role="dialog" aria-label="Buscar"><div><label>{ico("buscar")}<input type="text" inputmode="search" placeholder="Un cliente, una pieza, una respuesta…" aria-label="Buscar" autocomplete="off"><button data-shut aria-label="Cerrar">{ico("x")}</button></label><ul></ul></div></div>
<script>{JS % (json.dumps(COSAS, ensure_ascii=False), client)}</script>'''


def sample(d, p):
    o = {"a": "b", "b": "a"}[d]
    cur = ' aria-current="page"'
    return f'''<div class="sample"><a href="a-{p}.html"{cur if d == "a" else ""}>A<span class="lx"> · La portada</span></a><a href="b-{p}.html"{cur if d == "b" else ""}>B<span class="lx"> · La conversación</span></a><a href="antes.html">Las dos</a><span class="lx">Muestra. Todo es inventado.</span></div>'''


def page(name, title, css, body, client, bodycls=""):
    h = f'''<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>{title}</title><style>{BASE}{css}@media (max-width:760px){{.lx{{display:none}}}}</style></head><body class="{bodycls}">{arte.sprite()}{body}{tail(client)}</body></html>'''
    (OUT / name).write_text(h, encoding="utf-8")


# =============================================================================================== A · LA PORTADA
A = '''
body{--m1:#9db8ff;--m2:#cfdcff;--m3:#fff}
.wrap{max-width:1360px;margin:0 auto;padding-inline:40px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:50px;padding:10px 22px;font-weight:650;font-size:17px;line-height:1.2;border-radius:3px;white-space:nowrap;transition:background .15s,color .15s}
.btn.w{background:var(--onhero);color:var(--hero)}.btn.w:hover{background:#dfe7ff}.btn.g{box-shadow:inset 0 0 0 1.5px currentColor}.btn.g:hover{background:rgb(255 255 255/.12)}
.btn.p{background:var(--blue);color:var(--onblue)}.btn.p:hover{filter:brightness(.92)}.btn.o{box-shadow:inset 0 0 0 1.5px var(--blue);color:var(--blue)}.btn.o:hover{background:rgb(0 71 255/.07)}.btn.c{background:var(--cyan);color:#04242a}.btn.c:hover{background:#a5f4fa}
.do{display:flex;flex-wrap:wrap;gap:12px;margin-top:auto;padding-top:22px}.done{font-weight:560}.done button{text-decoration:underline;text-underline-offset:3px;padding:8px 4px}
.cover{background:var(--hero);color:var(--onhero)}
.bar{display:flex;align-items:center;gap:30px;height:84px}
.brand{display:flex;align-items:center;gap:12px;line-height:1.15}.brand>svg{width:38px;height:38px}.brand b{display:block;font-weight:820;font-stretch:115%;font-size:20px;letter-spacing:-.02em}.brand i{font-style:normal;font-size:15px;opacity:.86}
.bar nav{display:flex;gap:4px}.bar nav a{padding:12px 14px;font-weight:600;opacity:.86;border-bottom:3px solid transparent}.bar nav a:hover{opacity:1}.bar nav a[aria-current]{opacity:1;border-color:currentColor}
.find{margin-left:auto;flex:0 1 400px;display:flex;align-items:center;gap:12px;height:48px;padding:0 16px;background:rgb(255 255 255/.15);border-radius:3px;font-size:16px}.find:hover{background:rgb(255 255 255/.24)}.find span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bar>button:not(.find){display:grid}.agb{display:grid;position:relative;--around:var(--hero)}.agb .ag{background:#fff;color:var(--hero)}
/* portada */
.lead{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:40px 72px;padding-top:26px;align-items:start}
.say{padding-bottom:50px;max-width:760px}
.from{display:inline-flex;align-items:center;gap:12px;min-height:44px;font-weight:600;font-size:18px;margin-bottom:18px}.from:hover u{text-decoration-thickness:2px}.from u{text-underline-offset:4px;text-decoration-thickness:1px}
.lead h1{font-size:clamp(38px,5.1vw,72px)}
.why{display:flex;gap:16px;align-items:center;margin-top:28px;font-size:20px;line-height:1.35;max-width:600px}
.lead .do{padding-top:30px}
.sheets{position:relative;display:block;margin:4px 0 -76px;padding-left:112px}
.sheets svg{display:block}.sheets .new{position:relative;width:auto;height:532px;box-shadow:0 26px 60px rgb(0 10 50/.38)}.sheets.wide .new{height:430px}.sheets .old{position:absolute;left:0;top:70px;width:auto;height:392px;opacity:.5}
.sheets:hover .new{transform:translateY(-4px)}.sheets .new{transition:transform .18s ease-out}
main{padding-block:64px 96px}
.count{font-size:20px;font-weight:650;margin-bottom:22px;min-height:28px}
.next{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,4fr) minmax(0,3.300fr);gap:24px;align-items:stretch}
.card{display:flex;flex-direction:column;padding:28px;border-radius:4px}
.who{display:flex;align-items:center;gap:14px;font-size:17px;line-height:1.3}.who .cl{margin-left:auto;display:flex;align-items:center;gap:9px;font-size:16px}.who .cl:hover{text-decoration:underline;text-underline-offset:3px}
.card h2{font-size:29px;font-weight:700;line-height:1.14;letter-spacing:-.022em;margin-top:20px;text-wrap:balance}
.ask{background:var(--bsoft);--around:var(--card)}.ans{margin-top:20px;background:var(--card);padding:18px 20px;border-radius:3px}.ans .by{display:flex;gap:14px;align-items:center;font-size:16px;color:var(--ink2);line-height:1.3}.ans .txt{font-size:21px;font-weight:600;line-height:1.3;margin:12px 0 0}.ans .src{margin-top:6px;font-size:16px;color:var(--ink2)}
.prop{background:var(--night);color:#fff;--around:var(--night)}.prop .ag{background:var(--cyan);color:#04242a}.chg{display:grid;gap:2px;margin-top:20px;font-size:18px}.chg s{opacity:.72}.chg b{font-size:34px;font-weight:760;letter-spacing:-.025em;line-height:1.1;color:var(--cyan)}.prop .why2{margin-top:14px;color:#d5d9e4}
.isdone h2,.isdone .ans,.isdone .chg,.isdone .why2{opacity:.55}
.day{padding:4px 0 0 12px}.ev{display:block;padding:0 0 26px}.ev b{display:block;font-size:52px;font-weight:760;letter-spacing:-.045em;line-height:1;font-variant-numeric:tabular-nums}.ev span.w{display:block;font-size:19px;font-weight:560;line-height:1.3;margin-top:8px}.ev small{display:flex;gap:10px;align-items:center;font-size:16px;color:var(--ink2);margin-top:9px}.ev:hover .w{text-decoration:underline;text-underline-offset:3px}.ev.late b{font-size:34px;color:var(--ink2)}
.rest{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px;margin-top:56px}
.it{display:flex;gap:20px;align-items:center}.it .pic{flex:none;width:124px;height:168px;display:grid;place-items:center;background:var(--soft);border-radius:3px;overflow:hidden}.it .pic svg{height:148px;width:auto}.it .pic svg.sq{height:108px}.it h3{font-size:21px;font-weight:650;line-height:1.2;letter-spacing:-.012em}.it p{color:var(--ink2);margin-top:6px;font-size:16px}.it:hover h3{text-decoration:underline;text-underline-offset:3px}
.it .late{background:var(--badsoft);color:var(--bad);text-align:center;align-content:center;line-height:1}.it .late b{font-size:56px;font-weight:800;letter-spacing:-.05em}.it .late span{font-size:18px;font-weight:600;margin-top:6px}.it em{font-style:normal;color:var(--bad);font-weight:600}
.sec{margin-top:72px}.sec>.t{margin-bottom:20px}
.covers{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}
.cv{display:flex;flex-direction:column;justify-content:space-between;min-height:224px;padding:22px;background:var(--c);color:#fff;border-radius:4px;transition:transform .16s ease-out}.cv:hover{transform:translateY(-3px)}.cv .lg{border-radius:0;margin:-4px 0 0 -4px}.cv b{display:block;font-size:27px;font-weight:780;font-stretch:108%;letter-spacing:-.03em;line-height:1.04}.cv span.s{display:block;font-size:16px;line-height:1.3;margin-top:9px;min-height:42px}
.low{display:grid;grid-template-columns:minmax(0,7fr) minmax(0,5fr);gap:72px;margin-top:72px}
.apps{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px;margin-top:20px}.apps a{display:grid;justify-items:start;align-content:start;gap:12px;font-weight:600;line-height:1.2}.apps small{display:block;font-weight:400;color:var(--ink2);font-size:15px;margin-top:3px}.apps .lg{--s:72px!important;border-radius:4px;transition:transform .16s ease-out}.apps a:hover .lg{transform:translateY(-3px)}
.log{margin-top:20px}.log li{display:grid;grid-template-columns:58px 1fr;gap:12px;padding:10px 0;line-height:1.35}.log time{color:var(--ink3);font-variant-numeric:tabular-nums}.log a{text-decoration:underline;text-underline-offset:3px;text-decoration-thickness:1px}
.tabs{display:none}
/* cliente */
.head{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:48px;align-items:end;padding-top:30px;padding-bottom:44px}
.head .top{display:flex;gap:26px;align-items:center}.head h1{font-size:clamp(42px,5.700vw,84px)}
.head .sub{font-size:21px;margin-top:16px}.pers{display:flex;flex-wrap:wrap;align-items:center;gap:14px;margin-top:26px}.pers .per{display:flex;align-items:center;gap:14px;line-height:1.25;margin-right:10px}.pers .per b{display:block;font-size:18px}
.now{max-width:320px;padding-left:28px;border-left:1.5px solid rgb(255 255 255/.4)}.now b{display:block;font-size:76px;font-weight:780;letter-spacing:-.05em;line-height:.95;font-variant-numeric:tabular-nums}.now p{font-size:18px;line-height:1.35}
.two{display:grid;grid-template-columns:minmax(0,7fr) minmax(0,5fr);gap:64px;align-items:start}
.lft{min-width:0}.made{margin-top:44px}.made .gal{gap:24px;overflow:visible}.made .gal svg.shot{height:190px}.made .gal a{width:min-content;min-width:150px}
.piece{display:grid;grid-template-columns:auto minmax(0,1fr);gap:40px;align-items:center;background:var(--soft);padding:32px;border-radius:4px}.pair{position:relative;padding-left:70px}.pair .new{height:400px;width:auto;box-shadow:0 14px 40px rgb(0 0 0/.22);position:relative}.pair .old{position:absolute;left:0;top:58px;height:284px;width:auto;opacity:.5}
.piece h2{font-size:40px}.piece p{font-size:18px;margin-top:16px}.piece .do{padding-top:24px}
.know li{padding:0 0 24px}.know li>p:first-child{font-size:22px;font-weight:560;line-height:1.32;letter-spacing:-.012em}.know .src{display:flex;gap:10px;align-items:center;color:var(--ink2);font-size:16px;margin-top:9px}
.q{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 14px;background:var(--bsoft);padding:18px 20px;margin-bottom:26px;border-radius:4px;--around:var(--bsoft)}.q .do{padding-top:14px;grid-column:2}.q p{line-height:1.35}.q .btn{min-height:46px;font-size:16px;padding-inline:18px}
.write{display:flex;gap:10px;align-items:end;border-bottom:2px solid var(--ink);padding:4px 0 8px}.write input{flex:1;min-width:0;border:0;background:none;outline:0;height:48px;font-size:19px}.write input::placeholder{color:var(--ink3);opacity:1}
.gal{display:flex;gap:28px;align-items:flex-start;overflow-x:auto;padding:4px 0 10px;scroll-snap-type:x proximity}.gal a{flex:none;scroll-snap-align:start}.gal .im{position:relative;display:block}.gal svg.shot{height:300px;width:auto}.gal h3{font-size:19px;font-weight:650;margin-top:14px}.gal p{color:var(--ink2);font-size:16px;line-height:1.35;max-width:300px}.gal a:hover h3{text-decoration:underline;text-underline-offset:3px}
.play{position:absolute;inset:0;margin:auto;width:76px;height:76px;border-radius:50%;background:#fff;color:#0b0b0f;display:grid;place-items:center}.play:after{content:"";border-left:24px solid;border-block:15px solid transparent;margin-left:7px}
.figs{display:grid;grid-template-columns:minmax(0,6fr) minmax(0,3fr) minmax(0,3fr);gap:48px}.fig{display:block}.fig .n{display:block;font-size:76px;font-weight:780;letter-spacing:-.05em;line-height:.95;font-variant-numeric:tabular-nums}.fig .nm{display:flex;gap:11px;align-items:center;font-weight:600;margin-bottom:20px}.fig p{font-size:17px;line-height:1.35;margin-top:10px}.fig .m{color:var(--ink2)}.fig:hover .nm{text-decoration:underline;text-underline-offset:3px}
.ads{display:grid;grid-template-columns:auto minmax(0,1fr);gap:36px;align-items:end}.bars{display:flex;gap:5px;align-items:flex-end;height:124px}.bars i{flex:1;background:var(--blue);min-height:4px;border-radius:2px 2px 0 0}.bars i.z{background:var(--bad)}
.feed li>:first-child{justify-self:center}.feed li{display:grid;grid-template-columns:44px minmax(0,1fr) auto;gap:16px;align-items:center;padding:11px 0;line-height:1.35}.feed time{color:var(--ink3);font-size:16px}
@media (max-width:1100px){.brand i{white-space:nowrap}.find{flex:none;width:48px;padding:0;justify-content:center;font-size:20px}.find span{display:none}.lead{gap:24px 36px}.sheets{padding-left:52px}.sheets .new{height:396px}.sheets.wide .new{height:300px}.sheets .old{height:290px;top:52px}.lead h1{font-size:clamp(38px,5.6vw,60px)}.rest{grid-template-columns:repeat(2,minmax(0,1fr))}.who .cl{display:none}.bar nav a{padding-inline:8px}.bar{gap:16px}.next{grid-template-columns:1fr 1fr}.day{grid-column:1/-1;display:flex;gap:48px;padding:12px 0 0}.covers{grid-template-columns:repeat(2,1fr)}.two,.low{grid-template-columns:minmax(0,1fr)}.figs{grid-template-columns:1fr 1fr}.figs>:first-child{grid-column:1/-1}}
@media (max-width:760px){
body{padding-bottom:calc(76px + env(safe-area-inset-bottom))}.wrap{padding-inline:20px}
.bar{height:66px;gap:10px}.bar nav{display:none}.find{flex:none;margin-left:auto;width:48px;padding:0;justify-content:center;background:none;font-size:20px}.find span{display:none}.brand>svg{width:34px;height:34px}.brand b{font-size:18px}.brand i{font-size:14px}.agb{display:none}
.lead{grid-template-columns:minmax(0,1fr) 150px;gap:16px 18px;padding-top:6px}.say{display:contents}.from{grid-column:1/-1;margin:0;font-size:17px;gap:10px}.lead h1{grid-column:1/-1;font-size:39px;line-height:1}
.why{grid-column:1;grid-row:3;margin:0;display:block;font-size:17px;align-self:start}.why .fc{display:none}.lead .do{grid-column:1;grid-row:4;padding:0 0 26px;display:grid;gap:8px;align-self:end;justify-items:stretch}.lead .btn{padding-inline:12px;font-size:16px}.lead .btn.g{box-shadow:none;min-height:44px;text-decoration:underline;text-underline-offset:4px}
.sheets{grid-column:2;grid-row:3/5;padding:0;margin:0 0 -34px}.sheets .old{display:none}.sheets .new,.sheets.wide .new{height:auto;width:150px;box-shadow:0 14px 34px rgb(0 10 50/.42)}
main{padding-block:40px 48px}.count{margin-bottom:16px;padding-right:180px}.next{grid-template-columns:minmax(0,1fr);gap:16px}.card{padding:22px 20px}.card h2{font-size:27px;margin-top:16px}.who .cl{display:none}.do .btn{flex:1 1 auto}
.day{display:block;padding:28px 0 0}.ev{display:grid;grid-template-columns:112px minmax(0,1fr);gap:0 14px;padding-bottom:22px}.ev b,.ev.late b{font-size:40px;color:inherit;grid-row:1/3}.ev span.w{margin-top:3px;font-size:18px}.ev small{margin-top:6px}
.rest{grid-template-columns:minmax(0,1fr);gap:18px;margin-top:24px}.it .pic{width:96px;height:128px}.it .pic svg{height:112px}.it .pic svg.sq{height:82px}.it .late b{font-size:44px}
.sec,.low{margin-top:48px}.covers{display:flex;overflow-x:auto;margin-inline:-20px;padding-inline:20px;scroll-snap-type:x proximity;scroll-padding:20px;gap:12px}.cv{flex:0 0 232px;min-height:210px;scroll-snap-align:start}.low{gap:44px}.apps{grid-template-columns:repeat(3,minmax(0,1fr));gap:22px 12px}
.head{grid-template-columns:minmax(0,1fr);gap:26px;padding-top:12px;padding-bottom:28px}.head .top{display:block}.head .top .lg{--s:60px!important;margin-bottom:16px}.head h1{font-size:47px}.head .sub{font-size:18px;margin-top:10px}.pers{gap:10px;margin-top:20px}.pers .per{flex:1 0 100%}.pers .btn{flex:1}.now{max-width:none;padding:18px 0 0;border:0;border-top:1.5px solid rgb(255 255 255/.4);display:grid;grid-template-columns:auto 1fr;gap:16px;align-items:center}.now b{font-size:52px}.now p{font-size:17px}
.two{gap:44px;display:flex;flex-direction:column;align-items:stretch}.lft{display:contents}.know{order:1}.made{order:2;margin-top:0}.made .gal{overflow-x:auto;gap:16px}.made .gal svg.shot{height:232px}.piece{grid-template-columns:minmax(0,1fr);gap:26px;margin:-40px -20px 0;padding:30px 20px 28px;border-radius:0}.pair{padding-left:52px;justify-self:start}.pair .new{height:316px}.pair .old{height:226px;top:46px}.piece h2{font-size:33px}.piece p{margin-top:12px}
.gal{margin-inline:-20px;padding-inline:20px;scroll-padding:20px;gap:18px}.gal svg.shot{height:232px}.gal p{max-width:220px}.figs{grid-template-columns:minmax(0,1fr);gap:40px}.ads{gap:22px}.bars{height:92px;gap:3px}.fig .n{font-size:64px}
.feed li{grid-template-columns:44px minmax(0,1fr)}.feed time{grid-column:2;margin-top:-12px}
.tabs{position:fixed;z-index:30;inset:auto 0 0;display:grid;grid-template-columns:repeat(5,1fr);background:var(--bg);border-top:1px solid var(--line);padding:6px 4px calc(6px + env(safe-area-inset-bottom));--around:var(--bg)}.tabs>*{display:grid;justify-items:center;align-content:center;gap:4px;min-height:58px;font-size:13px;font-weight:600;color:var(--ink2);text-align:center}.tabs .ic{width:27px;height:27px}.tabs [aria-current]{color:var(--blue)}.tabs .ag{margin-bottom:1px}
.toast{bottom:92px}}
@media (max-width:370px){.lead h1{font-size:34px}.lead{grid-template-columns:minmax(0,1fr) 128px}.sheets .new,.sheets.wide .new{width:128px}}
'''


def bar(cur):
    c = lambda n: ' aria-current="page"' if n == cur else ""
    return f'''<div class="bar wrap"><a class="brand" href="a-inicio.html">{use("marca")}<span><b>OikSys</b><i>Agencia Tejado</i></span></a>
<nav aria-label="Principal"><a href="a-inicio.html"{c("inicio")}>Inicio</a><a href="a-inicio.html#clientes"{c("clientes")}>Clientes</a><a href="a-inicio.html#aplicaciones">Aplicaciones</a></nav>
<button class="find" data-find aria-label="Buscar">{ico("buscar")}<span>Busca un cliente, una pieza, una respuesta</span></button>
<a class="agb" href="a-inicio.html#agente" aria-label="Tu agente: propone una cosa">{ag("bea", 42)}</a><button data-say="Aquí está tu cuenta: tus datos, claro u oscuro, y salir." aria-label="Bea Soto, tu cuenta">{fc("bea", 46)}</button></div>'''


def tabs(cur):
    c = lambda n: ' aria-current="page"' if n == cur else ""
    return f'''<nav class="tabs" aria-label="Principal"><a href="a-inicio.html"{c("inicio")}>{ico("casa")}Inicio</a><a href="a-inicio.html#clientes"{c("clientes")}>{ico("clientes")}Clientes</a><button data-find>{ico("buscar")}Buscar</button><a href="a-inicio.html#agente">{ag("bea", 26)}Tu agente</a><a href="a-inicio.html#aplicaciones">{ico("apps")}Abrir</a></nav>'''


def lead(cl, logo, href, h, face, why, say, pics, hidden, wide=""):
    return f'''<div class="lead wrap" data-lead{" hidden" if hidden else ""}><div class="say"><a class="from" href="{href}">{lg(logo, 38)}<u>{cl}</u></a><h1 class="big">{h}</h1><p class="why">{fc(face, 56)}<span>{why}</span></p><div class="do"><a class="btn w" href="#" data-say="{say}">Verlo en Campañas</a><button class="btn g" data-later>Más tarde</button></div></div><a class="sheets{wide}" href="#" data-say="{say}">{pics}</a></div>'''


def app_row():
    L = [("tareas", "Plane", "Tareas"), ("campanas", "Campañas", "Piezas"), ("citas", "Citas", "2 hoy"), ("anuncios", "Anuncios", "Lo lleva Luis"), ("webs", "Webs", ""), ("tiradas", "Tiradas", "La hizo Luis")]
    return "".join(f'<a href="#" data-say="Aquí se abre {n}, con tu misma cuenta.">{ap(i, 72)}<span>{n}<small>{s}</small></span></a>' for i, n, s in L)


a_inicio = f'''{sample("a", "inicio")}<header class="cover">{bar("inicio")}
{lead("Obrador Lumbre", "lumbre", "a-cliente.html", "Nora espera tu visto bueno para el cartel de Reyes", "nora", "Se imprime <b>mañana a las 9:00</b>. Ha bajado el precio y ha agrandado el roscón.", "Aquí se abre Campañas, en el cartel de Reyes. Allí se aprueba o se pide un cambio.", use("p-cartel1", "shot old") + use("p-cartel", "shot new", "Cartel de Reyes, versión 2: un roscón grande y «desde 18 €»"), False)}
{lead("Cocinas Brizal", "brizal", "#", "La historia de la inauguración sale mañana", "nora", "Nora la ha subido a las 9:12. <b>Falta que la veas.</b>", "Aquí se abre Campañas, en la historia de la inauguración.", use("p-inaugura", "shot new", "Historia: una cocina con lámparas y «Abrimos el 9 de enero»"), True)}
{lead("Autoescuela Timón", "timon", "#", "El horario de enero también es para mañana", "nora", "Nora lo ha subido a las 9:05. <b>Falta que lo veas.</b>", "Aquí se abre Campañas, en el horario de enero.", use("p-horario", "shot new", "Anuncio: una carretera, un reloj y «En enero, también de tarde»"), True, " wide")}
</header>
<main class="wrap"><h2 class="count">Te esperan cinco cosas más</h2>
<div class="next">
<article class="card ask" data-card><p class="who">{fc("luis", 48)}<span><b>Luis</b> te pregunta</span><a class="cl" href="a-cliente.html">{lg("lumbre", 26)}Obrador Lumbre</a></p><h2>¿Hasta cuándo se puede encargar el roscón?</h2>
<div class="ans"><p class="by">{ag("bea", 34)}<span>Tu agente lo ha encontrado en lo que sabemos</span></p><p class="txt">Hasta el 4 de enero a las 20:00.</p><p class="src">Lo confirmó Inés, la dueña, el 28 de diciembre.</p></div>
<div class="do"><button class="btn p" data-done="Enviada a Luis.">Enviársela a Luis</button><button class="btn o" data-say="Aquí escribes tú la respuesta.">Cambiarla</button></div></article>
<article class="card prop" id="agente" data-card><p class="who">{ag("bea", 44)}<span><b>Tu agente</b> propone un cambio</span></p><h2>Pasar «Pedir las fotos nuevas» al lunes</h2><p class="chg"><s>viernes, 1 de enero</s><b>lunes, 4 de enero</b></p><p class="why2">El viernes es fiesta y la Librería Papel de Río cierra.</p>
<div class="do"><button class="btn c" data-done="Hecho. En Plane ya pone el lunes.">Sí, pásala</button><button class="btn g" data-done="Se queda el viernes.">No</button></div></article>
<section class="day" aria-label="Hoy"><a class="ev" href="a-cliente.html"><b>12:30</b><span class="w">Enseñar a Inés los carteles de enero</span><small>{fc("ines", 30)}Obrador Lumbre, en 2 h 10 min</small></a><a class="ev" href="#" data-say="Aquí se abre Citas, en esta cita."><b>17:15</b><span class="w">Repasar el presupuesto</span><small>{lg("brizal", 26)}Cocinas Brizal</small></a></section>
</div>
<div class="rest"><a class="it" data-l="0" hidden href="#" data-say="Aquí se abre Campañas, en el cartel de Reyes."><span class="pic">{use("p-cartel", "shot")}</span><span><h3>Cartel de Reyes</h3><p>Nora, se imprime mañana<br>Obrador Lumbre</p></span></a><a class="it" data-l="1" href="#" data-say="Aquí se abre Campañas, en la historia de la inauguración."><span class="pic">{use("p-inaugura", "shot")}</span><span><h3>Historia de la inauguración</h3><p>Nora, para mañana<br>Cocinas Brizal</p></span></a>
<a class="it" data-l="2" href="#" data-say="Aquí se abre Campañas, en el horario de enero."><span class="pic">{use("p-horario", "shot sq")}</span><span><h3>Horario de enero</h3><p>Nora, para mañana<br>Autoescuela Timón</p></span></a>
<a class="it" href="#" data-say="Aquí se abre Plane, en la factura de noviembre."><span class="pic late"><b>29</b><span>dic</span></span><span><h3>Factura de noviembre</h3><p><em>Venció ayer</em>, en Plane<br>Librería Papel de Río</p></span></a></div>
<section class="sec" id="clientes"><h2 class="t">Tus clientes</h2><div class="covers">
<a class="cv" style="--c:#b23c14" href="a-cliente.html">{lg("lumbre", 72)}<span><b>Obrador Lumbre</b><span class="s">Hablas con Inés a las 12:30</span></span></a>
<a class="cv" style="--c:#1c4a86" href="#" data-say="En esta muestra solo se abre Obrador Lumbre.">{lg("papel", 72)}<span><b>Librería Papel de Río</b><span class="s">Una factura con un día de retraso</span></span></a>
<a class="cv" style="--c:#c23a26" href="#" data-say="En esta muestra solo se abre Obrador Lumbre.">{lg("brizal", 72)}<span><b>Cocinas Brizal</b><span class="s">Inaugura el 9 de enero</span></span></a>
<a class="cv" style="--c:#0b6e52" href="#" data-say="En esta muestra solo se abre Obrador Lumbre.">{lg("timon", 72)}<span><b>Autoescuela Timón</b><span class="s">Horario nuevo desde el día 7</span></span></a></div></section>
<div class="low"><section id="aplicaciones"><h2 class="t">Abrir</h2><div class="apps">{app_row()}</div></section>
<section><h2 class="t">Lo que ha hecho tu agente</h2><ul class="log"><li><time>10:02</time><span>Preparó la respuesta para Luis.</span></li><li><time>9:40</time><span>Propuso pasar una tarea al lunes.</span></li><li><time>9:38</time><span>Leyó lo que sabemos de <a href="a-cliente.html">Obrador Lumbre</a>.</span></li><li><time>ayer</time><span>Quiso mirar Café de la Plazuela y no pudo, porque no llevas ese cliente.</span></li></ul></section></div>
</main>{tabs("inicio")}'''

BARS = [2, 1, 3, 2, 4, 5, 3, 4, 6, 3, 4, 0, 0, 0]
bars = "".join(f'<i class="{"z" if not n else ""}" style="height:{n / 6 * 100:.0f}%"></i>' for n in BARS)

a_cliente = f'''{sample("a", "cliente")}<header class="cover" style="--hero:#b23c14;--onhero:#fff3e6">{bar("clientes")}
<div class="head wrap"><div><div class="top">{lg("lumbre", 104)}<h1 class="big">Obrador Lumbre</h1></div><p class="sub">Panadería con tres tiendas. Lo lleváis Nora, Luis y tú.</p>
<div class="pers"><a class="per" href="#" data-say="Aquí está la ficha de Inés.">{fc("ines", 56)}<span><b>Inés Lumbre</b>La dueña</span></a><a class="btn w" href="tel:600000000">{ico("tel")}Llamar</a><a class="btn g" href="mailto:ines@obradorlumbre.example">{ico("correo")}Escribirle</a></div></div>
<div class="now"><b>12:30</b><p>Le enseñas los carteles de enero. Faltan 2 h 10 min.</p></div></div></header>
<main class="wrap"><div class="two">
<div class="lft"><section class="piece"><a class="pair" href="#" data-say="Aquí se abre Campañas, en el cartel de Reyes.">{use("p-cartel1", "shot old")}{use("p-cartel", "shot new", "Cartel de Reyes, versión 2")}</a><div><h2 class="big">Falta tu visto bueno para el cartel</h2><p>Nora ha bajado el precio de 21 a 18 € y ha agrandado el roscón. <b>Se imprime mañana a las 9:00.</b></p><div class="do"><a class="btn p" href="#" data-say="Aquí se abre Campañas, en el cartel de Reyes. Allí se aprueba o se pide un cambio.">Verlo en Campañas</a></div></div></section>
<section class="sec made"><h2 class="t">Lo que estáis haciendo para ellos</h2><div class="gal">
<a href="#" data-say="Aquí se abre Campañas, en el vídeo del horno."><span class="im">{use("p-horno", "shot")}<span class="play"></span></span><h3>Vídeo del horno</h3><p>Aprobado. Sale el 2 de enero.</p></a>
<a href="#" data-say="Aquí se abre Campañas, en la historia del roscón."><span class="im">{use("p-boceto", "shot")}</span><h3>Historia del roscón</h3><p>Nora la está diseñando.</p></a>
<a href="#" data-say="Aquí se abre Campañas, en los desayunos de enero."><span class="im">{use("p-desayuno", "shot")}</span><h3>Desayunos de enero</h3><p>Publicado el 28 de diciembre.</p></a></div></section></div>
<section class="know"><h2 class="t" style="margin-bottom:20px">Lo que sabemos</h2>
<div class="q" data-card>{fc("luis", 44)}<p><b>Luis pregunta</b> hasta cuándo se puede encargar el roscón. Tu agente propone contestarle con lo primero de esta lista.</p><div class="do"><button class="btn p" data-done="Enviada a Luis.">Enviársela</button><button class="btn o" data-say="Aquí escribes tú la respuesta.">Cambiarla</button></div></div>
<ul id="k"><li><p>Los encargos de roscón se cierran el 4 de enero a las 20:00.</p><p class="src">{fc("ines", 28)}Inés, el 28 de diciembre</p></li><li><p>Solo fotos hechas en el obrador, nunca de archivo.</p><p class="src">{fc("bea", 28)}Bea, el 12 de diciembre</p></li><li><p>El roscón sin azúcar se hace por encargo, y solo en la calle Real.</p><p class="src">{fc("ines", 28)}Inés, el 9 de diciembre</p></li></ul>
<form class="write" id="w"><input placeholder="Apunta algo que haya que saber" aria-label="Apunta algo que haya que saber de Obrador Lumbre" autocomplete="off"><button class="btn p">Guardar</button></form></section></div>

<section class="sec figs"><a class="fig" href="#" data-say="Aquí se abre Anuncios, en Obrador Lumbre."><span class="nm">{ap("anuncios", 32)}Anuncios</span><span class="ads"><span><span class="n">38</span><p>encargos en diciembre,<br>7 más que en noviembre</p></span><span><span class="bars" role="img" aria-label="Encargos de los últimos 14 días. Los tres últimos, ninguno">{bars}</span><p class="m">Los tres últimos días, ninguno. Luis lo está mirando.</p></span></span></a>
<a class="fig" href="#" data-say="Aquí se abre Plane, en Obrador Lumbre."><span class="nm">{ap("tareas", 32)}Plane</span><span class="n">4</span><p>tareas abiertas,<br>ninguna con retraso</p></a><a class="fig" href="#" data-say="Aquí se abre Citas, en Obrador Lumbre."><span class="nm">{ap("citas", 32)}Citas</span><span class="n">8 ene</span><p>Fotos del obrador,<br>a las 7:00 con Nora</p></a></section>
<section class="sec"><h2 class="t">Lo último</h2><ul class="feed" style="max-width:860px"><li>{fc("nora", 40)}<span><b>Nora</b> subió la versión 2 del cartel de Reyes</span><time>hace 20 min</time></li><li>{ag("bea", 34)}<span><b>Tu agente</b> preparó la respuesta para Luis</span><time>10:02</time></li><li>{fc("luis", 40)}<span><b>Luis</b> preguntó hasta cuándo se puede encargar el roscón</span><time>9:55</time></li><li>{ag("luis", 34)}<span><b>El agente de Luis</b> miró los anuncios de diciembre</span><time>8:10</time></li></ul></section>
</main>{tabs("clientes")}'''

A_JS = '''<script>document.addEventListener('click',e=>{if(!e.target.closest('[data-later]'))return;const l=$$('[data-lead]'),i=l.findIndex(x=>!x.hidden);const k=(i+1)%l.length;l[i].hidden=true;l[k].hidden=false;$$('.it[data-l]').forEach(x=>x.hidden=+x.dataset.l===k);scrollTo({top:0,behavior:'smooth'});say(i+1<l.length?'Vuelve esta tarde. Esto es lo siguiente.':'Has dado la vuelta: otra vez lo primero.')});
const w=$('#w');if(w)w.addEventListener('submit',e=>{e.preventDefault();const v=$('input',w).value.trim();if(!v)return $('input',w).focus();const li=document.createElement('li');li.innerHTML='<p></p><p class="src"><span class="fc" style="--s:28px"><svg viewBox="0 0 100 100"><use href="#f-bea"/></svg></span>Tú, ahora mismo</p>';li.firstChild.textContent=v;$('#k').prepend(li);$('input',w).value='';say('Guardado. Ya lo leen Nora, Luis y vuestros agentes.')});</script>'''

page("a-inicio.html", "A · Inicio", A + ".lead[hidden],.it[hidden]{display:none}", a_inicio + "", "a-cliente.html")
page("a-cliente.html", "A · Obrador Lumbre", A, a_cliente, "a-cliente.html")
for n in ("a-inicio.html", "a-cliente.html"):
    f = OUT / n
    f.write_text(f.read_text(encoding="utf-8").replace("</body>", A_JS + "</body>"), encoding="utf-8")

exec((pathlib.Path(__file__).parent / "b.py").read_text(encoding="utf-8")) if (pathlib.Path(__file__).parent / "b.py").exists() else None
print("ok", [(p.name, p.stat().st_size) for p in sorted(OUT.glob("*.html"))])
