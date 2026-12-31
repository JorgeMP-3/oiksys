"""cliente-equipo.html: the page of a client as it was accepted (pc.py), and one thing more: who else of the team sees that client. Notes: equipo-notas.md. python3 equipo.py"""
import json
import arte
import muestra as M
import pc

# ---------------------------------------------------------------- the invented colleagues that the sample lacks: they are only in «nueve»
arte.face("iris", "#f6d8b8", "#8d5a3b", "#74452b",
          '<circle cx="50" cy="38" r="31" fill="#1c1210"/>', '<path d="M31 43c0-15 8-22 19-22s19 7 19 22c-5-8-11-11-19-11s-14 3-19 11z" fill="#1c1210"/>', "#e0a11b")
arte.face("dani", "#cfe3f7", "#f3c9a5", "#dba27a",
          '<path d="M28 46C25 25 37 13 51 13c15 0 25 10 22 33l-3 8H31z" fill="#d9a441"/>', '<path d="M31 42c-2-14 6-23 19-23 14 0 22 8 19 23-3-6-6-9-10-11-8 4-19 3-28 11z" fill="#d9a441"/>', "#31507a")
arte.face("alba", "#e2dcf7", "#eebd98", "#d19a72",
          '<path d="M26 54C22 25 36 12 50 12s28 13 24 42c0 9-2 15-4 20H30c-2-5-4-11-4-20z" fill="#5a2f1c"/>', '<path d="M31 45c0-18 8-26 19-26s19 8 19 26c-5-3-9-8-10-14-7 7-18 8-28 14z" fill="#5a2f1c"/>', "#24735f")
MAS = {"iris": ("Iris Vela", "f-iris"), "dani": ("Dani Cruz", "f-dani"), "alba": ("Alba Nieto", "f-alba"), "sara": ("Sara Lago", None), "tomas": ("Tomás Gil", None), "oscar": ("Óscar Prat", None)}
for i, (n, cara) in MAS.items():
    M.PERSONAS[i] = {"nombre": n, "corto": n.split()[0], "puesto": "Equipo", "cara": cara}

# Who, and the last thing that this page already knows that they did here. First, whoever did something last
HIZO = {"nora": "Subió «Cartel de Reyes» hoy", "luis": "Te ha preguntado hoy", "marta": "Aprobó «El horno, a las seis» el 28 dic", "iris": "Movió la cita del 8 de enero el 19 dic", "dani": "Contestó a Luis el 12 dic"}
ESTADOS = {"uno": ["nora"], "tres": ["nora", "luis", "marta"], "nueve": ["nora", "luis", "marta", "iris", "dani", "alba", "oscar", "sara", "tomas"], "solo": []}
ADMINISTRA = "Marta"
ini = pc.ini


def cara(p):
    x = M.PERSONAS[p]
    return f'<span class="fc" data-p="{p}">{pc.use(x["cara"]) if x["cara"] else ""}<i>{ini(x["nombre"])}</i></span>'


G = {p: {"n": M.PERSONAS[p]["nombre"], "c": M.PERSONAS[p]["corto"], "cara": cara(p), "hizo": HIZO.get(p, "")} for p in ESTADOS["nueve"] + ["bea"]}
HOJA = '<div id="equipo" popover role="dialog" tabindex="-1" class="pop eq-h" aria-labelledby="eq-t"><h2 class="h2" id="eq-t">Quién más lo ve</h2><ul></ul></div>'


CARPETA = '<a class="carp" href="#" title="drive.agenciatejado.example/obrador-lumbre" data-say="Aquí se abre su carpeta, en el Drive de la agencia."><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5.500h6.500l2 2.500H21v11H3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg><u>Su carpeta</u></a>'
PREGUNTA = '<button class="btn o" data-pregunta>Preguntar</button>'


def pagina():
    """The accepted page, with the group between whom to call there and the next appointments. Nothing else of it changes."""
    a, b = pc.cliente.split('<div class="when">', 1)
    # beside the logo there is room in every window: nothing moves. The question goes with the search, because one asks what one has not found
    i = a.index("<h1", a.index('class="flame"'))
    a = a[:i].replace('<span class="flame">', '<div class="alto"><span class="flame">', 1) + CARPETA + "</div>" + a[i:]
    b = b.replace('<label class="ask1">', '<div class="busca"><label class="ask1">', 1).replace('</label><ul class="facts">', "</label>" + PREGUNTA + '</div><ul class="facts">', 1) if '</label><ul class="facts">' in b else b.replace('<label class="ask1">', '<div class="busca"><label class="ask1">', 1).replace("</label>", "</label>" + PREGUNTA + "</div>", 1)
    return a + '<div class="eq" data-eq></div><div class="when">' + b.replace('<div class="toast"', HOJA + '<div class="toast"', 1)


if __name__ == "__main__":
    rd = lambda n: (pc.AQUI / n).read_text(encoding="utf-8")
    js = f'const EQ={json.dumps({"g": G, "e": ESTADOS, "administra": ADMINISTRA}, ensure_ascii=False)};\n' + rd("equipo.js")
    pc.page("cliente-equipo.html", "Obrador Lumbre · OikSys", pagina(), css=rd("equipo.css"), js=js)
    print("ok cliente-equipo.html")
