/* quién mira: Bea, o Marta, que administra. Se cambia en la barra negra de la muestra */
let quien=/^(marta|nuevo|archivados|m-)/.test(location.hash.slice(1))||new URLSearchParams(location.search).get('ve')==='marta'?'marta':'bea';const alCambiar=[];
function mira(p){quien=p;B.classList.toggle('as-marta',p==='marta');$$('.me .fc,#yo .fc,.tabs .fc').forEach(f=>{const s=parseInt(f.style.getPropertyValue('--s'));f.outerHTML=fc(p,s)});$('[data-yo=nombre]').textContent=D.per[p].nombre;VERB.textContent=p==='marta'?'Verlo como Bea':'Verlo como Marta';alCambiar.forEach(f=>f())}
const VERB=document.createElement('button');VERB.className='k-ver';$('.sample .mode').after(VERB);VERB.onclick=()=>mira(quien==='bea'?'marta':'bea');
for(const[n,s,i]of[['Mi perfil','Tu foto, tu contraseña y tu agente','f-bea'],['Ayuda','Las guías y las novedades','marca'],['Contar un problema','Le llega a Marta','f-marta']])D.cosas.push([n,s,i,'','menu perfil ayuda problema']);
const hoja=(a,b,h,c='')=>`<span class="k-hoja ${c}" style="--h:${h}px"><i>${a}</i><strong>${b}</strong></span>`,cara1=(n,s)=>`<span class="fc" style="--s:${s}px"><i>${n.split(' ').slice(0,2).map(x=>x[0]).join('')}</i></span>`;
const agente=(s,p)=>`<span class="ag" style="--s:${s}px">${pic('agente')}${fc(p,Math.round(s*.52))}</span>`;
const modo=()=>$$('[data-kmodo]').forEach(b=>b.setAttribute('aria-pressed',(b.dataset.kmodo==='dark')===dark()));modo();
document.addEventListener('click',e=>{const m=e.target.closest('[data-kmodo]');if(m){document.documentElement.dataset.mode=m.dataset.kmodo;try{localStorage.modo=m.dataset.kmodo}catch{}lab()}setTimeout(modo)});

/* al cerrar el visor, el aviso y su «Deshacer» siguen a la vista */
V?.addEventListener('close',()=>{if(!V.contains(T))return;const on=T.classList.contains('on');B.append(T);if(on)try{T.showPopover()}catch{}});
/* lo que falta por construir se dice en la barra de la muestra, fuera del dibujo */
const avisa=t=>{$('.sample span').textContent='Muestra. Todo es inventado.'+(t?' '+t:'')};