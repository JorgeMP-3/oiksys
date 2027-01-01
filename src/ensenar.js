/* ---- enseñársela a quien decide en el cliente. Una idea: la carta sale de mi correo, y lo que contesta vuelve aquí, al lado de la imagen que vio */
const GE={ines:{n:'Inés',t:'Inés Lumbre',p:'La dueña',i:'IL'},pau:{n:'Pau',t:'Pau Rey',p:'La calle Real',i:'PR'}},CR='cartel-reyes';
const E={paso:'',a:['ines'],as:'Cartel de Reyes',t:'Te paso el cartel para que lo veas antes de mañana. Dime si cambiarías algo.',dijo:'¿La corona puede ir un poco más grande? Por lo demás me encanta, y a mi madre también.'};
const il=(k,s)=>`<span class="fc" style="--s:${s}px"><i>${GE[k].i}</i></span>`,quienes=()=>E.a.map(k=>GE[k].n).join(' y a '),esta=p=>p.id===CR;
const cartel=p=>{const a=p.versiones[0].arte,b=VB(a);return pic(a,`${p.nombre}, versión ${p.versiones[0].n}`).replace('<svg ',`<svg style="--r:${b[2]}/${b[3]}" `)};
const carta=p=>`<div class="ct"><div class="ct-w"><span class="ct-k">Para</span><div class="ct-pa" role="group" aria-label="Para quién es">${Object.keys(GE).map(k=>`<button data-a="${k}" aria-pressed="${E.a.includes(k)}">${il(k,36)}<span><b>${GE[k].n}</b><small>${GE[k].p}</small></span></button>`).join('')}</div><label class="ct-as"><span class="ct-k">Asunto</span><input value="${esc(E.as)}" aria-label="Asunto" autocomplete="off"></label><div class="ct-b"><textarea aria-label="Lo que le escribes" spellcheck="false">${esc(E.t)}</textarea><p class="ct-f"><b>Bea Soto</b><span>Agencia Tejado</span></p></div></div>${cartel(p)}</div>`;
const dicho=p=>`<div class="ct rs"><div class="ct-w"><p class="rs-q">${il('ines',60)}<span><b>Inés ha contestado</b><small>Hoy a las 11:40, a tu correo</small></span></p><div class="rs-t"><p class="big">«¿La corona puede ir un poco más grande?</p><p class="big">Por lo demás me encanta, y a mi madre también.»</p></div><p class="rs-p"><span>Vio la versión 2</span><a href="#" data-say="Aquí se abre tu programa de correo, en su respuesta."><u>Abrir su correo</u></a><a href="tel:600000000"><u>Llamarla</u></a></p></div>${cartel(p)}</div>`;
const act0=act,draw0=draw;
act=p=>{if(!esta(p)||p.versiones[0].decision||p.box)return act0(p);
if(E.paso==='carta')return`<button class="btn p" data-envia>Enviar a ${quienes()}</button><button class="btn o" data-vuelve>Volver <kbd>Esc</kbd></button><p class="de">Sale de tu correo, <b>bea@agenciatejado.example</b>. Lo que conteste aparece aquí, al lado del cartel.</p>`;
if(E.paso==='dicho')return`<button class="btn p" data-ch>${p.borr?'Seguir con tu cambio':'Pedir un cambio'}</button><button class="btn o" data-ap>Aprobar la versión 2</button>${LINK}`;
return E.paso==='tiene'?act0(p):act0(p).replace('<p>',`<button class="btn o ens" data-ens>${il('ines',30)}Enseñársela a Inés</button><p>`)};
draw=()=>{draw0();const p=S[at],mia=esta(p),d=p.versiones[0].decision;if(mia&&!d&&(E.paso==='carta'||E.paso==='dicho')){V.dataset.paso=E.paso;$('.pic',V).innerHTML=E.paso==='carta'?carta(p):dicho(p);larga()}else delete V.dataset.paso;
if(!mia||!['tiene','dicho'].includes(E.paso))return;
$('.hist',V).insertAdjacentHTML('afterbegin',(E.paso==='dicho'?`<li class="${d?'':'lt'}">${il('ines',44)}<div><b>Inés ha contestado</b><small>Hoy a las 11:40</small></div></li>`:'')+`<li class="${E.paso==='tiene'&&!d?'lt':''}">${E.paso==='tiene'?il(E.a[0],44):fc('bea',44)}<div><b>${E.paso==='tiene'?'La tiene '+GE[E.a[0]].n+(E.a[1]?' y '+GE[E.a[1]].n:''):'Se la enseñaste a '+quienes()}</b><small>${E.paso==='tiene'?'Se la enseñaste hoy a las 10:21. Si a las 16:00 no ha contestado, vuelve a tu lista':'Hoy a las 10:21'}</small></div></li>`);
if(E.paso==='dicho')$$('.hist small',V).forEach(x=>{if(/^hace 20 minutos$/i.test(x.textContent))x.textContent='Hoy a las 10:00'});
/* lo recién decidido va delante de todo */
const n=$('.hist .now',V);if(n)$('.hist',V).prepend(n);
if(E.paso==='tiene'&&!d)$('.sc',V).insertAdjacentHTML('beforeend','<button class="mu" data-contesta><i>Muestra</i>Ver cuando Inés contesta</button>')};
const larga=()=>{const t=$('.ct textarea',V);t?.classList.toggle('larga',t.value.length>150)};
/* Inicio dice lo mismo que la pieza */
const TK=$(`.cover[data-id="${CR}"] .talk`),TK0=TK.innerHTML;
function inicio(){const r=R0.find(x=>x.dataset.id===CR),di=E.paso==='dicho';TK.innerHTML=di?`<p class="ya-dijo">${il('ines',44)}<span><q>${E.dijo}</q><small>Inés te ha contestado hoy a las 11:40</small></span></p>`:TK0;if(di)$('small',r).textContent='Inés te ha contestado';const w=$('.rule .now');w.style.left=di?'24.24%':'12.12%';$('.rule .past').style.width=w.style.left;w.firstElementChild.textContent=di?'11:40':'10:20'}
function a(paso){E.paso=paso;if(V.open)draw();inicio();rest()}
function envia(){if(!E.t.trim())return $('.ct textarea',V).focus();a('tiene');away(CR,`La tiene ${GE[E.a[0]].n} desde las 10:21`);$('.see',V).focus();send(`Se le envía a ${quienes()}…`,`${GE[E.a[0]].n}${E.a[1]?' y '+GE[E.a[1]].n+' ya la tienen':' ya la tiene'}.`,()=>{home(CR);a('carta')},'No se ha enviado nada.')}
function contesta(){if(wait)wait.end();hush();if(late(CR))home(CR);a('dicho');S[at].borr||='Lo pide Inés: «'+E.dijo+'»'}
V.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||twice(e))return;const d=b.dataset;
if('ens' in d){a('carta');if(!touch){const t=$('.ct textarea',V);t.focus();t.setSelectionRange(t.value.length,t.value.length)}}
if('vuelve' in d){a('');$('[data-ens]',V)?.focus()}if('envia' in d)envia();if('contesta' in d)contesta();
if(d.a){const on=E.a.includes(d.a);if(on&&E.a.length<2)E.a=[d.a==='ines'?'pau':'ines'];else E.a=on?E.a.filter(k=>k!==d.a):['ines','pau'];draw();$(`[data-a="${d.a}"]`,V).focus()}});
V.addEventListener('mousedown',e=>{if(e.target.matches('.ct-b,.ct-f,.ct-f *')){e.preventDefault();$('.ct textarea',V).focus()}});
/* lo que se escribe en la carta no es lo que se le pide a quien la hizo */
V.addEventListener('input',e=>{if(!e.target.closest('.ct'))return;e.stopPropagation();if(e.target.matches('textarea')){E.t=e.target.value;larga()}else E.as=e.target.value},true);
/* en la carta, Intro es otra línea y Esc vuelve a la pieza. Las teclas del visor no mandan dentro de un campo */
addEventListener('keydown',e=>{if(!V.open||E.paso!=='carta'||!esta(S[at]))return;if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();a('');$('[data-ens]',V)?.focus()}else if(e.target.matches?.('.ct textarea,.ct input'))e.stopImmediatePropagation()},true);
V.addEventListener('cancel',e=>{if(E.paso==='carta'&&esta(S[at]))e.preventDefault()});
{const s=location.hash.slice(1);if(!/=/.test(s)){V.style.animation='none';big(CR);if(s==='la-tiene'){a('tiene');away(CR,'La tiene Inés desde las 10:21')}else if(s==='contesta'||s==='cambio'){contesta();if(s==='cambio')box(true)}else if(s!=='boton')a('carta')}}
