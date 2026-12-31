const A=$('.ayu'),Y=$('.y-abre'),CU=$('.y-cuenta'),Q=$('.y-lista .ask1 input');
const sin=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const ATRAS='<a class="y-atras" href="#guias"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-atras"/></svg>Ayuda</a>';
function guia(g){return `${ATRAS}<h2 class="big">${g.t}</h2><p>${g.a}.</p><ol${g.puntos?' class="pts"':''}>${g.p.map((x,i)=>{const m=g.m&&g.m[i];return `<li${m?' class="con-m"':''}>${m?`<i class="y-m">${m}</i>`:''}<span>${x}</span></li>`}).join('')}</ol>${g.abre?`<a class="btn p" href="${{'Abrir Inicio':'index.html','Abrir Aplicaciones':'aplicaciones.html','Abrir Mi perfil':'perfil.html','Abrir Tu agente':'perfil.html#agente','Abrir Clientes':'clientes.html','Abrir Administración':'administracion.html'}[g.abre]||'#'}">${g.abre}</a>`:''}`}
function problema(p){const n=p.m.length-1,suyo=p.m[n][0]!=='bea',ya=p.g==='Resueltos';return `${ATRAS}<h2 class="big">${p.t}</h2><ul class="y-dicho">${p.m.map(([q,c,x,cap],i)=>`<li${i===n&&suyo&&!ya?' class="nuevo"':''}>${CA[q]}<div><b>${q==='bea'?'Tú':NO[q]} <small>${c}</small></b><p>${x}</p>${cap?'<i class="y-cap" role="img" aria-label="La captura que enviaste"></i>':''}</div></li>`).join('')}</ul><div class="do">${ya?'<button class="btn o" data-otra>Volver a abrir</button>':suyo?'<button class="btn p" data-ya>Está resuelto</button><button class="btn o" data-sigue>Sigue pasando</button>':'<button class="btn o" data-sigue>Añadir algo</button>'}</div><p class="y-de">${p.de}</p>`}
/* se busca en el título, en lo que dice debajo, en los pasos y en otras palabras con que se busca */
function filtra(){const w=sin(Q.value).split(/\s+/).filter(Boolean),da=g=>{const t=sin([g.t,g.a,...g.p,g.tb].join(' '));return w.every(x=>t.includes(x))};let hay=0;$$('.y-gs section[data-g]').forEach(s=>{let n=0;$$('.y-g',s).forEach(a=>{const g=GU.find(x=>x.id===a.dataset.id),si=da(g);a.parentElement.hidden=!si;n+=si});if(s.dataset.g==='admin'&&!A.dataset.admin)n=0;s.hidden=!n;hay+=n});$('.y-nada').hidden=!!hay;$('[data-v=guias] .y-gs').hidden=!hay}
let vio='';
function ruta(h){
 if(h==='contar'){CU.open||CU.showModal();h=vio||'guias'}
 if(h==='administra')A.dataset.admin=1;if(h==='nada'){Q.value='plotter';h='guias'}
 const p=PR.find(x=>x.id===h),g=GU.find(x=>x.id===h),v=p||h==='problemas'?'problemas':'guias';
 if(g&&g.g==='admin')A.dataset.admin=1;
 $$('[data-v]').forEach(e=>{if(e.tagName==='A')e.dataset.v===v?e.setAttribute('aria-current','page'):e.removeAttribute('aria-current');else e.hidden=e.dataset.v!==v});
 $$('.y-g').forEach(a=>a.dataset.id===h?a.setAttribute('aria-current','true'):a.removeAttribute('aria-current'));
 Y.hidden=!(p||g);A.classList.toggle('con',!!(p||g));if(p||g){Y.innerHTML=p?problema(p):guia(g);Y.scrollTop=0;if(p)$('.y-atras',Y).href='#problemas';if(vio&&vio!==h)Y.focus({preventScroll:true})}
 if(innerWidth<=820)scrollTo(0,0);filtra();vio=h}
Q.oninput=filtra;
addEventListener('hashchange',()=>ruta(location.hash.slice(1)||'guias'));
/* se cierra igual que se abrió: otra vez, o con Esc */
A.addEventListener('click',e=>{const a=e.target.closest('.y-g[aria-current]');if(a){e.preventDefault();location.hash=PR.some(x=>x.id===a.dataset.id)?'problemas':'guias'}});
addEventListener('keydown',e=>{if(e.key==='Escape'&&!CU.open&&A.classList.contains('con')&&!e.target.closest('input,textarea')){const k=$('.y-g[aria-current]'),i=k.dataset.id;location.hash=PR.some(x=>x.id===i)?'problemas':'guias';setTimeout(()=>$(`.y-g[data-id=${i}]`)?.focus(),0)}});
B.addEventListener('click',e=>{const t=e.target;
 if(t.closest('[data-contar]')){CU.showModal();$('[name=t]',CU).value=Q.value&&!$('.y-nada').hidden?Q.value:'';$('[name=t]',CU).focus()}
 if(t.closest('[data-deja]')||t===CU)CU.close();
 if(t.closest('[data-cap]'))say('Aquí eliges una imagen de tu ordenador, y se ve antes de enviarla.');
 if(t.closest('[data-ya]'))say('Resuelto. Marta lo ve también.',()=>say('Sigue abierto.'));
 if(t.closest('[data-sigue]'))say('Aquí escribes lo que falta, y le llega a Marta.');
 if(t.closest('[data-otra]'))say('Aquí dices por qué se abre otra vez.')});
$('form',CU).onsubmit=e=>{e.preventDefault();const i=$('[name=t]',CU),m=$('.y-mal',CU);m.hidden=!!i.value.trim();if(!i.value.trim())return i.focus();CU.close();e.target.reset();say('Contado. Cuando te contesten, lo verás aquí y en Inicio.')};
$('[data-ven]').textContent=innerWidth+' × '+innerHeight;
ruta(location.hash.slice(1)||'guias');
