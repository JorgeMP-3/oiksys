"""ensenar.html: an idea, «Enseñársela a Inés». Inicio as it was accepted (pc.py), and in the big view of a piece a letter to whoever decides at the client, with the picture inside, and what they answer beside it. Invented data. python3 ensenar.py
Its moments are in the address: (nothing) the letter, #boton, #la-tiene, #contesta, #cambio."""
import pc

if __name__ == "__main__":
    rd = lambda n: (pc.AQUI / n).read_text(encoding="utf-8")
    pc.page("ensenar.html", "Enseñársela a Inés · OikSys", pc.inicio, css=rd("ensenar.css"), js=rd("ensenar.js"))
    print("ok ensenar.html")
