/* ---- lo de fuera: se abre donde está, y se quita con «Hecho» */
N.push('siete','ocho','nueve','diez');count();
document.addEventListener('click',e=>{const q=s=>e.target.closest(s);let x;
if(q('[data-hecho]')){if(twice(e))return;const id=cur;away(id);say('Quitado de tu lista. En el programa no cambia nada.',()=>{home(id);hush()});clearTimeout(tt);tt=setTimeout(hush,6000)}
/* leída: se queda hasta que se vuelve a abrir Inicio, para que la lista no se mueva bajo la mano */
if(x=q('.row.resp'))x.classList.add('leida')});
if(cur==='respuesta')row('respuesta').classList.add('leida');
