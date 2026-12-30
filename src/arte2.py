"""The invented work of «Agencia Tejado», seen large in direction A. Importing it registers eleven drawings in arte.S.

Three clients that can be told apart without reading:
  Obrador Lumbre (bakery)       Caprasimo, terracotta, cream and dark red; bread with volume and flour
  Librería Papel de Río (books) Alegreya italic, blues, paper and one coral; cut paper
  Cocinas Brizal (kitchens)     Archivo narrow and tall, red, cream and wine; people at home
  Autoescuela Timón (driving)   Archivo heavy and wide, green, yellow and road grey; signs

Fonts added, both free under the SIL Open Font License 1.1, Latin subset, served from this folder:
  caprasimo.woff2         Caprasimo Regular, (c) 2023 The Caprasimo Project Authors, github.com/docrepair-fonts/caprasimo-fonts
  alegreya-italica.woff2  Alegreya ExtraBold Italic, (c) 2011 The Alegreya Project Authors, github.com/huertatipografica/Alegreya
"""
from math import cos, sin, radians
from arte import sym

FONTS = '''@font-face{font-family:Caprasimo;src:url(caprasimo.woff2) format("woff2");font-weight:400;font-display:swap}
@font-face{font-family:Alegreya;src:url(alegreya-italica.woff2) format("woff2");font-weight:800;font-style:italic;font-display:swap}'''

CAP = "font-family:Caprasimo,Georgia,serif;font-weight:400;letter-spacing:-.01em"
ALE = "font-family:Alegreya,Georgia,serif;font-weight:800;font-style:italic;font-variant-numeric:lining-nums"
BRI = "font-family:Archivo;font-weight:800;font-stretch:62%;letter-spacing:-.015em"
TIM = "font-family:Archivo;font-weight:880;font-stretch:104%;letter-spacing:-.035em"

# ================================================================ Obrador Lumbre
FLAME = "M34 7c2 10 15 17 15 32a17 17 0 0 1-34 0c0-9 6-13 8-21 4 3 6 6 6 10 5-5 6-13 5-21z"
CORE = "M33 30c1 5 7 8 7 15a8 8 0 0 1-16 0c0-4 3-6 4-9 2 1 3 2 3 4 2-3 3-6 2-10z"


def cut(x, y, l, w, r, dark="#7a3010", crumb="#f8dba6", toast="#dd9445"):
    """A slash in the crust: dark lip, pale crumb, toasted lower edge."""
    h = l / 2
    return (f'<g transform="translate({x} {y}) rotate({r})"><path d="M{-h:.0f} 0Q0 {-w*1.7:.0f} {h:.0f} 0Q0 {w*1.3:.0f} {-h:.0f} 0z" fill="{dark}"/>'
            f'<path d="M{-h*.95:.0f} 0Q0 {-w:.0f} {h*.95:.0f} 0Q0 {w*1.3:.0f} {-h*.95:.0f} 0z" fill="{toast}"/>'
            f'<path d="M{-h*.86:.0f} 0Q0 {-w*.85:.0f} {h*.86:.0f} 0Q0 {w*.6:.0f} {-h*.86:.0f} 0z" fill="{crumb}"/></g>')


# Six breads, each in a box of 200 x 120.
def hogaza():
    return ('<path d="M8 90C4 42 46 8 100 8s96 34 92 82c-1 14-14 20-30 20H38c-16 0-29-6-30-20z" fill="#9a4314"/><path d="M14 82C12 42 50 13 100 13s88 29 86 69c-2 12-16 16-32 16H46c-16 0-30-4-32-16z" fill="#cc7328"/>'
            '<path d="M24 66C28 38 58 20 100 20s72 18 76 46c-20-16-46-22-76-22S44 50 24 66z" fill="#e9a450"/><g fill="none" stroke="#fff3da" stroke-width="5" stroke-linecap="round" opacity=".75"><path d="M30 78q70-32 140 0" stroke-dasharray="26 9 40 12"/><path d="M44 92q56-22 112 0" stroke-dasharray="34 10"/></g>'
            + cut(66, 50, 62, 11, -58) + cut(102, 46, 66, 12, -58) + cut(138, 52, 58, 11, -58))


def barra():
    return ('<g transform="rotate(-14 100 60)"><rect x="0" y="38" width="200" height="46" rx="23" fill="#9a4314"/><rect x="3" y="39" width="194" height="38" rx="19" fill="#d17a2b"/><rect x="14" y="42" width="172" height="16" rx="8" fill="#eba954"/>'
            + "".join(cut(x, 58, 46, 9, -32) for x in (36, 78, 120, 162)) + '</g>')


def molde():
    return ('<path d="M44 34C34 14 56 6 74 8h84c30-2 42 20 28 36l-4 8v46c0 8-4 12-12 12H60z" fill="#a34a16"/><path d="M60 12h98c24-2 34 16 24 30H70z" fill="#d98634"/><path d="M96 14l-8 26M128 13l-6 27M158 14l-4 26" stroke="#a34a16" stroke-width="4" stroke-linecap="round"/>'
            '<path d="M14 48C4 28 20 12 46 14s42 16 32 34l-4 8v46c0 6-3 8-8 8H26c-5 0-8-2-8-8V56z" fill="#b65a1c"/><path d="M21 46c-7-14 5-26 25-25s32 12 25 25l-4 8v44c0 4-1 5-4 5H29c-3 0-4-1-4-5V54z" fill="#fbe3b6"/><g fill="#e9bf7f"><circle cx="38" cy="44" r="3"/><circle cx="54" cy="58" r="3.500"/><circle cx="37" cy="74" r="2.500"/><circle cx="53" cy="86" r="2.500"/><circle cx="56" cy="36" r="2"/></g>')


def centeno():
    return ('<path d="M6 84C2 46 44 20 100 20s98 26 94 64c-1 14-12 24-28 24H34C18 108 7 98 6 84z" fill="#43200f"/><path d="M12 78C10 46 48 25 100 25s90 21 88 53c-2 12-14 18-30 18H42c-16 0-28-6-30-18z" fill="#754022"/>'
            '<g fill="none" stroke="#f6e3c2" stroke-width="6" stroke-linecap="round"><path d="M38 84l42-54M72 92l46-64M108 94l46-60M144 90l28-38" /><path d="M30 54l50 42M58 36l70 60M94 28l66 60M134 30l42 38" opacity=".55"/></g>')


def mollete():
    return ('<ellipse cx="100" cy="74" rx="94" ry="38" fill="#c98a4b"/><ellipse cx="100" cy="66" rx="94" ry="38" fill="#f0c98d"/><ellipse cx="96" cy="60" rx="78" ry="27" fill="#fff1d6"/><path d="M8 74q92 40 184 0" fill="none" stroke="#a8652a" stroke-width="4" stroke-linecap="round"/>'
            '<g fill="#e7bd7e"><circle cx="70" cy="56" r="4"/><circle cx="112" cy="68" r="5"/><circle cx="136" cy="52" r="3.500"/></g>')


def trenza():
    o = '<rect x="6" y="44" width="188" height="56" rx="28" fill="#7e3110"/>'
    for k in range(5):
        x = 32 + k * 34
        o += f'<g transform="translate({x} 70) rotate({38 if k%2 else -38})"><ellipse rx="33" ry="19" fill="#8c3a12"/><ellipse cy="-2" rx="31" ry="16" fill="#cf7626"/><ellipse cx="-3" cy="-7" rx="21" ry="6" fill="#f2b45e"/></g>'
    return o + '<g fill="#fffaf0">' + "".join(f'<circle cx="{x}" cy="{y}" r="3.500"/>' for x, y in ((38, 56), (52, 72), (76, 58), (98, 76), (112, 58), (134, 72), (150, 58), (166, 74))) + '</g>'


def at(x, y, s, body):
    return f'<g transform="translate({x} {y}) scale({s})">{body}</g>'


# ---------------------------------------------------------------- the home page: the loaf rises like the sun
def web():
    rays = "".join(f'M0 0L{1500*cos(radians(a)):.0f} {-1500*sin(radians(a)):.0f} {1500*cos(radians(a+9)):.0f} {-1500*sin(radians(a+9)):.0f}z' for a in range(0, 180, 18))
    rings = "".join(f'<ellipse cy="{-232+k*17}" rx="{k*50+40}" ry="{k*38+24}" stroke-width="{9+k%3*3}" stroke-dasharray="{50+k*31%90} {26+k*17%40} {110+k*47%120} {34+k*23%50} {24+k*13%60} {18+k*7%30}" stroke-dashoffset="{k*83}"/>' for k in range(7))
    flour = "".join(f'<circle cx="{(k*137)%700-350}" cy="{-60-(k*89)%300}" r="{3+k%3}"/>' for k in range(24))
    loaf = f'''<path d="M-440 30C-462-190-290-398 0-398S462-190 440 30z" fill="url(#p-web-g)"/><g clip-path="url(#p-web-c)"><g fill="none" stroke="#fff0d0" stroke-linecap="round" opacity=".42">{rings}</g><g fill="#fff6e4" opacity=".6">{flour}</g></g>
{cut(-196, -168, 330, 48, -56)}{cut(-6, -206, 380, 56, -56)}{cut(190, -176, 330, 48, -56)}
<g fill="none" stroke="#e8b56e" stroke-width="5" stroke-linecap="round"><path d="M-226-140l26 20M-196-184l28 20M-46-160l32 24M-14-206l34 24M18-252l30 20M160-146l28 20M190-190l28 20"/></g>'''
    nav = "".join(f'<text x="{x}" y="75">{t}</text>' for x, t in ((948, "Panes"), (1042, "Dulces"), (1142, "El obrador"), (1276, "Visítanos")))
    row = "".join(at(x, 739, .92, b) + f'<text x="{x+204}" y="794" font-size="33" style="{CAP}">{n}</text><text class="pt" x="{x+204}" y="831" font-size="24" fill="#b83a1a">{p} €</text>'
                  for x, b, n, p in ((68, hogaza(), "Hogaza", "3,80"), (458, barra(), "Barra rústica", "1,40"), (950, molde(), "Pan de molde", "3,20")))
    return f'''<defs><radialGradient id="p-web-g" cx=".47" cy=".34" r=".68"><stop offset="0" stop-color="#f0ae58"/><stop offset=".45" stop-color="#d37a2a"/><stop offset=".8" stop-color="#a94b17"/><stop offset="1" stop-color="#7a2c0d"/></radialGradient><clipPath id="p-web-c"><path d="M-440 30C-462-190-290-398 0-398S462-190 440 30z"/></clipPath></defs>
<rect width="1440" height="900" fill="#b83a1a"/><g transform="translate(1092 690)"><path d="{rays}" fill="#c64c24"/><circle r="528" fill="#e9843a"/><circle r="472" fill="#ffd792"/>{loaf}</g>
<g transform="translate(60 28) scale(1.16)"><path d="{FLAME}" fill="#ffe9c8"/><path d="{CORE}" fill="#e9843a"/></g><g fill="#fff1da"><text x="136" y="80" font-size="36" style="{CAP}">Obrador Lumbre</text><g class="pt" font-size="22">{nav}</g>
<g font-size="122" style="{CAP}"><text x="66" y="226">Pan de</text><text x="66" y="334">verdad,</text><text x="66" y="442">cada</text><text x="66" y="550">mañana</text></g></g>
<rect y="690" width="1440" height="210" fill="#fff3df"/><g fill="#6d1020">{row}</g>
<rect x="68" y="592" width="390" height="74" rx="37" fill="#ffd792"/><text x="263" y="640" font-size="34" text-anchor="middle" fill="#6d1020" style="{CAP}">Encarga tu roscón</text>'''


sym("p-web", "0 0 1440 900", web())


# ================================================================ Librería Papel de Río
def wave(y, step, h, n, x0=-20):
    """The torn edge of a sheet of blue paper."""
    return f'M{x0} {y}' + "".join(f'q{step/2:g} {-h if k%2 else h} {step:g} 0' for k in range(n))


sym("p-cuentos", "0 0 297 420", f'''<rect width="297" height="420" fill="#f8eedb"/><circle cx="156" cy="258" r="118" fill="#f4693d"/><circle cx="156" cy="258" r="92" fill="#f98b52"/>
<path d="{wave(286,54,18,7)}V420H-20z" fill="#8cc4ea"/><path d="{wave(286,54,18,7)}" fill="none" stroke="#fff" stroke-width="2.500" opacity=".7"/>
<g stroke-linejoin="round"><path d="M22 224L122 208 150 280z" fill="#a9bdd3"/><path d="M276 214L176 206 150 280z" fill="#8ea6c1"/>
<path d="M149 122L92 292H150z" fill="#fffdf6"/><path d="M149 122L208 290H150z" fill="#d5dfe9"/>
<path d="M22 224L150 276 90 340z" fill="#fffdf6"/><path d="M22 224L150 276V340H84z" fill="#fffdf6"/><path d="M276 214L150 276V340H216z" fill="#e6ecf1"/><path d="M150 276V340" stroke="#b9c7d6" stroke-width="1.500"/></g>
<g stroke="#9fb1c6" stroke-width="2.400" stroke-linecap="round"><path d="M136 184l7 0M130 200h13M125 216h18M119 232h24M114 248h29"/><path d="M158 184h6M158 200h12M158 216h18M158 232h23M158 248h29" opacity=".8"/></g>
<g transform="rotate(21 60 262)"><g font-size="19" fill="#153a6b" style="{ALE}"><text x="56" y="260">Érase</text><text x="62" y="278">una vez</text></g></g>
<path d="{wave(318,66,-22,6,-44)}V420H-44z" fill="#2f78bd"/><path d="{wave(318,66,-22,6,-44)}" fill="none" stroke="#a9d6f5" stroke-width="2.500" opacity=".8"/>
<path d="{wave(348,60,18,6,-10)}V420H-10z" fill="#153a6b"/><path d="{wave(348,60,18,6,-10)}" fill="none" stroke="#5ea3dc" stroke-width="2.500"/>
<g fill="#153a6b" style="{ALE}"><text x="17" y="70" font-size="80" textLength="263" lengthAdjust="spacingAndGlyphs">Cuentos</text><text x="20" y="112" font-size="46" textLength="256" lengthAdjust="spacingAndGlyphs">a media tarde</text></g>
<g fill="#fff8e8" style="{ALE}"><text x="20" y="389" font-size="29">Sábados, a las 18:00</text><text x="20" y="408" font-size="14" fill="#8cc4ea">Librería Papel de Río</text></g>''')

# ================================================================ Cocinas Brizal
SK, SK2 = "#eba27b", "#d17f5a"


def lamp(x, y, c, r=34):
    return f'<path d="M{x} 0V{y-r}" stroke="#4a0f1a" stroke-width="3"/><path d="M{x-r} {y}a{r} {r} 0 0 1 {2*r} 0z" fill="{c}"/><path d="M{x-10} {y}a10 9 0 0 0 20 0z" fill="#ffe08a"/>'


sym("p-cocina", "0 0 640 400", f'''<defs><pattern id="p-cocina-t" width="34" height="34" patternUnits="userSpaceOnUse"><path d="M34 0H0V34" fill="none" stroke="#b52a18" stroke-width="2"/></pattern><linearGradient id="p-cocina-l" x2="0" y2="1"><stop stop-color="#ffd9a0" stop-opacity=".5"/><stop offset="1" stop-color="#ffd9a0" stop-opacity="0"/></linearGradient></defs>
<rect width="640" height="400" fill="#cf3a23"/><rect x="352" width="288" height="300" fill="url(#p-cocina-t)"/>
<path d="M376 84h254v9H376z" fill="#4a0f1a"/><g fill="#fff1e6"><path d="M384 58h30v26h-30z"/><path d="M414 63h7a6 6 0 0 1 0 14h-7" fill="none" stroke="#fff1e6" stroke-width="4"/><path d="M592 44h28v40h-28z" fill="#ff9d7d"/><path d="M596 36h20v8h-20z"/></g>
{lamp(528, 74, "#fff1e6", 44)}<path d="M484 74L398 300H658L572 74z" fill="url(#p-cocina-l)"/>
<g><path d="M392 304C386 226 394 186 424 172h36c34 12 42 54 38 132z" fill="#fff1e6"/><path d="M414 304v-88h60v88z" fill="#8d1f2e"/><path d="M420 218l8-46M468 218l-8-46" stroke="#8d1f2e" stroke-width="7"/><path d="M430 150h26v22a13 13 0 0 1-26 0z" fill="{SK2}"/>
<g transform="rotate(9 444 128)"><path d="M416 124c0-24 12-36 29-36s29 12 29 36c0 24-12 40-29 40s-29-16-29-40z" fill="{SK}"/><path d="M414 132c-6-38 10-54 34-52 22 0 34 14 30 36-10-2-18-8-22-16-8 10-20 14-30 14-2 8-6 12-12 18z" fill="#38101a"/><path d="M416 130c2 28 14 40 29 40s28-12 29-40c-4 8-8 10-14 11-8-4-20-4-28 0-8-1-12-4-16-11z" fill="#38101a"/><path d="M438 149q8 7 16 0" fill="none" stroke="#fff1e6" stroke-width="3.500" stroke-linecap="round"/><path d="M430 126q5-6 10 0M452 126q5-6 10 0" fill="none" stroke="#38101a" stroke-width="3" stroke-linecap="round"/><circle cx="417" cy="131" r="6" fill="{SK2}"/></g></g>
<g><path d="M552 304c-2-36 4-58 26-62h26c22 4 30 26 28 62z" fill="#ffc247"/><path d="M580 228h22v14a11 11 0 0 1-22 0z" fill="{SK2}"/><circle cx="590" cy="204" r="31" fill="{SK}"/><path d="M560 208c-8-30 8-46 30-46 26 0 40 20 33 48-6-4-10-10-12-20-14 4-32 2-40-4-2 8-5 14-11 22z" fill="#6b1a28"/><circle cx="570" cy="168" r="9" fill="#6b1a28"/><circle cx="616" cy="172" r="9" fill="#6b1a28"/><path d="M572 206q5-6 10 0M592 206q5-6 10 0" fill="none" stroke="#38101a" stroke-width="3" stroke-linecap="round"/><path d="M575 215h22a11 11 0 0 1-22 0z" fill="#8d1f2e"/><circle cx="618" cy="209" r="5.500" fill="{SK2}"/></g>
<g fill="none" stroke="#fff1e6" stroke-width="6" stroke-linecap="round" opacity=".85"><path d="M500 186c-9-12 9-18 0-32M519 176c-9-12 9-18 0-34"/></g>
<path d="M516 246L494 276" stroke="#f3c08c" stroke-width="7" stroke-linecap="round"/>
<path d="M484 252h84v36a14 14 0 0 1-14 14h-56a14 14 0 0 1-14-14z" fill="#4a0f1a"/><path d="M476 246h100v10H476z" fill="#8d1f2e"/><path d="M476 262h-9M576 262h9" stroke="#4a0f1a" stroke-width="8" stroke-linecap="round"/>
<g fill="none" stroke-linecap="round"><g stroke="#d9b7a4" stroke-width="31"><path d="M482 194Q522 208 516 232"/><path d="M405 194Q374 252 418 284"/></g><g stroke="#fff1e6" stroke-width="26"><path d="M480 193Q522 208 516 232"/><path d="M407 192Q374 252 418 284"/></g></g><circle cx="514" cy="241" r="12" fill="{SK}"/><circle cx="428" cy="288" r="13" fill="{SK}"/>
<path d="M562 262Q548 262 546 230" stroke="#f0ad2c" stroke-width="19" fill="none" stroke-linecap="round"/><path d="M546 226V186" stroke="#f3c08c" stroke-width="6" stroke-linecap="round"/><ellipse cx="546" cy="180" rx="9" ry="13" fill="#f3c08c"/><circle cx="546" cy="226" r="10" fill="{SK}"/>
<path d="M318 302c-6-40 4-54 16-62l-2-26 12 10h12l12-10-2 30c-4 12-2 20 2 58z" fill="#38101a"/><path d="M322 298c-26 6-30-14-18-22" stroke="#38101a" stroke-width="9" stroke-linecap="round" fill="none"/><circle cx="345" cy="234" r="2.500" fill="#ffc247"/><circle cx="357" cy="234" r="2.500" fill="#ffc247"/>
<path d="M0 300h640v15H0z" fill="#fff1e6"/><path d="M0 315h640v85H0z" fill="#4a0f1a"/><path d="M0 315h640v7H0z" fill="#2f0810"/><g fill="none" stroke="#74202f" stroke-width="3"><path d="M282 338h108v80H282zM402 338h108v80H402zM522 338h140v80H522z"/></g><g fill="#fff1e6"><rect x="318" y="348" width="36" height="6" rx="3"/><rect x="438" y="348" width="36" height="6" rx="3"/><rect x="564" y="348" width="36" height="6" rx="3"/></g>
<g fill="#fff1e6" style="{BRI}" font-size="91"><text x="28" y="98">Cocinas</text><text x="28" y="176">para vivir</text><text x="28" y="254">en ellas</text></g>
<g transform="translate(30 334) scale(.72)"><path d="M14 32h36v9a12 12 0 0 1-12 12H26a12 12 0 0 1-12-12z" fill="#fff1e6"/><path d="M8 32h48v5H8z" fill="#cf3a23"/><path d="M24 25c-4-5 4-7 0-13M32 25c-4-5 4-7 0-13M40 25c-4-5 4-7 0-13" fill="none" stroke="#ff9d7d" stroke-width="3.500" stroke-linecap="round"/></g><text x="80" y="370" font-size="25" fill="#fff1e6" style="font-family:Archivo;font-weight:640;font-stretch:75%">Cocinas Brizal</text>''')


# ================================================================ Autoescuela Timón
def hand(a, side):
    x, y = 526 + 65 * cos(radians(a)), 109 - 65 * sin(radians(a))
    return f'''<path d="M{x+side*2:.0f} {y+10:.0f}L{x+side*20:.0f} 200" stroke="#22303b" stroke-width="29"/><path d="M{x+side*4:.0f} {y+22:.0f}L{x+side*6.300:.0f} {y+33:.0f}" stroke="#fff6d8" stroke-width="32"/><path d="M{x+side*1:.0f} {y+4:.0f}L{x+side*4:.0f} {y+23:.0f}" stroke="#a9683f" stroke-width="21"/>
<g transform="translate({x:.0f} {y:.0f}) rotate({90-a})"><rect x="-18" y="-15" width="36" height="31" rx="12" fill="#c98558"/><path d="M-9-13V2M0-14V2M9-13V2" stroke="#97572f" stroke-width="2.500" stroke-linecap="round"/><path d="M{side*-11} 11q{side*-9} 3 {side*-19} -3" stroke="#c98558" stroke-width="10" stroke-linecap="round" fill="none"/></g>'''


def tyre(x):
    return f'<circle cx="{x}" cy="198" r="28" fill="#1b242b"/><circle cx="{x}" cy="198" r="15" fill="#c9d3d6"/><circle cx="{x}" cy="198" r="6" fill="#55636c"/>' + "".join(f'<circle cx="{x+10.5*cos(radians(k*60)):.0f}" cy="{198+10.5*sin(radians(k*60)):.0f}" r="1.800" fill="#55636c"/>' for k in range(6))


sym("p-bus", "0 0 640 240", f'''<defs><clipPath id="p-bus-c"><path d="M94 34H606q16 0 16 16V192H94z"/></clipPath></defs><rect width="640" height="240" fill="#ffd34d"/><path d="M0 206V66h12V12h62v40h40V20h50v20h226V6h56v30h22V18h76v30h30V10h66v196z" fill="#f7bf2b"/>
<path d="M0 204h640v36H0z" fill="#46525b"/><path d="M20 229h70M140 229h70M260 229h70M380 229h70M500 229h70M620 229h40" stroke="#fff6d8" stroke-width="5"/><ellipse cx="320" cy="212" rx="318" ry="9" fill="#2b353c"/>
<rect x="190" y="22" width="190" height="18" rx="7" fill="#07543e"/><path d="M42 34H606q16 0 16 16V184q0 14-14 14H30q-14 0-14-14V128L26 48q2-14 16-14z" fill="#0b6e52"/>
<g fill="#095f46"><rect x="100" y="50" width="92" height="62" rx="5"/><rect x="198" y="50" width="92" height="62" rx="5"/><rect x="296" y="50" width="92" height="62" rx="5"/><rect x="394" y="50" width="92" height="62" rx="5"/><rect x="492" y="50" width="112" height="62" rx="5"/></g>
<path d="M36 50h50v72H24l8-68q1-4 4-4z" fill="#17323a"/><path d="M46 122v-14c0-12 6-17 13-17s14 6 14 18v13z" fill="#4c8f86"/><circle cx="59" cy="78" r="10" fill="#c98558"/><path d="M49 77c0-14 20-14 20-2-6 1-12-2-20 2z" fill="#101c21"/><path d="M36 98l-6 20" stroke="#ffd34d" stroke-width="4" stroke-linecap="round"/><path d="M24 58h-9v24" fill="none" stroke="#17323a" stroke-width="5" stroke-linejoin="round"/>
<rect x="17" y="150" width="10" height="16" rx="4" fill="#fff6d8"/><path d="M614 140h8v28h-8z" fill="#e4553f"/><path d="M16 180h606v4q0 14-14 14H30q-14 0-14-14z" fill="#07543e"/>
<g clip-path="url(#p-bus-c)" fill="none"><circle cx="526" cy="112" r="65" stroke="#07432f" stroke-width="19"/><circle cx="526" cy="109" r="65" stroke="#ffd34d" stroke-width="18"/><path d="M462 109H590M526 109V172" stroke="#ffd34d" stroke-width="18"/><circle cx="526" cy="109" r="23" fill="#ffd34d"/><circle cx="526" cy="109" r="11" fill="#0b6e52"/>{hand(155, -1)}{hand(25, 1)}</g>
<path d="M84 198a36 36 0 0 1 72 0zM400 198a36 36 0 0 1 72 0z" fill="#10191e"/>{tyre(120)}{tyre(436)}
<g fill="#fff" style="{TIM}"><text x="102" y="84" font-size="38">Tu primer coche</text><text x="101" y="129" font-size="46" fill="#ffd34d">empieza aquí</text></g><text x="170" y="168" font-size="21" fill="#fff" style="font-family:Archivo;font-weight:640">Autoescuela Timón</text>''')


# ================================================================ Obrador Lumbre, the other four
def rosca(i, cx, cy, R, kinds, hole=.42, turn=0):
    """A roscón of its own for these pieces: more volume, and the toppings it is told. `i` names its parts."""
    r = R * hole
    mid, w, k = (R + r) / 2, R - r, R / 150
    ring = lambda m, s, c, x="": f'<circle cx="{cx}" cy="{cy}" r="{m:.0f}" fill="none" stroke="{c}" stroke-width="{s:.0f}" {x}/>'
    parts = {"c": '<circle r="16" fill="#8c0d1a"/><circle r="14" cy="-2" fill="#d8232f"/><ellipse cx="-5" cy="-7" rx="4.500" ry="3" fill="#ffaaa5"/>',
             "v": '<rect x="-27" y="-8" width="54" height="17" rx="8" fill="#1c5e2e"/><rect x="-25" y="-8" width="50" height="12" rx="6" fill="#46a354"/><path d="M-15-3h20" stroke="#b9e6b0" stroke-width="3" stroke-linecap="round"/>',
             "n": '<path d="M-27 10a27 27 0 0 1 54 0z" fill="#e2560a"/><path d="M-21 9a21 21 0 0 1 42 0z" fill="#ffb54a"/><path d="M0 9V-11M0 9l-15-11M0 9l15-11" stroke="#fff0d0" stroke-width="2.500"/>',
             "a": '<path d="M-20 0Q-6-15 20 0Q-6 15-20 0z" fill="#a9682c"/><path d="M-17-1Q-5-12 16-1Q-5 9-17-1z" fill="#fbe2b4"/>',
             "s": '<g fill="#fffaf0"><circle cx="-14" cy="2" r="5"/><circle cx="-6" cy="-7" r="6"/><circle cx="3" cy="3" r="6"/><circle cx="11" cy="-6" r="5"/><circle cx="15" cy="6" r="4"/><circle cx="-4" cy="11" r="4"/></g>'}
    o = "<defs>" + "".join(f'<g id="{i}-{q}">{parts[q]}</g>' for q in sorted(set(kinds))) + "</defs>"
    o += (ring(mid, w, "#a14a10") + ring(mid, w * .86, "#cf7826") + ring(mid * 1.01, w * .6, "#e59a40") + ring(mid * 1.04, w * .3, "#f4b75f")
          + ring(mid * 1.1, w * .09, "#ffe0a3", f'stroke-linecap="round" stroke-dasharray="{R*.6:.0f} {R*.4:.0f} {R*.25:.0f} {R*.5:.0f}"'))
    n = len(kinds)
    for q, t in enumerate(kinds):
        d = q * 360 / n + turn
        m = mid + w * (.12 if q % 2 else -.1)
        o += f'<use href="#{i}-{t}" transform="translate({cx+m*cos(radians(d)):.0f} {cy+m*sin(radians(d)):.0f}) rotate({d+90+(q%3-1)*24:.0f}) scale({k:.2f})"/>'
    return o


sym("p-escaparate", "0 0 640 360", f'''<defs><radialGradient id="p-escaparate-g" cx=".6" cy=".5" r=".75"><stop offset="0" stop-color="#ffe7ab"/><stop offset=".55" stop-color="#ffc163"/><stop offset="1" stop-color="#ea8a31"/></radialGradient></defs>
<rect width="640" height="360" fill="#260b13"/><g fill="#34121b"><path d="M0 40h26v18H0zM0 104h20v18H0zM0 168h26v18H0zM0 232h20v18H0zM616 72h24v18h-24zM620 136h20v18h-20zM616 200h24v18h-24zM620 264h20v18h-20z"/></g>
<path d="M0 326h640v34H0z" fill="#3a1620"/><path d="M60 326h520l60 34H0z" fill="#b4602a"/><path d="M130 326h380l44 34H86z" fill="#e29042"/>
<path d="M34 12h572v316H34z" fill="#7b1226"/><path d="M34 12h572v8H34z" fill="#9c2436"/><path d="M58 96h524v212H58z" fill="#4a0a17"/><path d="M66 100h508v200H66z" fill="url(#p-escaparate-g)"/>
<path d="M66 276h508v24H66z" fill="#a4501d"/><path d="M66 276h508v6H66z" fill="#d17a35"/>
<g transform="translate(166 14) scale(.86)"><path d="{FLAME}" fill="#ffe4bd"/><path d="{CORE}" fill="#f0852d"/></g><text x="222" y="54" font-size="35" fill="#ffeed3" style="{CAP}">Obrador Lumbre</text>
<path d="M66 100h70L74 276h-8zM160 100h26L128 276h-26z" fill="#fff" opacity=".13"/><path d="M330 276h140l-22-14h-96z" fill="#7b1226"/><ellipse cx="400" cy="272" rx="82" ry="8" fill="#6b2a0c" opacity=".35"/>{rosca("p-escaparate", 398, 194, 80, "cvsnacsvncsa", .4, 12)}
<path d="M46 72H594V104{"".join("a13.700 13 0 0 1-27.400 0" for _ in range(20))}z" fill="#ffeed3"/><path d="{"".join(f"M{46+54.8*k:.1f} 72h27.400v32a13.700 13 0 0 1-27.400 0z" for k in range(10))}" fill="#c4431d"/><path d="M46 72h548v7H46z" fill="#260b13" opacity=".25"/>
<g fill="#6d1020" style="{CAP}"><text x="84" y="176" font-size="60">Roscón</text><text x="84" y="220" font-size="44">de Reyes</text></g><rect x="82" y="236" width="196" height="35" rx="17.500" fill="#6d1020"/><text x="180" y="260" font-size="21" text-anchor="middle" fill="#ffeed3" style="{CAP}">Encárgalo aquí</text>
<g fill="#260b13"><circle cx="551" cy="158" r="19"/><path d="M529 164c-5-36 47-38 45-2l4 18h-46z"/><path d="M551 178c26 0 36 16 37 44l4 78h-16l-2 40h-18l-4-40-5 40h-18l-2-40h-14l6-78c1-28 8-44 32-44z"/><circle cx="488" cy="232" r="15"/><path d="M471 230c0-24 34-24 34 0zM486 212l5-8 6 8z"/><path d="M488 248c15 0 21 10 22 26l2 30h-9l-2 36h-11l-2-32-3 32h-11l-2-36h-8l3-38-22-24 6-7 24 18c3-4 8-5 13-5z"/><path d="M506 262l28-6" stroke="#260b13" stroke-width="8" stroke-linecap="round"/></g>''')

# the roscón is the ring of a «no» sign, and what it crosses out is a lump of sugar
sym("p-sinazucar", "0 0 270 480", f'''<rect width="270" height="480" fill="#c4431d"/><circle cx="135" cy="272" r="168" fill="#d2562c"/><ellipse cx="139" cy="284" rx="126" ry="124" fill="#7b1f0c" opacity=".45"/><circle cx="135" cy="272" r="70" fill="#e06a3a"/>
<g transform="translate(135 274)"><path d="M0-46L42-23V25L0 48-42 25V-23z" fill="#fffaf0"/><path d="M0 2L42-23V25L0 48z" fill="#e3cdb8"/><path d="M0 2L-42-23V25L0 48z" fill="#f6e8d8"/><g fill="#d9bfa6"><circle cx="-26" cy="4" r="2"/><circle cx="-14" cy="22" r="2"/><circle cx="-30" cy="20" r="1.600"/><circle cx="-10" cy="36" r="1.600"/><circle cx="16" cy="14" r="2"/><circle cx="30" cy="2" r="1.600"/><circle cx="26" cy="22" r="2"/><circle cx="-6" cy="-24" r="2"/><circle cx="12" cy="-18" r="1.600"/></g></g>
<path d="M74 211L196 333" stroke="#6d1020" stroke-width="25"/>{rosca("p-sinazucar", 135, 272, 125, "cavnacavnacavn", .55, 8)}
<g fill="#ffeed3" style="{CAP}"><text x="18" y="70" font-size="64">Roscón</text><text x="19" y="116" font-size="45" fill="#ffd08a">sin azúcar</text></g><path d="M0 420h270v60H0z" fill="#6d1020"/><text x="135" y="459" font-size="27" text-anchor="middle" fill="#ffeed3" style="{CAP}">Solo por encargo</text>''')


def stick(x, y, l, r):
    """A baguette that stands up."""
    return (f'<g transform="translate({x} {y}) rotate({r})"><rect x="-31" width="62" height="{l}" rx="30" fill="#8c3a10"/><rect x="-30" y="2" width="54" height="{l}" rx="27" fill="#cf7626"/><rect x="-24" y="8" width="24" height="{l}" rx="12" fill="#eba954"/>'
            + "".join(cut(-2, q, 60, 11, -52) for q in range(44, l - 20, 50)) + '</g>')


sym("p-bolsa", "0 0 320 400", f'''<rect width="320" height="400" fill="#7b1226"/><path d="M0 330h320v70H0z" fill="#68091c"/><path d="M60 372l200 0 60-26v24l-60 30H90z" fill="#4a0412" opacity=".6"/>
<path d="M66 150l40-18h170l-40 20z" fill="#8f6236"/>{stick(212, 8, 220, 12)}{stick(134, 44, 190, -7)}
<path d="M236 152l40-20 2 218-38 28z" fill="#c99a60"/><path d="M256 142l3 222" stroke="#a87a43" stroke-width="2"/>
<path d="M60 150{"l5.500-7 5.500 7" * 16}L240 378H58z" fill="#efcf9d"/><path d="M60 150{"l5.500-7 5.500 7" * 16}l.3 14H60z" fill="#e0bb84"/><path d="M58 340l182-2v40H58z" fill="#e4c08b"/>
<g transform="translate(58 150) scale(2.840)"><path d="{FLAME}" fill="#c4431d"/><path d="{CORE}" fill="#ffd792"/></g><text x="149" y="329" font-size="19.500" text-anchor="middle" fill="#6d1020" style="{CAP}">Obrador Lumbre</text>''')


def carta():
    tiles = ((hogaza, "Hogaza", "3,80"), (barra, "Barra rústica", "1,40"), (molde, "Pan de molde", "3,20"), (centeno, "Centeno", "4,10"), (mollete, "Mollete", "0,90"), (trenza, "Trenza", "4,50"))
    look = (("#c4431d", "#fff1da", "#ffd792"), ("#ffd792", "#6d1020", "#b0371a"), ("#ffd792", "#6d1020", "#b0371a"), ("#e58a3c", "#4a0a17", "#4a0a17"), ("#6d1020", "#fff1da", "#ffd792"), ("#ffeed3", "#6d1020", "#b0371a"))
    o = ""
    for k, ((bread, name, price), (bg, ink, num)) in enumerate(zip(tiles, look)):
        x, y = (k % 2) * 148.5, 84 + (k // 2) * 112
        o += (f'<rect x="{x}" y="{y}" width="148.500" height="112" fill="{bg}"/>' + at(x + 17, y + 7, .57, bread())
              + f'<text x="{x+12}" y="{y+90}" font-size="16" fill="{ink}" style="{CAP}">{name}</text><text class="pt" x="{x+12}" y="{y+105}" font-size="13" fill="{num}">{price} €</text>')
    return f'<rect width="297" height="420" fill="#fff6e6"/><text x="13" y="56" font-size="42" fill="#6d1020" style="{CAP}">Panes de hoy</text>{o}'


sym("p-carta", "0 0 297 420", carta())

# ================================================================ Librería Papel de Río, the post
def rain():
    o = ""
    for x, y, l in ((30, -10, 60), (74, 20, 44), (112, -20, 60), (160, -6, 34), (252, -14, 50), (300, 6, 44), (346, -20, 70), (388, 20, 56), (22, 96, 54), (62, 104, 26), (376, 118, 50), (340, 84, 26),
                    (10, 196, 60), (396, 214, 56), (30, 282, 26), (380, 300, 34)):
        o += f"M{x} {y}l{-l*.22:.0f} {l}"
    return o


sym("p-lluvia", "0 0 400 400", f'''<rect width="400" height="400" fill="#1c4a86"/><path d="{rain()}" stroke="#6db3e8" stroke-width="6" stroke-linecap="round"/>
<path d="M41 178L16 400H384L359 178z" fill="#2a66ab"/>
<path d="M200 40V252a21 21 0 0 1-42 0" fill="none" stroke="#f4693d" stroke-width="13" stroke-linecap="round"/>
<path d="M200 36C110 18 32 90 22 206c20-18 40-20 60-4 18-20 44-22 60-4 16-14 38-18 58-6 20-12 42-8 58 6 16-18 42-16 60 4 20-16 40-14 60 4C368 90 290 18 200 36z" fill="#f4693d"/>
<path d="M200 50C122 34 50 92 38 190c14-10 34-10 48 6 16-18 40-20 56-2 16-14 38-18 58-6z" fill="#fffaf0"/><path d="M200 50c78-16 150 42 162 140-14-10-34-10-48 6-16-18-40-20-56-2-16-14-38-18-58-6z" fill="#dfe9f2"/><path d="M200 48v142" stroke="#f4693d" stroke-width="5"/>
<g fill="none" stroke="#9fb9d4" stroke-width="5" stroke-linecap="round"><path d="M182 72c-34-6-62 2-86 24M182 92c-40-6-76 6-100 34M182 112c-44-6-84 10-110 42M182 132c-40-6-74 6-98 32M182 152c-26-4-48 0-66 14"/><path d="M218 72c34-6 62 2 86 24M218 92c40-6 76 6 100 34M218 112c44-6 84 10 110 42M218 132c40-6 74 6 98 32M218 152c26-4 48 0 66 14" stroke="#86a3c2"/></g>
<g fill="#6db3e8"><path d="M22 222c7 10 9 14 9 18a9 9 0 0 1-18 0c0-4 2-8 9-18zM378 226c7 10 9 14 9 18a9 9 0 0 1-18 0c0-4 2-8 9-18z"/></g>
<g fill="#fff8e8" style="{ALE}"><text x="40" y="336" font-size="58">Un libro</text><text x="40" y="380" font-size="45" fill="#ffd9a8">para cada lluvia</text></g>''')

# ================================================================ Cocinas Brizal: the plate is the clock, and it is seven
def ticks():
    return "".join(f'M{160+q*sin(radians(a)):.1f} {142-q*cos(radians(a)):.1f}L{160+118*sin(radians(a)):.1f} {142-118*cos(radians(a)):.1f}' for a in range(0, 360, 30) for q in ((102 if a % 90 == 0 else 109),))


sym("p-invita", "0 0 320 400", f'''<rect width="320" height="400" fill="#cf3a23"/><path d="M0 0h54v400H0zM108 0h54v400h-54zM216 0h54v400h-54z" fill="#d94a31"/><ellipse cx="166" cy="154" rx="132" ry="131" fill="#6e1410" opacity=".4"/>
<circle cx="160" cy="142" r="130" fill="#fff1e6"/><circle cx="160" cy="142" r="92" fill="#f3d8c4"/><circle cx="162" cy="146" r="88" fill="#fff8f1"/><path d="{ticks()}" stroke="#4a0f1a" stroke-width="6" stroke-linecap="round"/>
<g fill="#4a0f1a"><path d="M155.500 150V96c-9-3-13.500-10-13.500-20V46h6v28h4V46h6v28h4V46h6v28h4V46h6v30c0 10-4.500 17-13.500 20v54z"/><g transform="rotate(210 160 142)"><path d="M155 150V98h10v52z"/><ellipse cx="160" cy="84" rx="14" ry="20"/><ellipse cx="157" cy="81" rx="6" ry="11" fill="#8d1f2e"/></g></g><circle cx="160" cy="142" r="11" fill="#ffc247"/>
<text x="17" y="344" font-size="88" fill="#fff1e6" style="{BRI}">Abrimos</text><g style="font-family:Archivo;font-weight:700;font-stretch:72%"><text x="20" y="370" font-size="25" fill="#ffd98a">9 de enero, 19:00</text><text x="20" y="390" font-size="17.500" fill="#fff1e6">Cocinas Brizal, calle del Molino, 4</text></g>''')

# ================================================================ Autoescuela Timón: the sticker comes off
sym("p-ele", "0 0 320 400", f'''<defs><linearGradient id="p-ele-g" x1="1" x2="0" y2="1"><stop stop-color="#8fc9b0"/><stop offset=".5" stop-color="#e6f6ee"/><stop offset="1" stop-color="#b9e0ce"/></linearGradient></defs><rect width="320" height="400" fill="#ffd34d"/>
<path d="M0 296h320v104H0z" fill="#33404a"/><path d="M0 296h320v6H0z" fill="#fff6d8"/>
<g transform="rotate(-5 160 146) translate(34 18)"><path d="M18 8h96l138 138v96q0 18-18 18H26q-18 0-18-18z" fill="#c99410" opacity=".55"/><path d="M18 0H122L252 130v104q0 18-18 18H18q-18 0-18-18V18Q0 0 18 0z" fill="#0b6e52"/><path d="M44 34h56v128h104v54H44z" fill="#fff"/>
<path d="M122 0Q128 60 112 128Q190 116 252 130Q190 90 122 0z" fill="#06402f" opacity=".5"/><path d="M122 0Q136 56 124 116Q188 108 252 130Q206 58 122 0z" fill="url(#p-ele-g)"/></g>
<g style="{TIM}" font-size="38"><text x="18" y="343" fill="#ffd34d">La L se quita.</text><text x="18" y="383" fill="#fff" font-size="33.500">Lo aprendido, no</text></g>''')
