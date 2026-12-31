"""Administración (administracion.html, Marta looks). Invented data: muestra.py and the people below. python3 administracion.py"""
import json
import arte
import muestra as M
import pc
from pc import use, lg, ico, fc, ag
import clientes_datos as K  # the 31 clients of the agency, as Clientes draws them

# ------------------------------------------------ what the shared drawing does not have: one more face and one more program
arte.face("hugo", "#d8e6c3", "#eab98f", "#cb946a",
          '<path d="M27 47C23 24 36 12 51 12c16 0 27 11 23 35l-4 9H31z" fill="#6b4423"/>',
          '<path d="M31 43c-3-15 5-25 19-25 15 0 23 9 19 25-2-5-4-8-6-13-4 3-8 1-11-2-4 4-10 5-14 3-3 3-5 7-7 12z" fill="#6b4423"/><path d="M42 60q8 5 16 0c0 6-4 9-8 9s-8-3-8-9z" fill="#6b4423" opacity=".28"/>', "#b4552a")
arte.app("claves", "#2b6e4f", '<circle cx="18" cy="24" r="7.500" fill="none" stroke="#fff" stroke-width="4"/><path d="M25.500 24H39M34 24v7M39 24v5" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none"/>')
arte.app("clientes", "var(--ng)", '<path d="M9 14a2 2 0 0 1 2-2h9l4 4h13a2 2 0 0 1 2 2v2H9z" fill="var(--nt)"/><path d="M9 20h30v14a2 2 0 0 1-2 2H11a2 2 0 0 1-2-2z" fill="var(--nf)"/>')
arte.app("sabemos", "var(--ng)", '<rect x="11" y="9" width="26" height="30" rx="2" fill="var(--nf)"/><path d="M16.500 17h15M16.500 24h15M16.500 31h9" stroke="var(--ng)" stroke-width="3.500" stroke-linecap="round"/>')
arte.ic("sol", '<circle cx="12" cy="12" r="4"/><path d="M12 2.500v2.500M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300l1.800 1.800M16.900 16.900l1.800 1.800M18.700 5.300l-1.800 1.800M7.100 16.900l-1.800 1.800"/>')
arte.ic("salir", '<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/>')
arte.sym("c-tejado", "0 0 64 64", '<rect width="64" height="64" fill="#b4412c"/><path d="M8 33L32 13l24 20" fill="none" stroke="#fff" stroke-width="7"/><path d="M18 37v13h28V37" fill="none" stroke="#fff" stroke-width="5"/>')
# another logo, wide and with dark letters, as most companies have: in dark it needs a white ground
arte.sym("c-tejado-2", "0 0 214 64", '<path d="M4 38L34 12l30 26" fill="none" stroke="#b4412c" stroke-width="9"/><path d="M16 44v12h36V44" fill="none" stroke="#1b1b1f" stroke-width="6"/><text x="78" y="31" font-family="Archivo,Arial,sans-serif" font-weight="800" font-size="27" letter-spacing="-.8" fill="#1b1b1f">Tejado</text><text x="78" y="55" font-family="Archivo,Arial,sans-serif" font-weight="500" font-size="20" letter-spacing="-.3" fill="#1b1b1f">y Compañía</text>')
M.PERSONAS["hugo"] = {"nombre": "Hugo Olmo", "corto": "Hugo", "puesto": "Equipo", "cara": "f-hugo"}

DATA = {
    "gente": {
        "hugo": {"n": "Hugo Olmo", "c": "Hugo", "g": "equipo", "p": "Equipo"},
        "bruno": {"n": "Bruno Olmo", "c": "Bruno", "g": "nuevo", "p": ""},
        "bea": {"n": "Bea Soto", "c": "Bea", "g": "equipo", "p": "Equipo", "mas": "y aprueba piezas"},
        "luis": {"n": "Luis Pardo", "c": "Luis", "g": "equipo", "p": "Equipo", "mas": "sin Cocinas Brizal"},
        "marta": {"n": "Marta Roble", "c": "Marta", "g": "equipo", "p": "Administrador", "mas": ""},
        "nora": {"n": "Nora Vidal", "c": "Nora", "g": "equipo", "p": "Equipo", "mas": ""},
        "nuria": {"n": "Nuria Vega", "c": "Nuria", "g": "invitada", "p": "Invitación enviada hoy a las 10:05"},
        "clara": {"n": "Clara Prado", "c": "Clara", "g": "fuera", "p": "Cliente, de Café de la Plazuela"},
    },
    "clientes": {x["id"]: {"n": x["n"], "l": x["l"], "k": x["c"]} for x in K.todos()},
    "apps": {
        "oiksys": {"n": "OikSys", "l": "marca"}, "citas": {"n": "Citas", "l": "a-citas"}, "campanas": {"n": "Campañas", "l": "a-campanas"},
        "tiradas": {"n": "Tiradas", "l": "a-tiradas"}, "plane": {"n": "Plane", "l": "a-tareas"}, "slack": {"n": "Slack", "l": "a-slack"},
        "claves": {"n": "Contraseñas", "l": "a-claves"},
        "buscar": {"n": "Búsqueda", "l": "a-buscar"}, "inicio": {"n": "Inicio", "l": "a-inicio"},
        "clientes": {"n": "Clientes", "l": "a-clientes"}, "sabemos": {"n": "Lo que sabemos", "l": "a-sabemos"},
    },
}


def me(p):
    return f'<div class="me"><time><b>Miércoles</b>30 de diciembre</time><button popovertarget="ag" aria-label="Tu agente">{ag(40, p)}</button><button popovertarget="yo" aria-label="Tu cuenta">{fc(p, 44)}</button></div>'


def layers(p, agent, admin):
    """The shared layers, with the one of the face and the one of the agent of whoever looks."""
    x = M.PERSONAS[p]
    a, rest = pc.LAYERS.split('<div id="ag"', 1)
    end = rest[rest.index('<div class="toast"'):]
    ir = 'href="#" data-say="Aquí se abre tu perfil. En esta muestra solo está el de Bea."' if admin else 'href="perfil.html"'
    return (a + f'<div id="ag" popover class="pop">{agent}</div>'
            + pc.yo(fc(p, 64), x["nombre"], admin, ir) + end)


def nav(cur, admin):
    s = pc.nav(cur)
    k = ' aria-current="page"' if cur == "administracion" else ""
    return s.replace("</nav>", f'<a href="administracion.html"{k}>Administración</a></nav>') if admin else s


SECS = [("personas", "Personas"), ("aplicaciones", "Aplicaciones"), ("agentes", "Agentes"), ("puestos", "Puestos"), ("registro", "Registro"), ("empresa", "Empresa")]
AGENT = '<p class="h2">Tu agente</p><p>Lee lo que tú puedes ver. En Administración no entra: aquí solo decides tú.</p><a class="lk" href="agentes.html#todos">Lo que ha hecho cada agente</a>'

body = f'''<div class="adm" data-sec="personas"><header class="hd">{pc.BRAND}{nav("administracion", True)}{me("marta")}</header>
<nav class="secs" aria-label="Administración">{"".join(f'<a href="#{i}" data-s="{i}">{t}</a>' for i, t in SECS)}</nav>
<section class="scr" data-scr="personas"><aside class="gente" aria-label="Las personas"><div class="bar2"><h1 class="h2">Personas</h1><div class="f"><button data-g="todo" aria-pressed="true">Todas</button><button data-g="equipo" aria-pressed="false">Equipo</button><button data-g="fuera" aria-pressed="false">Fuera</button></div></div>
<label class="ask1">{ico("buscar")}<input placeholder="Hugo, equipo, Plane…" aria-label="Busca a alguien" autocomplete="off"></label><div class="lista"></div><form class="put"><input type="email" placeholder="Un correo" aria-label="El correo de quien invitas" autocomplete="off"><button class="btn p">Invitar</button></form></aside><main class="abre"></main><aside class="ve"></aside></section>
<section class="scr" data-scr="aplicaciones" hidden></section><section class="scr" data-scr="agentes" hidden></section><section class="scr" data-scr="puestos" hidden></section><section class="scr" data-scr="registro" hidden></section><section class="scr" data-scr="empresa" hidden></section></div>{layers("marta", AGENT, True)}{pc.TABS.replace('data-p="bea"', 'data-p="marta"').replace("#f-bea", "#f-marta")}'''

if __name__ == "__main__":
    css = "".join((pc.AQUI / f"administracion{x}.css").read_text(encoding="utf-8") for x in ("", "-empresa"))
    js = f'const A={json.dumps(DATA, ensure_ascii=False)};\n' + "".join((pc.AQUI / f"administracion{x}.js").read_text(encoding="utf-8") for x in ("-empresa", ""))
    pc.page("administracion.html", "Administración · OikSys", body, css=css, js=js)
    print("ok administracion.html")
