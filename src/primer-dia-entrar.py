"""entrar.html: signing in every day. Pages of Authentik (company-login and company-face) with the look of the door and of cuenta.html. python3 primer-dia-entrar.py
It asks what the real one asks, and in its order: the face, or the mail and the password; then the six digits. Only what its CSS, its titles and its texts can do: no script, and so no key shown on the button of the face, because Authentik leaves the cursor in the mail."""
import importlib
import sys
sys.dont_write_bytecode = True
import pc
cu = importlib.import_module("primer-dia-cuenta")
pd, step, to = cu.pd, cu.step, cu.to

face = f'<button class="btn p" data-to="cara">{pc.ico("cara")}Entrar con la cara o la huella</button>'
form = '''<p class="sep"><span>o con tu contraseña</span></p><form id="fe" novalidate><label>Correo<input type="email" id="e1" autocomplete="off"></label><label>Contraseña<input type="password" id="e2" autocomplete="off"></label><p class="err" role="alert" hidden></p><button class="btn o">Seguir</button></form>
<p class="peq">¿Has perdido la contraseña o el móvil? Díselo a quien administra.</p>'''
body = f'''<div class="puerta"><main class="fondo on-blue">{cu.BRAND.replace(' href="index.html"', "").replace("<a ", "<span ").replace("</a>", "</span>")}
<div class="lema suyo"><h1 class="big">Todo tu trabajo, bajo un mismo techo.</h1></div></main>
<div class="lado">
{step("inicio", "Entra en Agencia Tejado", "", face).replace("</section>", form + "</section>")}
{step("cara", "Mira tu aparato", '<p>Te pide la cara, la huella o el&nbsp;PIN.</p>', to("inicio", "Usar contraseña y códigos", "o"))}
{step("no", "No se ha podido", '<p>Vuelve a intentarlo o usa contraseña y códigos.</p>', to("cara", "Volver a intentarlo") + to("inicio", "Usar contraseña y códigos", "o"))}
{step("codigo", "Las 6 cifras de tu móvil", '<form id="fk" novalidate><p>Escribe el código que ves en tu aplicación. Cada código vale una sola vez: si acabas de usar ese, espera a que salga el siguiente.</p><label>Código de 6 cifras<input id="c6" inputmode="numeric" maxlength="6" autocomplete="off"></label><p class="err" role="alert" hidden></p></form>', '<button class="btn p" form="fk">Entrar</button>' + to("inicio", "Volver al portal", "o"))}
</div></div>
<div class="so" hidden><p class="deq">Esta ventana la pone el ordenador. Cada uno tiene la suya.</p><div role="dialog" aria-label="Ventana del ordenador">{pc.ico("cara")}<b>¿Entrar con tu llave?</b><p>agenciatejado.example<br>nuria@agenciatejado.example</p><p>Mira a la cámara, pon el dedo o escribe tu PIN.</p><div><button data-to="no">Cancelar</button><button data-in>Continuar</button></div></div></div>{cu.TOAST}'''
CSS = '''
.paso .btn .ic{width:26px;height:26px;margin:-3px 0 -3px -4px}.paso .sep{display:flex;align-items:center;gap:14px;margin:26px 0 20px;font-size:16px;color:var(--ink2)}.paso .sep::before,.paso .sep::after{content:"";flex:1;height:1px;background:var(--line)}.paso[data-p=inicio] .do{display:grid}.paso #fe .btn{margin-top:4px}.paso #fe~.peq{margin-top:26px}.paso #fk p{font-size:18px;line-height:1.42;margin-bottom:20px}.paso .err{margin:-4px 0 16px}.paso[data-p=cara]{align-self:start}.paso[data-p=cara]>.lg{display:none}
@media (max-height:830px) and (min-width:1000px){.paso .sep{margin:16px 0 12px}.paso label{margin-bottom:12px}.paso input{height:46px}.paso #fe~.peq{margin-top:14px}}
@media (min-width:2200px) and (min-height:900px){.paso .btn .ic{width:40px;height:40px;margin:-6px 4px -6px -6px}.paso .sep{font-size:22px;margin:40px 0 32px;gap:22px}.paso #fk p{font-size:27px;margin-bottom:32px}.paso #fe~.peq{margin-top:36px;max-width:none}.paso .err{font-size:22px}}
@media (max-width:820px){.paso #fe .btn{width:100%}}
'''
JS = cu.MODE + '''const W=$('.so');
const bad=(f,m)=>{const p=$('.err',f);p.hidden=!m;p.textContent=m||''},no='El correo o la contraseña no son esos. Prueba otra vez.';
function go(p,push){const mal=p==='mal';if(mal||!$(`.paso[data-p="${p}"]`))p='inicio';$$('.paso').forEach(x=>x.hidden=x.dataset.p!==p);W.hidden=p!=='cara';if(mal){$('#e1').value='nuria@agenciatejado.example';bad($('#fe'),no)}if(push)history.pushState(null,'','#'+p)}
document.addEventListener('click',e=>{const x=e.target.closest('[data-to]');if(x)go(x.dataset.to,1);if(e.target.closest('[data-in]'))location.href='index.html'});
$('#fe').onsubmit=e=>{e.preventDefault();if(!$('#e1').value||!$('#e2').value){bad(e.target,$('#e1').value?'Falta la contraseña.':'Falta el correo.');return $($('#e1').value?'#e2':'#e1').focus()}bad(e.target);go('codigo',1);$('#c6').focus()};
$('#fk').onsubmit=e=>{e.preventDefault();if(!/^\\d{6}$/.test($('#c6').value)){bad(e.target,'Son 6 cifras. Cambian cada medio minuto.');return $('#c6').focus()}location.href='index.html'};
const at=()=>go(location.hash.slice(1)||'inicio');addEventListener('popstate',at);addEventListener('hashchange',at);at();
addEventListener('keydown',e=>{if(e.key==='Escape'&&!W.hidden)go('no',1)});'''

if __name__ == "__main__":
    pc.page("entrar.html", "Entrar · OikSys", body + f"<script>{JS}</script>", extra=pd.CSS + cu.PCSS + CSS)
    print("ok")
