/* ---- empresa: el nombre, el logotipo y cómo llamáis a los clientes; al lado, cómo queda, mientras se escribe */
const PAL=[['cliente','clientes','m'],['paciente','pacientes','m'],['alumno','alumnos','m'],['socio','socios','m'],['obra','obras','f'],['expediente','expedientes','m']];
const LOGOS=['c-tejado','c-tejado-2'],EMP={ya:{n:'Agencia Tejado',l:0,w:PAL[0]},va:null,antes:null,ult:'El 12 de octubre pusiste el nombre y el logotipo.',otra:false};
const mayu=s=>s&&s[0].toLocaleUpperCase('es')+s.slice(1),junto=l=>l.length<2?l.join(''):l.slice(0,-1).join(', ')+' y '+l.at(-1);
const varios=w=>/[aeiouáéó]$/.test(w)?w+'s':/z$/.test(w)?w.slice(0,-1)+'ces':/[íú]$/.test(w)?w+'es':/ión$/.test(w)?w.slice(0,-2)+'ones':w?w+'es':'';
const muda=()=>{const{ya,va}=EMP;return[[va.n.trim()!==ya.n,'el nombre'],[va.l!==ya.l,'el logotipo'],[va.w.join()!==ya.w.join(),'la palabra']].filter(x=>x[0]).map(x=>x[1])};
const logoE=i=>{const v=VB(LOGOS[i]);return`<span class="elogo${i?' claro':''}" style="--r:${(v[2]/v[3]).toFixed(3)}">${pic(LOGOS[i])}</span>`};
const barraE=m=>`<div class="ebar" style="color-scheme:${m}"><span class="brand">${pic('marca')}<span><b>OikSys</b><i data-en></i></span></span><span class="en1"><b>Inicio</b><b data-ew></b><b>Aplicaciones</b></span></div>`;
function empresa(){const S=$('[data-scr=empresa]');if(!S.firstChild){EMP.va={...EMP.ya};S.innerHTML=`<aside class="gente emp"><div class="bar2"><h1 class="h2">Empresa</h1></div>
<form class="datos"><label>Nombre<input id="en" maxlength="60" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="done"></label><p class="mal" role="alert" hidden>Escribe el nombre de la empresa.</p>
<div class="lo1"><span class="tit">Logotipo</span><div class="marcos"><span style="color-scheme:light"></span><span style="color-scheme:dark"></span></div><button type="button" class="btn o" data-logo>Cambiar el logotipo</button><small></small></div>
<fieldset><legend>¿Cómo llamáis a los clientes?</legend><div class="pal">${PAL.map((w,i)=>`<button type="button" data-w="${i}">${mayu(w[1])}</button>`).join('')}<button type="button" data-w="otra">Otra palabra</button></div>
<div class="otra" hidden><label>Uno<input id="e1" maxlength="40" autocomplete="off" autocapitalize="off" spellcheck="false"></label><label>Varios<input id="e2" maxlength="40" autocomplete="off" autocapitalize="off" spellcheck="false"></label><div class="pal"><button type="button" data-ge="m"></button><button type="button" data-ge="f"></button></div></div></fieldset></form><div class="epie"></div></aside>
<main class="abre emv"><h2 class="big">Así se ve <span data-en></span></h2><div class="emg">
<figure class="e1"><figcaption>Cuando entra alguien nuevo</figcaption><div class="pta" aria-hidden="true"><div class="pz"><span class="brand">${pic('marca')}<span><b>OikSys</b><i data-en></i></span></span><p class="big">Nuria, ya tienes sitio en <span data-en></span></p><p class="pq"><i>MR</i><span>Te ha invitado Marta Roble<small>Hoy a las 10:05</small></span></p></div><div class="pd"><span class="hueco"></span><p class="big">Entra sin contraseña</p><p>Tu ordenador te pedirá lo mismo que cuando lo enciendes.</p><span class="btn p">Abrir mi cuenta</span></div></div></figure>
<figure class="e2"><figcaption>Arriba, en todas las páginas</figcaption>${barraE('light')}${barraE('dark')}</figure>
<figure class="e3"><figcaption>En el correo de una invitación</figcaption><div class="ecar">${ic('correo')}<span><b>Marta Roble, de <span data-en></span></b><span>Nuria, ya puedes entrar en <span data-en></span></span></span><time>10:05</time></div></figure>
<figure class="e4"><figcaption>Donde sale la palabra</figcaption><ul></ul></figure></div></main>`;
$('#en',S).value=EMP.va.n;
const f=$('.datos',S);f.addEventListener('submit',e=>{e.preventDefault();e.stopPropagation();document.activeElement.blur()});
f.addEventListener('input',e=>{const{va}=EMP,v=e.target.value;if(e.target.id==='en')va.n=v;else{const u=v.toLocaleLowerCase('es');if(e.target.id==='e1'){va.w=[u,varios(u.trim()),/(a|ión|dad)$/.test(u.trim())?'f':'m'];$('#e2').value=va.w[1]}else va.w=[va.w[0],u,va.w[2]]}pintaE()});
S.addEventListener('click',e=>{const q=s=>e.target.closest(s);let x;const{va}=EMP;
if(q('[data-logo]')){va.l=va.l?0:1;pintaE();return say('Aquí eliges la imagen de tu ordenador. Esta es de muestra.')}
if(x=q('[data-w]')){EMP.otra=x.dataset.w==='otra';if(!EMP.otra)va.w=PAL[x.dataset.w];pintaE();if(EMP.otra){$('#e1').value=va.w[0];$('#e2').value=va.w[1];$('#e1').select();$('.otra',S).scrollIntoView({block:'nearest'})}return}
if(x=q('[data-ge]')){va.w=[va.w[0],va.w[1],x.dataset.ge];return pintaE()}
if(q('[data-ed]')){descarta();return $('#en').focus({preventScroll:true})}
if(q('[data-eg]')){if(twice(e))return;if(!va.n.trim())return $('#en').focus();const que=muda(),old=EMP.ya,ult=EMP.ult,antes=EMP.antes;EMP.antes=old;EMP.ya={...va,n:va.n.trim().replace(/\s+/g,' ')};EMP.ult=`Ahora mismo cambiaste ${junto(que)}.`;apunta(`Cambiaste <b>${junto(que)}</b> de la empresa`,'e:','empresa');descarta();rest();return hecho('Guardado. Ya lo ve todo el equipo en la próxima página que abra.',()=>{EMP.ya=old;EMP.ult=ult;EMP.antes=antes;borra();hush();descarta()})}
if(q('[data-ev]')){if(twice(e))return;const a=EMP.ya,ult=EMP.ult,b=EMP.antes;EMP.ya=b;EMP.antes=a;EMP.ult='Ahora mismo volviste a como estaba.';descarta();rest();return hecho('La empresa vuelve a estar como antes.',()=>{EMP.ya=a;EMP.antes=b;EMP.ult=ult;hush();descarta()})}})}
pintaE()}
function descarta(){EMP.va={...EMP.ya};EMP.otra=!PAL.some(p=>p.join()===EMP.ya.w.join());$('#en').value=EMP.va.n;pintaE()}
function pintaE(){const S=$('[data-scr=empresa]'),{va,ya}=EMP,n=va.n.trim().replace(/\s+/g,' ')||'…',[u,v,g]=va.w[0].trim()&&va.w[1].trim()?va.w.map(x=>x.trim()):ya.w,f=g==='f',que=muda();
$$('[data-en]',S).forEach(x=>x.textContent=n);$$('[data-ew]',S).forEach(x=>x.textContent=mayu(v));S.dataset.largo=n.length>34?'mucho':n.length>18?'algo':'';
$('.mal',S).hidden=!!va.n.trim();$('#en').setAttribute('aria-invalid',!va.n.trim());
$$('.marcos>span',S).forEach(x=>x.innerHTML=logoE(va.l));$('.hueco',S).innerHTML=logoE(va.l);$('.lo1 small',S).textContent=va.l?'En oscuro lleva un fondo blanco, porque si no sus letras no se verían.':'PNG, JPG, SVG o WebP.';
$$('.pal [data-w]',S).forEach(b=>b.setAttribute('aria-pressed',b.dataset.w==='otra'?EMP.otra:!EMP.otra&&PAL[b.dataset.w].join()===va.w.join()));$('.otra',S).hidden=!EMP.otra;
$$('[data-ge]',S).forEach(b=>{b.setAttribute('aria-pressed',b.dataset.ge===va.w[2]);b.textContent=(b.dataset.ge==='f'?'las ':'los ')+(va.w[1].trim()||'…')});
$('.e4 ul',S).innerHTML=[`${f?'Nueva':'Nuevo'} <b>${esc(u)}</b>`,`${f?'Todas las':'Todos los'} <b>${esc(v)}</b>`,`¿De qué <b>${esc(u)}</b> es?`,`${f?'Ninguna':'Ningún'} <b>${esc(u)}</b> se llama así.`].map(t=>`<li><span>${t}</span></li>`).join('');
$('.epie',S).toggleAttribute('data-hay',!!que.length);$('.epie',S).innerHTML=que.length?`<p role="status">Sin guardar: ${junto(que)}.</p><div class="do"><button class="btn p" data-eg>Guardar</button><button class="btn o" data-ed>Descartar</button></div>`:`<p>${EMP.ult}</p>${EMP.antes?'<button class="camb1" data-ev>Volver a como estaba</button>':''}`;
/* lo guardado, en la barra de verdad */
$('.adm>.hd .brand i').textContent=ya.n;const c=$('.adm>.hd nav a[href*=clientes]');if(c)c.textContent=mayu(ya.w[1])}
