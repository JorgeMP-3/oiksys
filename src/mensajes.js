/* tus últimos mensajes con ellos. Llegan un momento después que la página, a un sitio que ya estaba guardado: no se mueve nada.
   #ya: ya han llegado · #esperando: todavía no · #ninguno: no hay · #sin-conectar: sin correo ni canales, no está · #cinco: la lista abierta, solo donde la página no enseña ya los cinco */
{const h=location.hash.slice(1),B=document.body,pon=x=>{B.dataset.mj=x};
pon({ya:'ya',esperando:'va',ninguno:'no','sin-conectar':'sin',cinco:'ya'}[h]||'va');if(!h)setTimeout(()=>pon('llega'),1100);
if(h==='cinco')document.fonts.ready.then(()=>{if([...document.querySelectorAll('[popovertarget=cinco]')].some(e=>e.checkVisibility()))$('#cinco').showPopover()});
document.addEventListener('click',e=>{if(e.target.closest('#cinco a'))$('#cinco').hidePopover()},true)}
