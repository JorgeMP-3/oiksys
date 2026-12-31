/* La oficina: lo que cambia respecto a la página de un cliente */
const KN=$('.know'),SC=$('.sc',KN),NF=$('.nof'),QA=$('.ask1 input'),FA=$('.facts'),NW=$('.o-new'),OFI=$('.ofi'),PIDE=$('.o-pide'),NA=$('.o-nada');
/* nada escrito todavía: «#vacia», con la primera pregunta esperando, y «#vacia-sin», sin ninguna */
const vacia=/^#vacia/.test(location.hash),hueco=()=>{NA.hidden=!vacia||!!FA.children.length};if(vacia){FA.innerHTML='';OF.length=0;OFI.classList.add('vacia');hueco();if(/sin$/.test(location.hash)){PIDE.hidden=true;OFI.classList.add('sin');$('.o-hueco').remove()}}
/* con «#q=algo» se llega desde la búsqueda de Nuria, el primer día: es ella quien mira, y aún no ha preguntado */
const nuria=/^#q=/.test(location.hash),yo=s=>nuria?`<span class="fc" style="--s:${s}px"><i>NV</i></span>`:fc('bea',s);
if(nuria){PIDE.hidden=true;OFI.classList.add('sin');$$('.me .fc,.tabs .fc').forEach(f=>f.outerHTML=yo(parseInt(f.style.getPropertyValue('--s'))));$$('.me .ag,.tabs .ag').forEach(a=>a.classList.add('none'))}
OF.forEach((s,i)=>D.cosas.push([s.titulo+'. '+s.texto,'La oficina','c-tejado','oficina.html#s='+i,'']));
/* con seis o menos se leen todas de un vistazo: sin buscador, y se reparten el ancho. «#pocas»: dos, como el primer mes */
const cabe=()=>{const n=$$('.fact',FA).length;OFI.classList.toggle('pocas',n>0&&n<7);OFI.style.setProperty('--n',Math.min(n,3));OFI.style.setProperty('--m',Math.min(n,2))};
if(location.hash==='#pocas'){PIDE.hidden=true;OFI.classList.add('sin');const dos=[['Días libres','Las vacaciones y los días libres se piden a Nora por Telegram, con dos semanas de antelación. Nora los apunta en el calendario del equipo y avisa si ese día ya falta alguien más.'],['Cómo hacemos una oferta','1. Revisamos lo acordado con el cliente. Si algo no encaja, lo aclaramos antes de redactar.\n2. Preparamos una sola ficha para todas las piezas: qué se ofrece, el precio, el primer y el último día, y la letra pequeña.\n3. Donde falte un dato, ponemos «Por confirmar» y preguntamos por él.\n4. Con la ficha completa, redactamos el anuncio.']];
$$('.fact',FA).forEach((f,i)=>{if(!dos[i])return f.remove();$('h3',f).textContent=dos[i][0];$('p',f).textContent=dos[i][1]});OF.length=2}cabe();
/* un dato de un cliente, encontrado al buscar, abre la página de su cliente */
F.addEventListener('click',e=>{if(e.target.closest('a[data-t^="cliente.html"]'))e.stopImmediatePropagation()},true);
/* buscar y no encontrar: se pregunta, o lo escribe quien lo sabe */
const nada=()=>{const q=QA.value.trim();if(!NF.hidden&&q)NF.innerHTML=`<b>Nadie ha escrito nada sobre «${esc(q)}»</b><div class="do"><button class="btn p" data-pide>Preguntárselo al equipo</button><button class="btn o" data-nuevo>Escribirlo yo</button></div>`};
const busca=q=>{QA.value=q;QA.dispatchEvent(new Event('input'))};QA.addEventListener('input',nada);
/* apuntar: qué te preguntan y qué contestas. Se queda la primera */
const abre=(t='',x='')=>{NW.hidden=false;NW.t.value=t;NW.x.value=x;SC.scrollTo({top:0});if(!touch)(t?NW.x:NW.t).focus()},cierra=()=>{NW.hidden=true};
const pon=(h,t)=>{const li=document.createElement('li');li.className='fact';li.innerHTML=`<h3></h3><p></p><div class="src">${yo(26)}Lo has escrito ahora mismo</div>`;$('h3',li).textContent=h;$('p',li).textContent=t;FA.prepend(li);hueco();cabe();SC.scrollTo({top:0,behavior:soft()});return li};
document.addEventListener('click',e=>{const q=QA.value.trim();
if(e.target.closest('[data-nuevo]')){busca('');abre(q&&q[0].toUpperCase()+q.slice(1))}else if(e.target.closest('[data-deja]'))cierra();
else if(e.target.closest('[data-pregunta]'))say('Aquí se abre la pregunta al equipo. Lo que contesten se queda escrito aquí.');
else if(e.target.closest('[data-pide]')){busca('');send('Se le pregunta al equipo…',`El equipo ya tiene tu pregunta sobre «${q}».`,()=>busca(q),'No se ha preguntado.')}});
NW.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();cierra()}if(e.key==='Enter'&&e.target===NW.x&&!e.shiftKey&&!touch){e.preventDefault();NW.requestSubmit()}});
NW.addEventListener('submit',e=>{e.preventDefault();const t=NW.t.value.trim(),x=NW.x.value.trim();if(!t)return NW.t.focus();if(!x)return NW.x.focus();const li=pon(t,x);cierra();send('Guardando…','Guardado. Lo lee todo el equipo, y sus agentes.',()=>{li.remove();hueco();cabe();abre(t,x)},'No se ha guardado. Lo que escribiste sigue aquí.')});
/* contestar: primero se lee como queda, y desde ahí se envía. Los dos botones caen en el mismo sitio: el segundo no cuenta hasta pasado medio segundo */
const RE=$('.o-res'),RA=$('textarea',RE),RT=$('.o-ti',RE),RV=$('.o-ve',RE),RC=$('[data-cambia]',RE);let desde=0;
const ve=si=>{RV.hidden=RC.hidden=!si;RA.hidden=si;RT.hidden=si||!RT.dataset.sale;$('.btn.p span',RE).textContent=si?`Contestar a ${PG.corto}`:'Ver cómo queda';$('.o-nota',RE).textContent=(si?'Lo lee todo el equipo. ':'')+'Se queda escrito aquí, para el siguiente que lo pregunte.';if(si){$('h3',RV).textContent=RT.value.trim();$('p',RV).textContent=RA.value.trim();desde=performance.now()}};
RE.addEventListener('submit',e=>{e.preventDefault();const t=RA.value.trim(),h=RT.value.trim();if(!h)return RT.focus();if(!t)return RA.focus();if(RV.hidden){ve(true);$('.btn.p',RE).focus({preventScroll:true});return}if(performance.now()-desde<500)return;
const li=pon(h,t);PIDE.hidden=true;OFI.classList.add('sin');rest();send(`Se le envía a ${PG.corto}…`,`${PG.corto} ya tiene la respuesta, y se queda escrita aquí.`,()=>{li.remove();hueco();cabe();PIDE.hidden=false;OFI.classList.remove('sin');ve(true)},`No se le ha enviado a ${PG.corto}.`)});
RC.addEventListener('click',()=>{RT.dataset.sale=1;ve(false);RA.focus()});
RE.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!touch&&e.target!==RC){e.preventDefault();if(!e.repeat)RE.requestSubmit()}});nada();
/* para las fotos: «#ver» */
if(location.hash==='#ver'){RA.value='Se manda desde el ordenador de la entrada, en PDF y a tamaño real. Si el rollo se acaba, el nuevo está debajo de la mesa.';ve(true)}
