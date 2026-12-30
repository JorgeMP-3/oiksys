"""The invented agency as files, for whoever loads it: ../../muestra/ with piezas/, logos/, caras/ and muestra.json.

    python3 exporta.py                  everything again: draws the pictures in the browser of the container, by turn
    python3 exporta.py --solo-datos     only muestra.json, when a text changed and no drawing and no name of a piece did
    python3 exporta.py --hoja FILE.png  everything, and one sheet with all the files, to look at them

It reads muestra.py, arte.py and arte2.py, and changes none. The server of Campañas takes only JPEG, and two for each version
(deploy/campaigns/server/application.mjs, `MOST`, and jpeg.mjs): the picture, up to 8,192 px a side, 8 million pixels and 2 MiB,
and a small one for the list, up to 480 px a side, 160,000 pixels and 48 KiB. So each version has `archivo` and `miniatura`.
Logos and faces do not go there: they are PNG of 512 px.
"""
import json
import re
import subprocess
import sys
import tempfile
import unicodedata
from collections import Counter
from pathlib import Path

sys.dont_write_bytecode = True
import arte
import arte2
import muestra as M

AQUI = Path(__file__).resolve().parent
SALE = AQUI.parent.parent / "muestra"
CAJA, ALLI = "oiksys-integration-20261225", "/root/hosea-arte"  # the container with the browser, and a folder that is removed at the end
GRANDE, MINI, SIGNO = 1600, 360, 512
PESO = {"piezas": 2_000_000, "mini": 40_000}  # what the page of Campañas gives itself (picture.js), a little under what the server takes


def nombre(texto):
    """«Portada de la web» is portada-web, «Cartel de Reyes» is cartel-de-reyes."""
    llano = unicodedata.normalize("NFD", texto.lower()).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", re.sub(r"\b(?:de (?:la|las|los)|del)\b", " ", llano)).strip("-")


def datos():
    """All of muestra.py, with the file beside each version, logo and face; and what has to be drawn: (drawing, file, longest side)."""
    todo = json.loads(json.dumps({k.lower(): v for k, v in vars(M).items() if k.isupper()}, ensure_ascii=False))
    dibujos, veces = [], Counter(nombre(p["nombre"]) for p in todo["piezas"])
    for p in todo["piezas"]:
        base = nombre(p["nombre"])
        if veces[base] > 1:  # two clients have one with the same name
            base += "-" + p["cliente"]
        for ver in p["versiones"]:
            ver["archivo"], ver["miniatura"] = f"piezas/{base}-v{ver['n']}.jpg", f"piezas/mini/{base}-v{ver['n']}.jpg"
            dibujos += [(ver["arte"], ver["archivo"], GRANDE), (ver["arte"], ver["miniatura"], MINI)]
    for grupo, campo, carpeta in (("clientes", "logo", "logos"), ("personas", "cara", "caras")):
        for uno in todo[grupo].values():
            if not uno[campo]:  # a client without a logo
                uno[campo + "_archivo"] = None
                continue
            uno[campo + "_archivo"] = f"{carpeta}/{nombre(uno['nombre'])}.png"
            dibujos.append((uno[campo], uno[campo + "_archivo"], SIGNO))
    archivos = [a for _, a, _ in dibujos]
    repes = [a for a, n in Counter(archivos).items() if n > 1]
    faltan = [i for i, _, _ in dibujos if i not in arte.S]
    if repes or faltan:
        sys.exit(f"No sigo. Archivos con el mismo nombre: {repes}. Dibujos que no existen: {faltan}.")
    return todo, dibujos


def medida(i, lado):
    ancho, alto = (float(n) for n in arte.S[i][0].split()[2:])
    return (lado, round(lado * alto / ancho)) if ancho >= alto else (round(lado * ancho / alto), lado)


FOTO = r"""
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path';
const require = createRequire('/srv/oiksys/node_modules/.pnpm/playwright-core@1.62.1/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');
const aqui = path.dirname(process.argv[1]), { css, lista, hoja } = JSON.parse(fs.readFileSync(aqui + '/lista.json', 'utf8'));
const b = await chromium.launch({ headless: true });
try {
  const p = await (await b.newContext({ viewport: { width: 1600, height: 1600 }, locale: 'es-ES' })).newPage(); let mal = 0;
  p.on('requestfailed', r => { mal++; console.log('FALTA', r.url()); });
  fs.writeFileSync(aqui + '/vacia.html', `<!doctype html><meta charset="utf-8"><style>${css}html,body{margin:0;background:#fff}svg{display:block}</style><main></main>`);
  await p.goto('file://' + aqui + '/vacia.html');
  await p.evaluate(() => Promise.all([...document.fonts].map(f => f.load())));
  for (const { vb, cuerpo, archivo, ancho, alto, peso } of lista) {
    await p.setViewportSize({ width: ancho, height: alto });
    await p.evaluate(([vb, cuerpo, w, h]) => { document.querySelector('main').innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${w}" height="${h}" preserveAspectRatio="none">${cuerpo}</svg>`; }, [vb, cuerpo, ancho, alto]);
    await p.evaluate(() => document.fonts.ready);
    const sale = aqui + '/sale/' + archivo; fs.mkdirSync(path.dirname(sale), { recursive: true });
    if (!peso) { await p.screenshot({ path: sale, type: 'png' }); continue; }
    for (const quality of [92, 85, 78, 70, 0]) {
      if (!quality) throw new Error(archivo + ' pesa demasiado');
      if ((await p.screenshot({ path: sale, type: 'jpeg', quality })).length <= peso) break;
    }
  }
  if (hoja) {
    const de = f => lista.filter(x => f(x.archivo)).map(x => `<figure><img src="sale/${x.archivo}"><figcaption>${x.archivo.replace(/^piezas\//, '')}<br>${x.ancho} × ${x.alto}</figcaption></figure>`).join('');
    fs.writeFileSync(aqui + '/hoja.html', `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:16px;background:#fff;font:13px sans-serif}div{display:flex;flex-wrap:wrap;gap:14px;align-items:flex-end;margin-bottom:18px}figure{margin:0}img{display:block;max-width:250px;max-height:250px}.m img{max-width:120px;max-height:120px}figcaption{padding-top:4px}</style>
      <div>${de(a => /^piezas\/[^/]+$/.test(a))}</div><div class="m">${de(a => a.includes('/mini/'))}</div><div class="m">${de(a => !a.startsWith('piezas'))}</div>`);
    await p.setViewportSize({ width: 1600, height: 900 }); await p.goto('file://' + aqui + '/hoja.html'); await p.waitForLoadState('load');
    await p.screenshot({ path: aqui + '/hoja.png', fullPage: true });
  }
  if (mal) process.exitCode = 1; else console.log(lista.length, 'dibujos');
} finally { await b.close(); }
"""


def dibuja(dibujos, hoja):
    css = '@font-face{font-family:Archivo;src:url(archivo.woff2) format("woff2");font-weight:100 900;font-stretch:62% 125%}' + arte2.FONTS
    css += "".join(re.findall(r"\.p[st]\{[^}]*\}", (AQUI / "pc.css").read_text(encoding="utf-8")))  # the letters, as the page has them
    lista = []
    for i, archivo, lado in dibujos:
        ancho, alto = medida(i, lado)
        peso = PESO["mini"] if "/mini/" in archivo else PESO["piezas"] if archivo.startswith("piezas/") else 0
        lista.append(dict(vb=arte.S[i][0], cuerpo=arte.S[i][1], archivo=archivo, ancho=ancho, alto=alto, peso=peso))
    dentro = ["incus", "exec", CAJA, "--"]
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp)
        (t / "lista.json").write_text(json.dumps({"css": css, "lista": lista, "hoja": bool(hoja)}, ensure_ascii=False), encoding="utf-8")
        (t / "foto.mjs").write_text(FOTO, encoding="utf-8")
        for f in AQUI.parent.glob("*.woff2"):
            (t / f.name).write_bytes(f.read_bytes())
        try:
            subprocess.run([*dentro, "mkdir", "-p", ALLI], check=True)
            va = subprocess.run(["tar", "-C", tmp, "-cf", "-", "."], check=True, stdout=subprocess.PIPE).stdout
            subprocess.run([*dentro, "tar", "-xf", "-", "-C", ALLI], check=True, input=va)
            subprocess.run(["box", "turn", *dentro, "node", ALLI + "/foto.mjs"], check=True)
            vuelve = subprocess.run([*dentro, "tar", "-C", ALLI + "/sale", "-cf", "-", "."], check=True, stdout=subprocess.PIPE).stdout
            if hoja:
                Path(hoja).write_bytes(subprocess.run([*dentro, "cat", ALLI + "/hoja.png"], check=True, stdout=subprocess.PIPE).stdout)
        finally:
            subprocess.run([*dentro, "rm", "-rf", ALLI], check=True)
    SALE.mkdir(exist_ok=True)
    subprocess.run(["tar", "-C", str(SALE), "--no-same-owner", "-xf", "-"], check=True, input=vuelve)


def antes():
    """The files that the last muestra.json names: what is not in the new one goes, and nothing else is deleted."""
    try:
        todo = json.loads((SALE / "muestra.json").read_text(encoding="utf-8"))
    except FileNotFoundError:
        return set()
    return ({v[k] for p in todo["piezas"] for v in p["versiones"] for k in ("archivo", "miniatura")}
            | {c["logo_archivo"] for c in todo["clientes"].values()} | {c["cara_archivo"] for c in todo["personas"].values()})


if __name__ == "__main__":
    solo, hoja = "--solo-datos" in sys.argv, sys.argv[sys.argv.index("--hoja") + 1] if "--hoja" in sys.argv else None
    todo, dibujos = datos()
    viejos = antes()
    if not solo:
        dibuja(dibujos, hoja)
    faltan = [a for _, a, _ in dibujos if not (SALE / a).is_file()]
    if faltan:
        sys.exit(f"No escribo muestra.json: faltan {faltan}. Hazlo sin --solo-datos.")
    for a in viejos - {a for _, a, _ in dibujos} - {None}:  # a client without a logo has no file
        (SALE / a).unlink(missing_ok=True)
    (SALE / "muestra.json").write_text(json.dumps(todo, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{SALE}: {len(dibujos)} imágenes y muestra.json")
