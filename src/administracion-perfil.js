/* Mi perfil */
const luego=(m,undo)=>{say(m,undo);clearTimeout(tt);tt=setTimeout(hush,8000)};
const modo=()=>$$('[data-modo]').forEach(b=>b.setAttribute('aria-pressed',(b.dataset.modo==='dark')===dark()));modo();
const solo=on=>{B.classList.toggle('solo-bea',on);$('[data-inis]').hidden=on;$('[data-pon]').textContent=on?'Poner una foto':'Cambiar la foto';$('[data-foto]').textContent=on?'Ninguna foto':'Tu foto'};
const corta=$('.corta'),era=corta.innerHTML,corte=on=>{$('.con').hidden=on;$('.sin').hidden=!on;$('.deja').hidden=on};
/* la empresa ha parado un programa para los agentes: lo que Bea eligió se guarda, y se ve que no lo ha parado ella. No sabe quién ni cuándo: el contrato no se lo dice */
let PARO='';
const parado=()=>{$$(`[data-de="${PARO}"]`).forEach(b=>{b.classList.add('paro');$('small',b).textContent=b.getAttribute('aria-pressed')==='true'?'Parado por la empresa. Tú se lo dejas':'Parado por la empresa. Tú no se lo dejas'})};
function para(){PARO='plane';parado();$('.con h2').textContent='Tu agente no entra en Plane';$('.con .lin').textContent='La empresa lo ha parado para los agentes de todos. Tú sigues entrando, y lo que le dejabas vuelve solo cuando lo active.';$('[data-parado]').hidden=false;
const li=$$('.hoy li')[1],a=$('a',li),d=document.createElement('div');d.className='hh';d.innerHTML=a.innerHTML+'<button class="btn o" data-descarta>Descartarla</button>';$('small',d).textContent='Está en Plane: ahora no puedes aceptarla. Caduca mañana a las 9:40';li.replaceChildren(d)}
document.addEventListener('click',e=>{const q=s=>e.target.closest(s);let x;
if(x=q('[data-modo]')){document.documentElement.dataset.mode=x.dataset.modo;try{localStorage.modo=x.dataset.modo}catch{}lab()}
if(q('[data-inis]')){const on=!B.classList.contains('solo-bea');solo(on);send('El equipo verá tus iniciales, y tu foto se borra.','Tu foto ya no está. El equipo ve tus iniciales.',()=>solo(!on),'Se queda tu foto.')}
if(q('[data-deja]')){const y=q('[data-deja]'),on=y.getAttribute('aria-pressed')!=='true';y.setAttribute('aria-pressed',on);if(y.dataset.de===PARO)return parado(),luego(on?'Guardado: podrá en cuanto la empresa active Plane.':'Guardado: no podrá, tampoco cuando la empresa active Plane.',()=>{y.setAttribute('aria-pressed',!on);parado();hush()});luego(on?`Tu agente ya puede: ${y.dataset.deja[0].toLowerCase()+y.dataset.deja.slice(1)}.`:`Tu agente ya no puede: ${y.dataset.deja[0].toLowerCase()+y.dataset.deja.slice(1)}.`,()=>{y.setAttribute('aria-pressed',!on);hush()})}
if(x=q('[data-descarta]')){if(twice(e))return;const d=x.closest('.hh'),t=$('small',d),era1=t.textContent;x.hidden=true;d.classList.add('fuera');t.textContent='Descartada';rest();send('Descartas pasar esa tarea al lunes…','Descartada. En Plane no ha cambiado nada.',()=>{x.hidden=false;d.classList.remove('fuera');t.textContent=era1},'Sigue esperando.')}
if(q('[data-corta]')){if(wait)wait.end();hush();corta.classList.add('seguro');corta.innerHTML='<p>¿Lo cortas? Deja de entrar ahora mismo, y esto no se deshace: tendrás que conectarlo otra vez.</p><div class="do"><button class="btn p" data-si>Sí, cortarlo</button><button class="btn o" data-no>Dejarlo</button></div>';$('[data-si]').focus()}
if(q('[data-no]')){corta.classList.remove('seguro');corta.innerHTML=era;$('[data-corta]').focus()}
if(q('[data-si]')&&!twice(e)){corte(true);luego('Tu agente ya no entra en OikSys.');scrollTo({top:0,behavior:soft()})}
setTimeout(modo)});
if(h==='sin-agente')corte(true);if(h==='iniciales')solo(true);if(h==='cortar')$('[data-corta]').click();if(h==='plane-parado')para();
addEventListener('hashchange',()=>{if(/^(sin-agente|iniciales|cortar|plane-parado)?$/.test(location.hash.slice(1)))location.reload()});
