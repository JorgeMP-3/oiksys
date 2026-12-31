/* La oficina: lo que cambia respecto a la página de un cliente */
const KN=$('.know'),SC=$('.sc',KN),NF=$('.nof'),QA=$('.ask1 input'),FA=$('.facts'),NW=$('.o-new'),OFI=$('.ofi'),PIDE=$('.o-pide');
/* con «#q=algo» se llega desde la búsqueda de Nuria, el primer día: es ella quien mira, y aún no ha preguntado */
const nuria=/^#q=/.test(location.hash),yo=s=>nuria?`<span class="fc" style="--s:${s}px"><i>NV</i></span>`:fc('bea',s);
if(nuria){PIDE.hidden=true;OFI.classList.add('sin');$$('.me .fc,.tabs .fc').forEach(f=>f.outerHTML=yo(parseInt(f.style.getPropertyValue('--s'))));$$('.me .ag,.tabs .ag').forEach(a=>a.classList.add('none'))}
OF.forEach((s,i)=>D.cosas.push([s.titulo+'. '+s.texto,'La oficina','c-tejado','oficina.html#s='+i,'']));
/* un dato de un cliente, encontrado al buscar, abre la página de su cliente */
F.addEventListener('click',e=>{if(e.target.closest('a[data-t^="cliente.html"]'))e.stopImmediatePropagation()},true);
/* buscar y no encontrar: se pregunta, o lo escribe quien lo sabe */
const nada=()=>{const q=QA.value.trim();if(!NF.hidden&&q)NF.innerHTML=`<b>Nadie ha escrito nada sobre «${esc(q)}»</b><div class="do"><button class="btn p" data-pide>Preguntárselo al equipo</button><button class="btn o" data-nuevo>Escribirlo yo</button></div>`};
const busca=q=>{QA.value=q;QA.dispatchEvent(new Event('input'))};QA.addEventListener('input',nada);
/* apuntar: qué te preguntan y qué contestas. Se queda la primera */
const abre=(t='',x='')=>{NW.hidden=false;NW.t.value=t;NW.x.value=x;SC.scrollTo({top:0});if(!touch)(t?NW.x:NW.t).focus()},cierra=()=>{NW.hidden=true};
const pon=(h,t)=>{const li=document.createElement('li');li.className='fact';li.innerHTML=`<h3></h3><p></p><div class="src">${yo(26)}Lo has escrito ahora mismo</div>`;$('h3',li).textContent=h;$('p',li).textContent=t;FA.prepend(li);SC.scrollTo({top:0,behavior:soft()});return li};
document.addEventListener('click',e=>{const q=QA.value.trim();
if(e.target.closest('[data-nuevo]')){busca('');abre(q&&q[0].toUpperCase()+q.slice(1))}else if(e.target.closest('[data-deja]'))cierra();
else if(e.target.closest('[data-pide]')){busca('');send('Se le pregunta al equipo…',`El equipo ya tiene tu pregunta sobre «${q}».`,()=>busca(q),'No se ha preguntado.')}});
NW.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();cierra()}if(e.key==='Enter'&&e.target===NW.x&&!e.shiftKey&&!touch){e.preventDefault();NW.requestSubmit()}});
NW.addEventListener('submit',e=>{e.preventDefault();const t=NW.t.value.trim(),x=NW.x.value.trim();if(!t)return NW.t.focus();if(!x)return NW.x.focus();const li=pon(t,x);cierra();send('Guardando…','Guardado. Lo lee todo el equipo, y sus agentes.',()=>{li.remove();abre(t,x)},'No se ha guardado. Lo que escribiste sigue aquí.')});
/* contestar: la respuesta va a quien pregunta, y se queda escrita */
const RE=$('.o-res'),RA=$('textarea',RE);RE.addEventListener('submit',e=>{e.preventDefault();const t=RA.value.trim();if(!t)return RA.focus();const li=pon(PG.texto,t);PIDE.hidden=true;OFI.classList.add('sin');rest();send(`Se le envía a ${PG.corto}…`,`${PG.corto} ya tiene la respuesta, y se queda escrita aquí.`,()=>{li.remove();PIDE.hidden=false;OFI.classList.remove('sin');RA.focus()},`No se le ha enviado a ${PG.corto}.`)});
RA.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!touch){e.preventDefault();RE.requestSubmit()}});nada();
