/* ---- el primer día. Quien mira no es Bea: lo que hizo Bea se dice con su nombre */
{const p=$('.pd');if(p)p.classList.add('ini');
D.per.bea0=D.per.bea;for(const z of Object.values(D.pz))for(const v of z.versiones){if(v.quien==='bea')v.quien='bea0';if(v.decision?.quien==='bea')v.decision.quien='bea0'}
D.cosas=D.cosas.map(c=>c[1].includes('Espera que lo apruebes')?[c[0],'Obrador Lumbre. Es para mañana',...c.slice(2)]:c);
/* abrir una pieza que aún espera a otra persona: se mira, no se aprueba */
act=function(l){return l.versiones[0].decision?LINK:`<p>La tiene que aprobar otra persona.</p>${LINK}`};
/* un dato encontrado abre la página de su cliente, ya en su sitio */
F.addEventListener('click',e=>{const a=e.target.closest('a[data-t*="#s="]');if(a)e.stopImmediatePropagation()},true);
/* la foto: se ve enseguida en todos los sitios donde sales */
document.addEventListener('change',e=>{const f=e.target.matches?.('[data-foto]')&&e.target.files[0];if(!f)return;const u=URL.createObjectURL(f),me=$$('.fc').filter(x=>x.children.length===1&&x.textContent==='NV'),b=e.target.closest('.row')&&$('b',e.target.closest('.row')),t=b?.textContent;
me.forEach(x=>x.insertAdjacentHTML('beforeend',`<img alt="Tu foto" src="${u}">`));if(b)b.textContent='Cambia tu foto';say('Así te ve el equipo desde ahora.',()=>{me.forEach(x=>$('img',x)?.remove());if(b)b.textContent=t;hush()});e.target.value=''})
/* buscar y no encontrar: dónde se ha mirado, y a quién se le puede preguntar. Una pregunta es siempre sobre un cliente */
const nada=()=>{const n=$('.no',FL);if(!n)return;const q=esc(FI.value.trim()),cl=[['lumbre','Obrador Lumbre'],['papel','Librería Papel de Río'],['brizal','Cocinas Brizal'],['timon','Autoescuela Timón']];
const w=q.replace(/"/g,''),v=$('.vacio');n.outerHTML=`<li class="no na1"><b>Nada sobre «${q}»</b><span>${v?'Buscado en la oficina y en las aplicaciones. Aún no tienes clientes.':'Buscado en la oficina, en tus cuatro clientes, sus piezas, sus citas y lo que sabemos de ellos, y en las aplicaciones.'}</span></li>`+(`<li class="na2">Pregúntaselo al equipo, o escríbelo si lo sabes.${v?'':' ¿Es de la oficina o de un cliente?'}</li><li class="na3"><a class="na0" href="oficina.html#q=${encodeURIComponent(FI.value.trim())}"><span class="lg" style="--s:44px">${pic('c-tejado')}</span><span>Es de la oficina<small>Vacaciones, impresora, furgoneta, llaves</small></span></a>${(v?[]:cl).map(c=>`<button data-say="Aquí se abre tu pregunta sobre ${c[1]}, con «${w}» ya puesto."><span class="lg" style="--s:44px">${pic('l-'+c[0])}</span>${c[1]}</button>`).join('')}</li><li class="na4">${fc('marta',36)}<span>Si te falta un cliente o una aplicación, díselo a Marta Roble.</span></li>`)};
FI.addEventListener('input',nada);const f0=find;find=function(){f0();nada()};if(F.open)nada()}
