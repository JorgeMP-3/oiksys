/* Mi perfil */
const luego=(m,undo)=>{say(m,undo);clearTimeout(tt);tt=setTimeout(hush,8000)};
const modo=()=>$$('[data-modo]').forEach(b=>b.setAttribute('aria-pressed',(b.dataset.modo==='dark')===dark()));modo();
const solo=on=>{B.classList.toggle('solo-bea',on);$('[data-inis]').hidden=on;$('[data-pon]').textContent=on?'Poner una foto':'Cambiar la foto';$('[data-foto]').textContent=on?'Ninguna foto':'Tu foto'};
const corta=$('.corta'),era=corta.innerHTML,corte=on=>{$('.con').hidden=on;$('.sin').hidden=!on;$('.deja').hidden=on};
/* lo que le dejas: cada línea es un sí. El botón de un grupo da justo lo que está escrito debajo, y nunca lo que va aparte ni lo que ha parado la empresa */
let PARO='',rechaza=h==='uno-no';
const si=b=>b.getAttribute('aria-pressed')==='true',pon=(b,on)=>b.setAttribute('aria-pressed',on),lineas=g=>$$('.sw',g),faltan=g=>lineas(g).filter(b=>!si(b)&&!('aparte' in b.dataset)&&b.dataset.de!==PARO);
const junta=l=>l.length<2?l.join(''):l.slice(0,-1).join(', ')+(/^h?i(?![aeou])/i.test(l.at(-1))?' e ':' y ')+l.at(-1),dice=b=>`${b.dataset.deja[0].toLowerCase()+b.dataset.deja.slice(1)}`;
const correo=$('[data-aparte]'),lee=$('[data-lee]'),nota=(b,t)=>{const s=$('small',b);s.hidden=!t;s.textContent=t},queda=(g,t)=>{const s=$('.queda',g);s.hidden=!t;s.textContent=t};
function cuenta(){$$('.gr').forEach(g=>{const l=lineas(g),n=l.filter(si).length,f=faltan(g).length,t=$('[data-todo]',g);
$('.cu',g).textContent=n?`${n} de ${l.length}`:'Nada todavía';
$('.en',g).textContent=n?junta($$('.pr',g).filter(x=>$('.sw[aria-pressed=true]',x)).map(x=>x.dataset.app)):'Ábrelo para elegir';
t.hidden=!f;t.textContent=f===1?'Permitir el que falta':`Permitir los ${f} que faltan`});
/* contestar un correo sin poder leerlo no sirve: la línea lo dice */
nota(lee,si(lee)&&!si(correo)?'Para contestar, también tiene que poder leer tu correo.':'')}
/* se abre solo lo que aún no tiene ningún sí, o todo si cabe */
const ancha=matchMedia('(min-width:2200px) and (min-height:900px)').matches,abre=()=>$$('.gr').forEach(g=>g.open=ancha||!lineas(g).some(si));
function deja(l,on){l.forEach(b=>{pon(b,on);queda(b.closest('.gr'),'')});cuenta()}
/* no: una que el servidor no ha guardado, para enseñar cómo se ve. Se dice bajo el botón y por su nombre: su línea puede no estar a la vista */
function todas(t,no){const g=t.closest('.gr'),l=faltan(g),mal=no?l.pop():null,n=l.length;deja(l,true);if(mal)queda(g,`No se ha podido permitir «${mal.dataset.deja}». Lo demás, sí.`);if(t.hidden)$('summary',g).focus({preventScroll:true});
luego((n===1?`Tu agente ya puede: ${dice(l[0])}.`:`Tu agente ya puede ${n} cosas más.`),()=>{deja(l,false);hush()})}
cuenta();abre();
function para(){PARO='plane';$$('.pr').filter(x=>$('.sw',x).dataset.de===PARO).forEach(x=>{x.classList.add('paro');$('ul',x).insertAdjacentHTML('beforebegin','<p class="pa">Parado por la empresa. Lo que elijas se guarda.</p>')});cuenta();$('.con h2').textContent='Tu agente no entra en Plane';$('.con .lin').textContent='La empresa lo ha parado para los agentes de todos. Tú sigues entrando, y lo que le dejabas vuelve solo cuando lo active.';$('[data-parado]').hidden=false;
const li=$$('.hoy li')[1],a=$('a',li),d=document.createElement('div');d.className='hh';d.innerHTML=a.innerHTML+'<button class="btn o" data-descarta>Descartarla</button>';$('small',d).textContent='Está en Plane: ahora no puedes aceptarla. Caduca mañana a las 9:40';li.replaceChildren(d)}
document.addEventListener('click',e=>{const q=s=>e.target.closest(s);let x;
if(x=q('[data-modo]')){document.documentElement.dataset.mode=x.dataset.modo;try{localStorage.modo=x.dataset.modo}catch{}lab()}
if(q('[data-inis]')){const on=!B.classList.contains('solo-bea');solo(on);send('El equipo verá tus iniciales, y tu foto se borra.','Tu foto ya no está. El equipo ve tus iniciales.',()=>solo(!on),'Se queda tu foto.')}
if(x=q('[data-todo]')){if(!twice(e)){rest();todas(x,rechaza&&x.closest('#preparar')&&!(rechaza=false))}}
if(x=q('[data-deja]')){const y=x,on=!si(y);deja([y],on);luego(y.dataset.de===PARO?(on?'Guardado: podrá en cuanto la empresa active Plane.':'Guardado: no podrá, tampoco cuando la empresa active Plane.'):`Tu agente ya ${on?'':'no '}puede: ${dice(y)}.`,()=>{deja([y],!on);hush()})}
if(x=q('[data-descarta]')){if(twice(e))return;const d=x.closest('.hh'),t=$('small',d),era1=t.textContent;x.hidden=true;d.classList.add('fuera');t.textContent='Descartada';rest();send('Descartas pasar esa tarea al lunes…','Descartada. En Plane no ha cambiado nada.',()=>{x.hidden=false;d.classList.remove('fuera');t.textContent=era1},'Sigue esperando.')}
if(q('[data-corta]')){if(wait)wait.end();hush();corta.classList.add('seguro');corta.innerHTML='<p>¿Lo cortas? Deja de entrar ahora mismo, y esto no se deshace: tendrás que conectarlo otra vez.</p><div class="do"><button class="btn p" data-si>Sí, cortarlo</button><button class="btn o" data-no>Dejarlo</button></div>';$('[data-si]').focus()}
if(q('[data-no]')){corta.classList.remove('seguro');corta.innerHTML=era;$('[data-corta]').focus()}
if(q('[data-si]')&&!twice(e)){corte(true);luego('Tu agente ya no entra en OikSys.');scrollTo({top:0,behavior:soft()})}
setTimeout(modo)});
/* sin agente: primero cuál usas, y después solo lo de ese */
const CU=$('.cual'),PA=$('.pasos'),gestos=(...l)=>`<ol>${l.map(([a,b])=>`<li><b>${a}</b><small>${b}</small></li>`).join('')}</ol>`,mira='<div class="do"><button class="btn p" data-mira>Ver si ya está conectado</button>',
LIN={claude:'claude mcp add --scope user --transport http agencia-tejado https://agentes.agenciatejado.example/mcp',codex:'codex mcp add agencia-tejado --url https://agentes.agenciatejado.example/mcp'},
PASOS={claude:()=>`<h3>Ya se descarga. Quedan tres gestos</h3>${gestos(['Doble clic en el archivo','Está en tus descargas'],['Pulsa «Instalar»','Te lo pregunta Claude'],['Di que sí en el navegador','Se abre solo: pulsa «Conectar»'])}${mira}<button class="btn o" data-otra>Descargarlo otra vez</button></div>`,
terminal:(p='claude')=>`<h3>Copia la línea de tu programa</h3><div class="lineas"><div class="do" role="group" aria-label="Tu programa"><button aria-pressed="${p==='claude'}" data-linea="claude">Claude Code</button><button aria-pressed="${p==='codex'}" data-linea="codex">Codex</button></div><code>${LIN[p]}</code><button class="btn o" data-say="Copiada.">Copiar</button></div>${gestos(['Pégala en el terminal','En Windows, PowerShell. Y pulsa Intro'],['Di que sí en el navegador','Se abre solo: pulsa «Conectar»'])}${mira}</div>`},
elige=(p,...m)=>{$$('li',CU).forEach(l=>l.classList.toggle('es',l.dataset.prog===p));CU.classList.toggle('ya',!!PASOS[p]);PA.hidden=!PASOS[p];if(PASOS[p])PA.innerHTML=PASOS[p](...m)};
document.addEventListener('click',e=>{const q=s=>e.target.closest(s);let x;if(x=q('.cual li')){elige(x.dataset.prog);if(!PA.hidden){PA.focus({preventScroll:true});PA.scrollIntoView({block:'nearest',behavior:soft()})}}
if(x=q('[data-linea]'))elige('terminal',x.dataset.linea);if(q('[data-otra]'))say('Se descarga otra vez.');if(q('[data-mira]'))location.hash='recien'});
if(/^sin-agente/.test(h)){corte(true);if(h.length>10)elige(h.slice(11))}if(h==='iniciales')solo(true);if(h==='cortar')$('[data-corta]').click();if(h==='plane-parado')para();
/* recién conectado: no ha hecho nada y no se le deja nada */
if(h==='recien'){B.classList.add('recien');$('.con h2').textContent='¿Qué le dejas a tu agente?';$('.con .lin').textContent='«Claude Code», conectado hace un minuto. Todavía no puede leer ni prepararte nada.';$('.hoy').hidden=$('.todo').hidden=true;deja($$('.deja .sw'),false);abre();$$('[data-todo]').forEach(b=>b.classList.replace('o','p'))}
if(h==='uno-no'){$('#preparar').open=true;$('#preparar [data-todo]').click()}
/* la segunda página: lo que ves y lo que abres, y por qué. La columna de quién eres se queda */
if(h==='permisos'){$('.mio').classList.add('dos-p');$('.p2').hidden=false;$('.cen').querySelectorAll(':scope>:not(.hd)').forEach(e=>e.hidden=true)}
addEventListener('hashchange',()=>{if(/^(sin-agente(-claude|-terminal)?|iniciales|cortar|plane-parado|recien|uno-no|permisos)?$/.test(location.hash.slice(1)))location.reload()});
