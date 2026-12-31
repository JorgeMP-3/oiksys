/* 2. Bea hace la suya a partir de la de Nora. La de Nora no se toca */
const P=$('.par2'),mia=$('#mia'),ta=$('.hueco textarea');mira('bea');
const pon=x=>P.classList.toggle('con-mia',x);
mia.onclick=e=>{if(twice(e))return;if(!ta.value.trim())return ta.focus();mia.textContent='Tu agente la está haciendo…';mia.disabled=true;rest();setTimeout(()=>{pon(true);mia.textContent='Hacer la mía';mia.disabled=false;say('La tuya está hecha. La de Nora no ha cambiado.')},matchMedia('(prefers-reduced-motion:reduce)').matches?0:1400)};
$('#borra').onclick=e=>{if(twice(e))return;pon(false);rest();send('Se borra la tuya…','La tuya se ha borrado. La de Nora sigue ahí.',()=>pon(true),'La tuya sigue ahí.')};
if(location.hash==='#la-mia')pon(true);
