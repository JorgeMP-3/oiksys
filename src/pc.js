const $=(s,e=document)=>e.querySelector(s),$$=(s,e=document)=>[...e.querySelectorAll(s)],B=document.body;
{const f=u=>u.split('/').pop()||'index.html',h=f(location.pathname);$$('.tabs a').forEach(x=>{if(f(x.pathname)===h)x.setAttribute('aria-current','page')})}
const plain=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(),esc=s=>s.replace(/[<>&]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;'}[c]));
const VB=id=>document.getElementById(id).getAttribute('viewBox').split(' '),wide=id=>{const v=VB(id);return +v[2]>=+v[3]};
const pic=(id,label='')=>`<svg class="${wide(id)?'wide':''}" viewBox="${VB(id).join(' ')}" ${label?`role="img" aria-label="${label}"`:'aria-hidden="true"'}><use href="#${id}"/></svg>`;
const fc=(p,s)=>`<span class="fc" data-p="${p}" style="--s:${s}px"><svg viewBox="0 0 100 100"><use href="#${D.per[p].cara}"/></svg><i>${D.per[p].ini}</i></span>`;
const soft=()=>matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',touch=matchMedia('(pointer:coarse)').matches;
/* un doble clic decide una sola vez: tras cada decisión, los botones no hacen nada durante un momento */
let calm=0;const rest=()=>calm=performance.now()+600,twice=e=>e.detail>1||performance.now()<calm;
/* avisos: seis segundos para deshacer, y solo entonces se envía */
const T=$('.toast'),V=$('.vis');let tt,wait=null;
function say(m,undo){clearTimeout(tt);T.innerHTML='<span></span>'+(undo?'<button>Deshacer</button>':'');T.firstChild.textContent=m;try{T.hidePopover()}catch{}(V.open?V:B).append(T);try{T.showPopover()}catch{}requestAnimationFrame(()=>T.classList.add('on'));if(undo)T.lastChild.onclick=undo;if(!undo)tt=setTimeout(hush,3600)}
/* al cerrar el visor, el aviso y su «Deshacer» siguen a la vista */
V?.addEventListener('close',()=>{if(!V.contains(T))return;const on=T.classList.contains('on');B.append(T);if(on)try{T.showPopover()}catch{}});
const YO=()=>B.matches('.as-marta,[data-yo=marta]')?'marta':'bea';
function hush(){T.classList.remove('on');setTimeout(()=>{if(!T.classList.contains('on'))try{T.hidePopover()}catch{}},200)}
function send(doing,ended,back,again){if(wait)wait.end();const w=wait={end(){clearTimeout(w.t);wait=null;say(ended)}};w.t=setTimeout(w.end,6000);say(doing,()=>{clearTimeout(w.t);wait=null;calm=0;back();say(again)})}

/* ---- Inicio: lo que espera, y lo que está abierto a su lado */
const ini=$('.ini'),row=id=>$(`.row[data-id="${id}"]`),todo=()=>$$('.rows.now .row').map(r=>r.dataset.id),R0=$$('.row');R0.forEach((r,i)=>{r.n=i;r.s=$('small',r).innerHTML});
const N=['','una','dos','tres','cuatro','cinco','seis'],late=id=>!!row(id)?.classList.contains('late');let cur=null;
function show(id){if(!ini)return;cur=id;$$('.cover').forEach(c=>c.hidden=c.dataset.id!==id);$$('.row').forEach(r=>r.dataset.id===id?r.setAttribute('aria-current','true'):r.removeAttribute('aria-current'));const c=$(`.cover[data-id="${id}"]`),l=$('[data-later]',c);if(l)l.firstChild.textContent=late(id)?'Traerlo de vuelta ':'Más tarde ';ini.classList.toggle('night',c.dataset.tone==='night');const q=$('.queue'),r=row(id);if(r&&q.scrollHeight>q.clientHeight+2&&q.clientHeight<innerHeight)q.scrollTop=Math.max(0,r.offsetTop-q.clientHeight/2)}
const up=()=>{if(scrollY>8)scrollTo({top:0,behavior:soft()})};
function count(){const n=todo().length;$('#n').textContent=n>1?`Te esperan ${N[n]} cosas`:n?'Te espera una cosa':'Ya no te espera nada';$('.lat').hidden=!$('.rows.later .row')}
function away(id,back){const l=todo(),i=l.indexOf(id),next=l[i+1]??l[i-1]??'fin',r=row(id);if(back){$('.rows.later').append(r);$('small',r).textContent=back}else r.remove();r.classList.toggle('late',!!back);count();show(next);rest()}
function home(id){const r=R0.find(x=>x.dataset.id===id);$('.rows.now').insertBefore(r,$$('.rows.now .row').find(x=>x.n>r.n)||null);r.classList.remove('late');$('small',r).innerHTML=r.s;count();show(id)}
function solve(id,doing,ended,again){away(id);send(doing,ended,()=>home(id),again)}
/* más tarde: se elige cuándo, y se puede traer de vuelta */
const MN=$('.menu'),DAY={tarde:['Vuelve hoy a las 16:00','Te lo vuelvo a enseñar hoy a las 16:00.'],manana:['Vuelve mañana a las 9:00','Te lo vuelvo a enseñar mañana a las 9:00.'],lunes:['Vuelve el lunes','Te lo vuelvo a enseñar el lunes.']};
function later(id){if(late(id)){home(id);rest();say('Vuelve a estar en la lista.');return}const b=$(`.cover[data-id="${id}"] [data-later]`);if(!b)return;b.closest('.cover').getAnimations().forEach(a=>a.finish());if(MN.matches(':popover-open'))return MN.hidePopover();MN.classList.toggle('soon','soon' in b.closest('.cover').dataset);try{MN.showPopover({source:b})}catch{MN.showPopover()}
const r=b.getBoundingClientRect(),h=MN.offsetHeight,w=MN.offsetWidth;MN.style.left=Math.max(12,Math.min(r.left,innerWidth-w-12))+'px';MN.style.top=(r.bottom+8+h>innerHeight-12?r.top-8-h:r.bottom+8)+'px';$('button',MN).focus({preventScroll:true})}
MN?.addEventListener('keydown',e=>{if(!/^Arrow(Up|Down)$/.test(e.key))return;e.preventDefault();const l=$$('button',MN).filter(b=>b.offsetHeight),i=l.indexOf(document.activeElement);l[(i+(e.key==='ArrowDown'?1:-1)+l.length)%l.length].focus()});
for(const e of['scroll','resize'])addEventListener(e,()=>{if(MN?.matches(':popover-open'))MN.hidePopover()},{passive:true});
function put(id,day){MN.hidePopover();away(id,DAY[day][0]);say(DAY[day][1],()=>{home(id);hush()});clearTimeout(tt);tt=setTimeout(hush,6000)}

/* ---- una pieza, en grande, encima de la página */
let S=[],at=0,ver=0;
const series=id=>{const w=ini?todo().map(x=>D.pz[x]).filter(Boolean):D.orden.map(x=>D.pz[x]);return w.some(p=>p.id===id)?w:[D.pz[id]]},open1=p=>!p.versiones[0].decision;
function big(id){S=series(id);at=S.findIndex(p=>p.id===id);ver=0;draw();if(!V.open)V.showModal()}
const LINK='<p><a href="#" data-say="Aquí se abre Campañas, con todas las versiones."><u>Abrir en Campañas</u></a></p>';
function act(p){const l=p.versiones[0],n=D.per[l.quien].corto,x=[...S.slice(at+1),...S.slice(0,at)].find(open1);
if(l.decision)return(!l.decision.now?'':x?`<button class="btn p nx" data-next="${x.id}"><span class="th">${pic(x.versiones[0].arte)}</span><span><i>Siguiente</i>${x.nombre}</span></button>`:'<button class="btn p" data-shut>Listo</button>')+LINK;
return p.box?`<textarea placeholder="Escribe qué cambiarías" aria-label="Escribe qué cambiarías">${esc(p.borr||'')}</textarea><p class="err" role="alert" hidden>Escribe antes qué cambiarías.</p><button class="btn p" data-send>Enviar a ${n} <kbd>Intro</kbd></button><button class="btn o" data-back>Volver <kbd>Esc</kbd></button>`:`<button class="btn p" data-ap>Aprobar${p.versiones.length>1?` la versión ${l.n}`:''}</button><button class="btn o" data-ch>${p.borr?'Seguir con tu cambio':'Pedir un cambio'}</button>${LINK}`}
function draw(){const p=S[at],c=D.cl[p.cliente],vs=p.versiones,last=vs[0],two=vs.length>1&&innerWidth>=1680,yo=d=>d.quien===YO();
$('.of',V).textContent=S.length>1?`${at+1} de ${S.length}`:'';$$('[data-go]',V).forEach(b=>b.hidden=S.length<2);
$('.pic',V).innerHTML=two?pic(vs[1].arte,p.nombre+', versión 1')+pic(vs[0].arte,p.nombre+', versión 2'):pic(vs[ver].arte,`${p.nombre}, versión ${vs[ver].n}`);
$('.vs',V).innerHTML=vs.length<2?'':two?vs.slice().reverse().map(x=>`<button aria-pressed="${x===last}" tabindex="-1">Versión ${x.n}</button>`).join(''):vs.map((x,i)=>`<button data-ver="${i}" aria-pressed="${i===ver}">Versión ${x.n}${i&&ver!==i?' <kbd>espacio</kbd>':''}</button>`).join('');
$('.sc',V).innerHTML=`<a class="cl" href="${p.cliente==='lumbre'?'cliente.html':'#'}"><span class="lg" style="--s:30px">${pic(c.logo)}</span>${c.nombre}</a><h2 class="big">${p.nombre}</h2><p class="due">${p.para}</p><ul class="hist">`+vs.map(x=>(x.decision?`<li class="${x.decision.now?'now':''}">${fc(x.decision.quien,44)}<div>${x.decision.que==='aprobar'?`<b>${yo(x.decision)?'La aprobaste tú':'La aprobó '+D.per[x.decision.quien].corto}</b>`:`<b>${yo(x.decision)?'Pediste':D.per[x.decision.quien].corto+' pidió'} un cambio</b><q>${x.decision.texto}</q>`}<small>${x.decision.cuando}</small></div></li>`:'')+`<li>${fc(x.quien,44)}<div><b>${D.per[x.quien].corto}</b> subió la versión ${x.n}<small>${x.cuando}</small></div></li>`).join('')+'</ul>';
$('.act',V).innerHTML=act(p)}
const go=n=>{if(S.length>1){at=(at+n+S.length)%S.length;ver=0;draw()}};
const tile=(p,t,e)=>{const a=p.versiones[0].arte,b=VB(a);return`<a class="pc" style="--r:${(b[2]/b[3]).toFixed(3)}" data-e="${e}" href="#" data-big="${p.id}"><span class="im"><svg viewBox="${b.join(' ')}" role="img" aria-label="${p.nombre}"><use href="#${a}"/></svg></span><b>${p.nombre}</b><small>${t}</small></a>`};
/* lo decidido se queda delante, y la siguiente se ofrece */
function decide(what){const p=S[at],id=p.id,l=p.versiones[0],n=D.per[l.quien].corto,card=$(`[data-wait="${id}"]`),here=ini&&row(id);
l.decision={que:what?'cambios':'aprobar',quien:YO(),cuando:'ahora mismo',texto:esc(what||''),now:1};p.box=false;p.borr='';if(card)card.hidden=true;if(here)away(id);
const w=ini?$('.wall.one'):$('.cen .wall');let t=null;if(!ini||!what){w.insertAdjacentHTML('afterbegin',what?tile(p,fc(l.quien,24)+`<span>${n} la está cambiando</span>`,'marcha'):tile(p,fc(YO(),24)+'<span>Aprobada ahora mismo</span>','hecho'));t=w.firstElementChild}
draw();rest();$('.act button',V)?.focus({preventScroll:true});
send(what?`Se le envía a ${n}…`:`Aprobando «${p.nombre}»…`,what?`${n} ya tiene el cambio que pides.`:`Aprobado: «${p.nombre}».`,()=>{l.decision=null;if(what){p.borr=what;p.box=true}if(card)card.hidden=false;t?.remove();if(here)home(id);if(V.open&&S.includes(p)){at=S.indexOf(p);ver=0;draw()}},`«${p.nombre}» te sigue esperando.`)}
function box(on){S[at].box=on;draw();const t=$('textarea',V);if(t){t.focus();t.setSelectionRange(t.value.length,t.value.length)}else $('[data-ch]',V)?.focus()}
function ask4(){const t=$('.act textarea',V),v=t.value.trim();if(v)return decide(v);$('.err',V).hidden=false;t.focus()}
V?.addEventListener('click',e=>{if(e.target===V){if(!twice(e))V.close();return}const b=e.target.closest('button');if(!b)return;const d=b.dataset;if(d.go)go(+d.go);if(d.ver){ver=+d.ver;draw()}if(b.closest('.act')&&twice(e))return;
if('shut' in d)V.close();if('ap' in d)decide();if('ch' in d)box(true);if('back' in d)box(false);if('send' in d)ask4();if(d.next){at=S.findIndex(p=>p.id===d.next);ver=0;draw();rest();$('.see',V).focus()}});
V?.addEventListener('input',e=>{if(e.target.matches('textarea')){S[at].borr=e.target.value;$('.err',V).hidden=true}});
addEventListener('keydown',e=>{if(!V.open)return;if(e.target.matches?.('textarea')){if(e.key==='Escape'){e.preventDefault();box(false)}if(e.key==='Enter'&&!e.shiftKey&&!touch){e.preventDefault();ask4()}return}if(e.key==='ArrowRight')go(1);if(e.key==='ArrowLeft')go(-1);if(e.key===' '&&S[at].versiones.length>1&&!e.target.closest('button,a')){e.preventDefault();if(!e.repeat&&!ver){ver=1;draw()}}});
addEventListener('keyup',e=>{if(V.open&&e.key===' '&&ver&&!e.target.matches?.('textarea')){ver=0;draw()}});

/* ---- buscar: lleva hasta lo que ha encontrado */
const F=$('.finder'),FI=$('input',F),FL=$('ul',F);let fi=0;
function find(){const q=plain(FI.value.trim()).split(/\s+/).filter(Boolean),r=D.cosas.filter(c=>q.every(w=>plain(c[0]+' '+c[1]+' '+(c[4]||'')).includes(w))).slice(0,q.length?8:6);fi=0;
FL.innerHTML=r.length?r.map((c,i)=>`<li aria-selected="${!i}"><a href="${c[3].startsWith('#')?'#':c[3]||'#'}" data-t="${c[3]}" data-n="${c[0].replace(/"/g,'')}"><span class="th">${pic(c[2])}</span><span><b>${c[0]}</b><small>${c[1]}</small></span></a></li>`).join(''):'<li class="no">Nada con ese nombre.</li>'}
const openF=()=>{FI.value='';find();F.showModal()};FI.addEventListener('input',find);
function mark(i){const f=$(`.fact[data-i="${i}"]`);if(!f)return;$$('.fact').forEach(x=>{x.hidden=false;x.classList.remove('hit')});f.classList.add('hit');const c=$('.know .sc');if(c.scrollHeight>c.clientHeight+2)c.scrollTo({top:f.offsetTop-c.offsetTop-(c.clientHeight-f.offsetHeight)/2,behavior:soft()});else f.scrollIntoView({block:'center',behavior:soft()});setTimeout(()=>f.classList.remove('hit'),6000)}
F.addEventListener('keydown',e=>{const l=$$('li[aria-selected]',F);if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();fi=(fi+(e.key==='ArrowDown'?1:-1)+l.length)%l.length;l.forEach((x,i)=>x.setAttribute('aria-selected',i===fi));l[fi]?.scrollIntoView({block:'nearest'})}if(e.key==='Enter'){e.preventDefault();$('a',l[fi])?.click()}});
F.addEventListener('click',e=>{if(e.target===F)return F.close();const a=e.target.closest('a[data-t]');if(!a)return;const t=a.dataset.t,s=t.split('#s=')[1];if(t&&!t.startsWith('#')&&(ini||!s))return;e.preventDefault();F.close();if(s)mark(s);else if(t)big(t.slice(1));else say(`Aquí se abre «${a.dataset.n}».`)});

/* ---- lo demás */
function edit(p,on){const t=$('.ans',p),b=$('[data-edit]',p);p.classList.toggle('edit',on);b.textContent=on?'Dejar la del agente':'Cambiarla';if(on){t.dataset.was??=t.textContent;t.contentEditable='true';t.focus();getSelection().selectAllChildren(t)}else{t.textContent=t.dataset.was;t.contentEditable='false';getSelection().removeAllRanges();b.focus()}}
$$('.paper').forEach(p=>$('.ans',p).addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();edit(p,false)}if(e.key==='Enter'&&!e.shiftKey&&!touch){e.preventDefault();e.stopPropagation();$('[data-go1]',p).click()}}));
document.addEventListener('click',e=>{const q=s=>e.target.closest(s);let x;if(q('[data-ok],[data-later],[data-day],[data-fact],[data-go1]')&&twice(e))return e.preventDefault();
if(x=q('[data-find]')){e.preventDefault();openF()}else if(x=q('[data-say]')){e.preventDefault();say(x.dataset.say)}else if(x=q('[data-big]')){e.preventDefault();big(x.dataset.big)}
else if(x=q('.row')){show(x.dataset.id);up()}else if(x=q('[data-later]')){later(cur)}else if(x=q('[data-day]')){put(cur,x.dataset.day)}
else if(x=q('[data-ok]')){const p=x.closest('.paper');if(p&&!$('.ans',p).textContent.trim())return $('.ans',p).focus();solve(cur,...x.dataset.ok.split('|'))}
else if(x=q('[data-edit]')){const p=x.closest('.paper');edit(p,!p.classList.contains('edit'))}
else if(x=q('[data-fact]')){const b=x.closest('.q1'),h=b.innerHTML;b.classList.add('ok');const n=x.dataset.fact;b.innerHTML=`<span></span><span>Enviada a ${n}</span>`;send(`Se le envía a ${n}…`,`${n} ya tiene la respuesta.`,()=>{b.classList.remove('ok');b.innerHTML=h},`No se le ha enviado a ${n}.`)}
else if(x=q('[data-f]')){$$('[data-f]').forEach(b=>b.setAttribute('aria-pressed',b===x));$$('.wall .pc').forEach(p=>p.hidden=x.dataset.f!=='todo'&&p.dataset.e!==x.dataset.f)}});
addEventListener('keydown',e=>{const typing=e.target.matches('input,textarea,[contenteditable=true]')&&e.target.checkVisibility(),k=e.key.toLowerCase(),c=e.metaKey||e.ctrlKey;if(c&&k==='k'){e.preventDefault();openF();return}
if(c&&k==='z'&&!typing&&T.classList.contains('on')&&$('button',T)){e.preventDefault();$('button',T).click();return}
if(c||e.altKey||V.open||F.open||typing)return;
if(k==='/'){e.preventDefault();openF();return}if(!ini||e.target.closest('.menu,.pop'))return;
if((k==='arrowdown'||k==='arrowup')&&scrollY<160){const l=[...todo(),...$$('.rows.later .row').map(r=>r.dataset.id)],n=l[l.indexOf(cur)+(k==='arrowdown'?1:-1)];if(n){e.preventDefault();show(n);row(n).focus({preventScroll:true})}}
if(k==='m'&&row(cur)){e.preventDefault();later(cur)}if(k==='enter'&&!e.target.closest('a,button:not(.row)')){e.preventDefault();$(`.cover[data-id="${cur}"] [data-go1]`)?.click()}});
const ask=$('.ask1 input');if(ask)ask.addEventListener('input',()=>{const q=plain(ask.value.trim()).split(/\s+/).filter(w=>w.length>1);let n=0;$$('.fact').forEach(f=>{const p=$('p',f),t=p.dataset.t??=p.textContent,h=plain($('h3',f).textContent+' '+t+' '+$('.src',f).textContent),ok=q.every(w=>h.includes(w));f.hidden=!ok;n+=ok;p.innerHTML='';let i=0;const u=plain(t);const m=q.map(w=>[u.indexOf(w),w.length]).filter(x=>x[0]>=0).sort((a,b)=>a[0]-b[0]);for(const[s,l]of m){if(s<i)continue;p.append(t.slice(i,s));const k=document.createElement('mark');k.textContent=t.slice(s,s+l);p.append(k);i=s+l}p.append(t.slice(i))});$('.nof').hidden=n>0;$('.nof').textContent=`Nadie ha apuntado nada sobre «${ask.value.trim()}». Si lo sabes, apúntalo aquí abajo.`});
const nw=$('.put');if(nw)nw.addEventListener('submit',e=>{e.preventDefault();const i=$('input',nw),t=i.value.trim();if(!t)return i.focus();const li=document.createElement('li');li.className='fact';li.innerHTML=`<h3>Nuevo</h3><p></p><div class="src">${fc(YO(),26)}Lo has escrito ahora mismo</div>`;$('p',li).textContent=t;$('.facts').prepend(li);i.value='';$('.know .sc').scrollTo({top:0,behavior:soft()});say('Guardado. Lo lee el equipo de este cliente, y sus agentes.')});
/* claro u oscuro: como el ordenador, y se puede ver el otro */
const MB=$('.mode'),night=matchMedia('(prefers-color-scheme:dark)'),dark=()=>(document.documentElement.dataset.mode||(night.matches?'dark':'light'))==='dark',lab=()=>MB.textContent=dark()?'Verlo en claro':'Verlo en oscuro';
if(MB){MB.hidden=false;lab();night.addEventListener('change',lab);MB.addEventListener('click',()=>{const m=document.documentElement.dataset.mode=dark()?'light':'dark';try{localStorage.modo=m}catch{}lab()})}
const kmodo=()=>$$('[data-kmodo]').forEach(b=>b.setAttribute('aria-pressed',(b.dataset.kmodo==='dark')===dark()));kmodo();
document.addEventListener('click',e=>{const m=e.target.closest('[data-kmodo]');if(m){document.documentElement.dataset.mode=m.dataset.kmodo;try{localStorage.modo=m.dataset.kmodo}catch{}lab()}setTimeout(kmodo)});
if(ini){count();show(todo()[0])}
const h=decodeURIComponent(location.hash.slice(1)),[k,val]=h.split('=');if(k==='v')big(val);if(k==='c')show(val);if(k==='b'){openF();FI.value=val;find()}if(k==='a')$('#'+val)?.showPopover();if(k==='q'&&ask){ask.value=val;ask.dispatchEvent(new Event('input'))}if(k==='s')document.fonts.ready.then(()=>mark(val));if(k==='m')document.fonts.ready.then(()=>later(val||cur));
