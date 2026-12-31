/* quién más ve este cliente. Una cara abre la lista de todos, con esa persona señalada: lo último que hizo cada uno aquí. La línea entera abre la lista sin señalar a nadie */
{const H=$('#equipo'),box=$('[data-eq]'),hs=decodeURIComponent(location.hash.slice(1)).split('.'),st=hs.find(x=>EQ.e[x])||'tres',P=EQ.e[st],g=p=>EQ.g[p];
const l=P.length<4?P.map(p=>g(p).c):[g(P[0]).c,g(P[1]).c,`${P.length-2} más`],dice=l.length>1?l.slice(0,-1).join(', ')+' y '+l.at(-1):P.length?g(P[0]).n:'',ven=P.length>1?'También lo ven':'También lo ve';
box.classList.toggle('una',P.length<2);box.classList.toggle('muchas',P.length>4);
box.innerHTML=P.length?`<p class="eq-t">${ven}</p><ul class="eq-g">${P.map(p=>`<li><button data-de="${p}" aria-haspopup="dialog">${g(p).cara}<span>${g(p).c}</span></button></li>`).join('')}</ul><button class="eq-l" data-de aria-haspopup="dialog"><span class="eq-c">${P.slice(0,3).map(p=>g(p).cara).join('')}</span><span><small>${ven}</small><b>${dice}</b></span></button>`
:`<p class="eq-s"><b>Solo lo ves tú</b><small>${EQ.administra} puede dárselo a alguien más.</small></p>`;
$('ul',H).innerHTML=P.map(p=>`<li data-p="${p}" tabindex="-1">${g(p).cara}<span class="q"><b>${g(p).n}</b>${g(p).hizo?`<small>${g(p).hizo}</small>`:''}</span></li>`).join('');
const abre=(b,uno=b.dataset.de,foco=true)=>{$$('li',H).forEach(x=>x.classList.toggle('es',x.dataset.p===uno||P.length===1));try{H.showPopover({source:b})}catch{H.showPopover()}
if(innerWidth>820){const c=$('.id').getBoundingClientRect(),r=b.getBoundingClientRect(),h=H.offsetHeight;H.style.left=c.right+12+'px';H.style.top=Math.max(44,Math.min(r.top-24,innerHeight-h-20))+'px'}else H.style.left=H.style.top='';
const x=uno?$(`li[data-p="${uno}"]`,H):$('li',H);x.scrollIntoView({block:'nearest'});if(foco)(uno?x:H).focus({preventScroll:true})};
box.addEventListener('click',e=>{const b=e.target.closest('[data-de]');if(b)H.matches(':popover-open')?H.hidePopover():abre(b)});
/* para las fotos: #tres.luis, #nueve.lista */
const q=hs.find(x=>EQ.g[x]||x==='lista');if(q&&P.length)document.fonts.ready.then(()=>{const v=$$('[data-de]',box).filter(x=>x.offsetHeight);abre(v.find(x=>x.dataset.de===q)||v[0],q==='lista'?'':q,false)})}
/* preguntar: con lo que se haya escrito en el buscador ya puesto */
document.addEventListener('click',e=>{if(!e.target.closest('[data-pregunta]'))return;const v=$('.busca input').value.trim();say(v?`Aquí se abre la pregunta, con «${v}» ya escrito, y eliges a quién.`:'Aquí se abre la pregunta, y eliges a quién. Su respuesta te sale la primera en Inicio.')});
