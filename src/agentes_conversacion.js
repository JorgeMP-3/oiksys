const TURNO={'te-toca':'<b>Te toca a ti.</b> Luis ha contestado hace 6 minutos','le-toca':'<b>Le toca a Luis.</b> Se lo has enviado ahora mismo',sale:'<b>Se le envía a Luis dentro de un momento</b>',guardar:'<b>Te toca a ti.</b> Luis lo ha visto'};
/* nothing has left until the six seconds are over: `sale` is what is only true from then on */
function luego(a,b,back,again,sale){send(a,b,back,again);const w=wait,f=w.end;clearTimeout(w.t);w.end=()=>{f();sale()};w.t=setTimeout(w.end,6000)}
const CH=$('.charla[data-turno]'),NF=$('.fact.nuevo');
function turno(t){CH.dataset.turno=t;$('.tu',CH).innerHTML=TURNO[t]||'';NF.hidden=t!=='guardada'}
if(ini){/* in Inicio only one moment of the same conversation is there at a time */
 row('guardar').remove();N[7]='siete';if(location.hash==='#guardar'){row('charla').remove();$('.rows.now').prepend(R0.find(r=>r.dataset.id==='guardar'))}count();
 show({'#guardar':'guardar','#visto':'horno'}[location.hash]||'charla');
 addEventListener('hashchange',()=>location.reload());
 $$('.hilo .contesta').forEach(f=>f.addEventListener('submit',e=>{e.preventDefault();const i=$('input',f);if(!i.value.trim())return i.focus();solve(cur,'Se le envía a Nora…','Nora ya lo tiene. Ahora le toca a ella.','No se le ha enviado a Nora.')}));
}else{
 const sc=$('.know .sc');turno('te-toca');const abre=()=>{const h=location.hash.slice(1);if(TURNO[h]||h==='guardada')turno(h)};abre();addEventListener('hashchange',abre);
 const firma=t=>$('.src',NF).lastChild.textContent=t;const deja=a=>{if(!a)return;a.contentEditable='false';a.closest('section').querySelector('[data-c=edita]').textContent='Cambiarla'};
 document.addEventListener('click',e=>{const x=e.target.closest('[data-c]');if(!x)return;if(twice(e))return;const c=x.dataset.c,box=x.closest('.caja'),a=box&&$('.ans',box);
  if(c==='edita'){const on=a.contentEditable!=='true';if(on){a.dataset.was=a.textContent;a.contentEditable='true';a.focus();getSelection().selectAllChildren(a);x.textContent='Dejar la del agente'}else{a.textContent=a.dataset.was;deja(a)}return}
  rest();if(c==='cierra')return turno('guardar');if(c==='envia'){$('.tras q',CH).textContent=a.textContent;deja(a);turno('le-toca');$('.tu',CH).innerHTML=TURNO.sale;luego('Se le envía a Luis…','Luis ya lo tiene. Ahora le toca a él.',()=>turno('te-toca'),'No se le ha enviado a Luis.',()=>turno('le-toca'))}
  if(c==='guarda'){$('p',NF).textContent=a.textContent;deja(a);turno('guardada');firma('Se guarda dentro de un momento');sc.scrollTo({top:0,behavior:soft()});luego('Se guarda en Obrador Lumbre…','Guardado. Lo leen las cuatro personas que llevan este cliente, y sus agentes.',()=>turno('guardar'),'No se ha guardado.',()=>firma('Lo has confirmado ahora mismo'))}
  const s=x.closest('[data-corta]');if(c==='visto'){s.hidden=true;send('Se le dice a Nora que lo has visto…','Nora sabe que lo has visto. No tiene que contestar.',()=>s.hidden=false,'Nora sigue esperando.')}
  if(c==='contesta'){const d=$('.do',s);d.outerHTML='<form class="contesta"><input placeholder="Contéstale" aria-label="Contestar a Nora" autocomplete="off"><button class="btn o">Enviar</button></form>';$('input',s).focus()}});
 document.addEventListener('submit',e=>{const f=e.target.closest('.charla .contesta');if(!f)return;e.preventDefault();const i=$('input',f),v=i.value.trim();if(!v)return i.focus();const s=f.closest('.charla'),q=s===CH?'Luis':'Nora';i.value='';if(s===CH){const o=$('ol',CH),li=$('.tras',CH).cloneNode(true);$('q',li).textContent=v;$('i',li)?.remove();o.append(li);const fue=$('.tu',CH).innerHTML;$('.tu',CH).innerHTML=TURNO.sale;luego('Se le envía a Luis…','Luis ya lo tiene.',()=>{li.remove();$('.tu',CH).innerHTML=fue;i.value=v},'No se le ha enviado a Luis.',()=>turno('le-toca'))}else{s.hidden=true;send(`Se le envía a ${q}…`,`${q} ya lo tiene. Ahora le toca a ${q==='Nora'?'ella':'él'}.`,()=>s.hidden=false,`No se le ha enviado a ${q}.`)}});
}
