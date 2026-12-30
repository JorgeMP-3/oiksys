/* ---- Aplicaciones */
D.orden=['cartel-reyes','historia-inauguracion','horario-enero'];
const NP=['Ya no te espera ninguna pieza','Una pieza te espera','Dos piezas te esperan','Tres piezas te esperan'],quedan=()=>D.orden.filter(i=>!D.pz[i].versiones[0].decision);
new MutationObserver(()=>{const l=quedan();$('#k-n').textContent=NP[l.length];$('.k-nora').hidden=!l.length;const b=$('.k-dice .do');b.hidden=!l.length;if(l.length){$('button',b).dataset.big=l[0];$('button',b).firstChild.textContent=l.length>1?'Verlas en grande ':'Verla en grande '}}).observe($('.k-tres'),{subtree:true,attributes:true,attributeFilter:['hidden']});
addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target===B&&!V.open&&!F.open&&!$('.pop:popover-open'))$('.k-dice [data-go1]')?.click()});
document.addEventListener('click',e=>{const x=e.target.closest('[data-publica]');if(!x||twice(e))return;const c=x.closest('[data-entrega]');c.hidden=true;rest();send('El equipo tendrá Medidas en Aplicaciones…','El equipo ya tiene Medidas.',()=>c.hidden=false,'Medidas sigue sin publicar.')});
/* retirarla: dice a quién se le quita, y se deshace */
document.addEventListener('click',e=>{const x=e.target.closest('[data-retira]');if(!x||twice(e))return;const c=x.closest('[data-tiradas]');c.hidden=true;rest();send('Tiradas deja de estar para los cuatro. No se borra.','Nadie tiene ya Tiradas. Se puede volver a dar.',()=>c.hidden=false,'Los cuatro seguís teniendo Tiradas.')});
alCambiar.push(()=>avisa(quien==='bea'?'Falta construir: decir quién hizo cada una.':''));mira(quien);{const h=location.hash.slice(1);if(h==='sin-conectar'){B.classList.add('sin-plane');D.cosas=D.cosas.filter(c=>!/^Tarea /.test(c[1]))}if(h==='m-cara'||h==='cara')$('#yo').showPopover()}
