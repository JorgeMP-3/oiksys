"""index.html: los dos caminos, para abrirlos y elegir. python3 indice.py (rehace también que-falla.html)"""
import arte
from fallos import CSS, OUT, crop, W
W["movil-light-inicio.png"] = W["a-movil.png"] = W["b-movil.png"] = (780, 1688)

MAS = '''
header h1{max-width:12ch}
.dos{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:56px;padding-top:64px}.cam{display:grid;grid-template-columns:minmax(0,250px) minmax(0,1fr);gap:28px;align-items:start}.cam .crop{border-radius:4px;transition:transform .16s ease-out}.cam>a:hover .crop{transform:translateY(-4px)}
.cam h2{font-size:35px}.cam h2 small{display:block;font:650 17px/1.2 Archivo;letter-spacing:0;color:var(--blue);margin-bottom:10px}.cam p{margin-top:14px;font-size:19px;line-height:1.38}.cam .go{margin-top:20px;display:grid;gap:10px}.cam .go a{justify-content:center}
.pru{margin:24px 0 0;padding:0;list-style:none}.pru li{padding:9px 0;color:var(--ink2);font-size:17px;line-height:1.35}.pru b{color:var(--ink);font-weight:600}
.dif{padding-top:84px}.dif h2{font-size:clamp(30px,4vw,46px)}.dif table{border-collapse:collapse;width:100%;margin-top:26px;font-size:18px}.dif th{text-align:left;font-weight:700;padding:0 20px 12px 0;vertical-align:bottom}.dif td{padding:13px 20px 13px 0;vertical-align:top;line-height:1.34;border-top:1px solid var(--edge)}.dif td:first-child{color:var(--ink2);width:26%}.dif td:nth-child(2),.dif td:nth-child(3){width:37%}
.hoy{display:grid;grid-template-columns:210px minmax(0,1fr);gap:36px;align-items:center;padding-top:90px;padding-bottom:20px}.hoy h2{font-size:clamp(28px,3.600vw,42px)}.hoy p{margin-top:14px;font-size:19px;max-width:46ch}
@media (max-width:1100px){.dos{gap:32px}.cam{grid-template-columns:minmax(0,1fr)}.cam>a{max-width:300px}}
@media (max-width:760px){.dos{grid-template-columns:minmax(0,1fr);gap:64px;padding-top:42px}.cam{gap:22px}.cam>a{max-width:none}.cam>a .crop{aspect-ratio:780/980!important}.cam>a .crop img{top:-8.16%!important}.cam h2{font-size:38px}.dif{padding-top:64px}.dif table{font-size:16px}.dif th,.dif td{padding-right:12px}.hoy{grid-template-columns:minmax(0,1fr);padding-top:64px}.hoy .crop{max-width:220px}}
'''


def camino(l, tag, t, p, img, alt, pru):
    lis = "".join(f"<li>{x}</li>" for x in pru)
    x = l.lower()
    return f'''<section class="cam"><a href="{x}-inicio.html" aria-label="Abrir Inicio, {l}">{crop(img, 0, 80, 780, 1608, alt)}</a><div><h2 class="big"><small>{tag}</small>{t}</h2><p>{p}</p><div class="go"><a href="{x}-inicio.html">Abrir Inicio</a><a class="o" href="{x}-cliente.html">Abrir un cliente</a></div><ul class="pru">{lis}</ul></div></section>'''


F = [
    ("Se parece a", "La portada de un periódico", "WhatsApp"),
    ("Lo primero que ves", "Lo más importante, enorme", "Tus clientes, con lo último de cada uno"),
    ("Si nadie escribe", "Funciona igual", "Se queda vacía"),
    ("Junto a Slack", "Se reparten el trabajo", "Compiten"),
    ("Qué le falta", "Que las aplicaciones manden imagen y persona", "Eso, y un chat propio"),
]
filas = "".join(f"<tr><td>{a}</td><td>{b}</td><td>{c}</td></tr>" for a, b, c in F)
body = f'''<header><div class="w"><h1 class="big">Dos caminos para el portal</h1><p>Eres Bea, llevas cuatro clientes y son las 10:20. Los dos tienen los mismos datos, todos inventados.</p></div></header>
<main class="w"><div class="dos">
{camino("A", "Camino A. El que elegiría", "La portada", "El día se abre con lo más importante, a toda página. Lo demás espera debajo.", "a-movil.png", "Inicio del camino A en el móvil: el cartel de Reyes sobre azul", ["<b>Toca «Más tarde»</b> y sale lo siguiente.", "<b>Envía la respuesta a Luis.</b> La ha preparado tu agente.", "<b>Busca «roscon»,</b> sin acento.", "<b>En Obrador Lumbre,</b> apunta algo que haya que saber."])}
{camino("B", "Camino B", "La conversación", "Todo llega como un mensaje, venga de una persona, de un agente o de un programa.", "b-movil.png", "Inicio del camino B en el móvil: la lista de clientes, como en WhatsApp", ["<b>Toca «Hoy, con tu agente».</b> Ahí está lo que te espera.", "<b>Mira el recuadro de rayas.</b> Es de tu agente y solo lo ves tú.", "<b>En Obrador Lumbre,</b> toca la «i» de arriba: es lo que se sabe del cliente."])}
</div>
<section class="dif"><h2 class="big">En qué se diferencian</h2><table><thead><tr><th></th><th>A · La portada</th><th>B · La conversación</th></tr></thead><tbody>{filas}</tbody></table></section>
<section class="hoy">{crop("movil-light-inicio.png", 0, 0, 780, 1688, "Inicio de hoy, en el móvil")}<div><h2 class="big">Y así es hoy</h2><p>Once filas iguales, sin una imagen ni una cara. Aquí están los diez fallos, cada uno junto a lo que hacen Orca, ClickUp o Linear.</p><div class="go"><a class="o" href="que-falla.html">Ver los diez fallos</a><a class="o" href="https://development.tail225518.ts.net:8491/">Abrir el portal de hoy</a></div></div></section></main>
<div class="end"><div class="w"><h2 class="big">¿A o B?</h2><p style="margin-top:14px;max-width:52ch">Contéstame en el chat «Portal y diseño». También vale «A, pero con esto de B».</p><p class="src">Es una maqueta: los botones que abren otra aplicación solo lo dicen, y no hay ningún agente detrás.</p></div></div>'''
(OUT / "index.html").write_text(f'<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dos caminos para el portal</title><style>{CSS}{MAS}</style></head><body>{arte.sprite()}{body}</body></html>', encoding="utf-8")
print("index.html")
