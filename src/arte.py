"""Dibujos inventados para las dos direcciones: caras, logos, piezas y signos. Todo en un solo juego de <symbol>."""
from math import cos, sin, radians

S = {}  # id -> (viewBox, cuerpo)


def sym(i, vb, body):
    S[i] = (vb, body)


# ---------------------------------------------------------------- caras
def face(i, bg, skin, shade, hair_back, hair_front, top, extra="", eyes="#2a1a14"):
    sym("f-" + i, "0 0 100 100", f'''<rect width="100" height="100" fill="{bg}"/>{hair_back}
<path d="M10 104C11 82 30 75 50 75s39 7 40 29z" fill="{top}"/>
<path d="M41 60h18v13a9 9 0 0 1-18 0z" fill="{shade}"/>
<ellipse cx="32.5" cy="47" rx="3.6" ry="5.4" fill="{shade}"/><ellipse cx="67.500" cy="47" rx="3.6" ry="5.4" fill="{shade}"/>
<path d="M33 42c0-13 8-19 17-19s17 6 17 19c0 16-8 26-17 26s-17-10-17-26z" fill="{skin}"/>
<circle cx="43" cy="46" r="2.2" fill="{eyes}"/><circle cx="57" cy="46" r="2.200" fill="{eyes}"/>
<path d="M44 56q6 5 12 0" fill="none" stroke="{eyes}" stroke-width="2.200" stroke-linecap="round"/>{hair_front}{extra}''')


face("bea", "#ffd48a", "#f3c19d", "#dc9d76",
     '<path d="M24 50C21 22 36 10 51 10c17 0 29 13 26 42 0 11-2 18-5 22H29c-3-5-5-14-5-24z" fill="#3b241c"/>',
     '<path d="M31 45C30 26 41 18 52 19c13 1 18 11 17 26-5-4-9-9-11-15-6 8-16 12-27 15z" fill="#3b241c"/>', "#0b3bd0")
face("nora", "#bfe6dc", "#f7cdb0", "#e2a583",
     '<circle cx="50" cy="13" r="11" fill="#b8481f"/><path d="M29 46C27 24 38 15 50 15s23 9 21 31l-3 8H32z" fill="#b8481f"/>',
     '<path d="M31 44c0-16 8-24 19-24s19 8 19 24c-3-8-8-13-13-14-8 5-17 6-25 14z" fill="#b8481f"/>', "#0f6b5c",
     '<g fill="none" stroke="#1d2b3a" stroke-width="2.200"><circle cx="42.500" cy="46" r="6.500"/><circle cx="57.500" cy="46" r="6.500"/><path d="M49 45.500h2"/></g>')
face("luis", "#c9d8ff", "#cf9468", "#b0764d",
     '<path d="M30 44c-3-20 8-30 20-30s23 10 20 30z" fill="#17131a"/>',
     '<path d="M31 41c0-15 8-23 20-23 11 0 18 8 18 23-3-5-4-9-5-12-9 2-19 1-26-1-3 4-5 8-7 13z" fill="#17131a"/><path d="M33 47c1 16 8 23 17 23s16-7 17-23c-2 5-4 8-7 9-3-3-17-3-20 0-3-1-5-4-7-9z" fill="#17131a"/><path d="M45 58q5 3.500 10 0" fill="none" stroke="#e9b48f" stroke-width="2" stroke-linecap="round"/>', "#23293a")
face("marta", "#f1d3e0", "#f6d5bd", "#dfae90",
     '<path d="M25 52C22 24 36 13 50 13s28 11 25 39c0 14 1 22 4 28H21c3-6 4-14 4-28z" fill="#8d8790"/>',
     '<path d="M31 46c-1-19 9-27 20-27s19 8 18 27c-4-6-6-12-7-17-9 7-21 6-31 17z" fill="#9a949d"/>', "#7a1f3d")
face("ines", "#ffd9c2", "#eab58b", "#cd9166",
     '<path d="M27 50C25 26 37 16 50 16s25 10 23 34l-4 14H31z" fill="#241611"/>',
     '<path d="M30 38C30 22 39 14 50 14s20 8 20 24c-12-6-28-6-40 0z" fill="#c4451c"/><path d="M68 30c6-3 11-2 13 2-4 3-9 3-13 1z" fill="#c4451c"/><path d="M31 39c12-6 26-6 38 0" stroke="#9d3312" stroke-width="2" fill="none"/>', "#fff6ea",
     '<path d="M39 76l4 28M61 76l-4 28" stroke="#c4451c" stroke-width="4"/>')

# ---------------------------------------------------------------- logos de los clientes
sym("l-lumbre", "0 0 64 64", '<rect width="64" height="64" fill="#b23c14"/><path d="M34 7c2 10 15 17 15 32a17 17 0 0 1-34 0c0-9 6-13 8-21 4 3 6 6 6 10 5-5 6-13 5-21z" fill="#ffe4bd"/><path d="M33 30c1 5 7 8 7 15a8 8 0 0 1-16 0c0-4 3-6 4-9 2 1 3 2 3 4 2-3 3-6 2-10z" fill="#f0852d"/>')
sym("l-timon", "0 0 64 64", '<rect width="64" height="64" fill="#0b6e52"/><circle cx="32" cy="32" r="18.500" fill="none" stroke="#dff7ec" stroke-width="6"/><path d="M14 30h36M32 32v18" stroke="#dff7ec" stroke-width="6"/><circle cx="32" cy="31" r="6.500" fill="#ffd34d"/>')
sym("l-brizal", "0 0 64 64", '<rect width="64" height="64" fill="#c23a26"/><path d="M14 32h36v9a12 12 0 0 1-12 12H26a12 12 0 0 1-12-12z" fill="#fff1e6"/><path d="M8 32h48v5H8z" fill="#5b1420"/><path d="M24 25c-4-5 4-7 0-13M32 25c-4-5 4-7 0-13M40 25c-4-5 4-7 0-13" fill="none" stroke="#ffd9b8" stroke-width="3.500" stroke-linecap="round"/>')
sym("l-papel", "0 0 64 64", '<rect width="64" height="64" fill="#1c4a86"/><path d="M32 19c-6-5-14-6-22-5v32c8-1 16 0 22 5 6-5 14-6 22-5V14c-8-1-16 0-22 5z" fill="#eaf2ff"/><path d="M32 19v32" stroke="#1c4a86" stroke-width="2"/><path d="M14 25c4-3 7 3 14 0M14 33c4-3 7 3 14 0M36 25c4-3 7 3 14 0M36 33c4-3 7 3 14 0" fill="none" stroke="#4d9de0" stroke-width="3" stroke-linecap="round"/>')

# ---------------------------------------------------------------- el roscón, visto desde arriba
def roscon(cx, cy, R, seed=0):
    r_in = R * .36
    mid, w = (R + r_in) / 2, R - r_in
    o = [f'<ellipse cx="{cx+R*.03:.1f}" cy="{cy+R*.07:.1f}" rx="{R*1.03:.1f}" ry="{R*1.02:.1f}" fill="#5b1a10" opacity=".16"/>',
         f'<circle cx="{cx}" cy="{cy}" r="{mid:.1f}" fill="none" stroke="#c4661c" stroke-width="{w:.1f}"/>',
         f'<circle cx="{cx}" cy="{cy}" r="{mid:.1f}" fill="none" stroke="#dd8730" stroke-width="{w*.82:.1f}"/>',
         f'<circle cx="{cx}" cy="{cy}" r="{mid*1.01:.1f}" fill="none" stroke="#efa748" stroke-width="{w*.5:.1f}"/>',
         f'<circle cx="{cx}" cy="{cy}" r="{mid*1.08:.1f}" fill="none" stroke="#ffd083" stroke-width="{w*.13:.1f}" stroke-linecap="round" stroke-dasharray="{R*.5:.1f} {R*.32:.1f} {R*.2:.1f} {R*.44:.1f}" opacity=".85"/>']
    kinds = ["red", "green", "sugar", "orange", "red", "sugar", "green", "orange", "sugar", "red", "green", "orange"]
    for k, kind in enumerate(kinds):
        a = radians(k * 30 + 9 + seed)
        rr = mid + (w * .1 if k % 2 else -w * .08)
        x, y, deg = cx + rr * cos(a), cy + rr * sin(a), k * 30 + 9 + seed
        g = f'transform="translate({x:.1f} {y:.1f}) rotate({deg+90+(k%3-1)*22}) scale({R/150:.3f})"'
        if kind == "red":
            o.append(f'<g {g}><circle r="15" fill="#a3121f"/><circle r="13" cy="-1.500" fill="#d8232f"/><ellipse cx="-4" cy="-6" rx="4" ry="2.600" fill="#ff9d9a"/></g>')
        elif kind == "green":
            o.append(f'<g {g}><rect x="-24" y="-7.500" width="48" height="15" rx="7.500" fill="#1f6b33"/><rect x="-22" y="-7" width="44" height="10" rx="5" fill="#3f9b4c"/><rect x="-14" y="-5" width="20" height="3" rx="1.500" fill="#a5dba0"/></g>')
        elif kind == "orange":
            o.append(f'<g {g}><path d="M-23 9a23 23 0 0 1 46 0z" fill="#e8590c"/><path d="M-18 8a18 18 0 0 1 36 0z" fill="#ffb347"/><path d="M0 8V-9M0 8l-13-9M0 8l13-9" stroke="#fff0d0" stroke-width="2.200"/></g>')
        else:
            dots = "".join(f'<circle cx="{dx}" cy="{dy}" r="{q}"/>' for dx, dy, q in ((-13, 2, 4), (-6, -6, 5), (2, 3, 5), (9, -5, 4.500), (14, 4, 3.500), (-3, 9, 3.500), (5, -12, 3)))
            o.append(f'<g {g} fill="#fffaf0">{dots}</g>')
    return "".join(o)


def cartel(i, R, price, cy):
    sym(i, "0 0 297 420", f'''<rect width="297" height="420" fill="#ffeed3"/><circle cx="196" cy="{cy}" r="{R+34}" fill="#ffd9a3"/>
{roscon(196, cy, R)}
<g fill="#7b1226" class="ps"><text x="20" y="58" font-size="43" textLength="176" lengthAdjust="spacingAndGlyphs">Roscón</text><text x="20" y="96" font-size="36" textLength="158" lengthAdjust="spacingAndGlyphs">de Reyes</text></g>
<path d="M236 30l9 13 11-17 11 17 10-13-4 30h-33z" fill="#e39a1c"/><circle cx="256" cy="24" r="4" fill="#d8232f"/><path d="M240 63h33v6h-33z" fill="#7b1226"/>
<g transform="translate(66 {300 if R > 120 else 286})"><circle r="45" fill="#7b1226"/><g fill="#ffeed3" text-anchor="middle"><text class="pt" y="-14" font-size="14">desde</text><text class="ps" y="17" font-size="30">{price} €</text></g></g>
<rect y="372" width="297" height="48" fill="#7b1226"/><g transform="translate(18 382) scale(.44)"><path d="M34 7c2 10 15 17 15 32a17 17 0 0 1-34 0c0-9 6-13 8-21 4 3 6 6 6 10 5-5 6-13 5-21z" fill="#ffe4bd"/></g>
<text class="pt" x="54" y="401.500" font-size="15.500" fill="#ffeed3">Encargos hasta el 4 de enero</text>''')


cartel("p-cartel", 136, 18, 236)
cartel("p-cartel1", 92, 21, 232)

# ---------------------------------------------------------------- historia de la inauguración (Cocinas Brizal)
sym("p-inaugura", "0 0 270 480", '''<rect width="270" height="480" fill="#e4553f"/><rect y="250" width="270" height="230" fill="#7d1a2b"/>
<g stroke="#5b1420" stroke-width="3"><path d="M58 0v118M135 0v88M212 0v118"/></g>
<g><path d="M30 146a28 28 0 0 1 56 0z" fill="#ffd34d"/><circle cx="58" cy="150" r="8" fill="#fff6d8"/><path d="M107 116a28 28 0 0 1 56 0z" fill="#fff1e6"/><circle cx="135" cy="120" r="8" fill="#ffd34d"/><path d="M184 146a28 28 0 0 1 56 0z" fill="#ffd34d"/><circle cx="212" cy="150" r="8" fill="#fff6d8"/></g>
<path d="M58 158l-44 92h88zM212 158l-44 92h88zM135 128l-58 122h116z" fill="#ffd9b8" opacity=".2"/>
<rect x="0" y="250" width="270" height="14" fill="#fff1e6"/><rect x="18" y="276" width="106" height="76" fill="#97263a"/><rect x="146" y="276" width="106" height="76" fill="#97263a"/><rect x="60" y="284" width="22" height="5" rx="2.500" fill="#ffd34d"/><rect x="188" y="284" width="22" height="5" rx="2.500" fill="#ffd34d"/>
<g><path d="M176 218h52v20a12 12 0 0 1-12 12h-28a12 12 0 0 1-12-12z" fill="#1c4a86"/><path d="M168 216h68v6h-68z" fill="#0f2f58"/><path d="M190 206c-5-7 5-9 0-17M202 206c-5-7 5-9 0-17M214 206c-5-7 5-9 0-17" stroke="#ffe7d2" stroke-width="4" fill="none" stroke-linecap="round"/></g>
<g><path d="M36 250l4-26h26l4 26z" fill="#ffd34d"/><path d="M53 224c-22-8-22-28-18-36 10 4 18 14 18 30 0-20 8-30 20-34 4 14-2 32-20 40z" fill="#0b6e52"/></g>
<g fill="#fff1e6"><text class="ps" x="20" y="404" font-size="44" textLength="196" lengthAdjust="spacingAndGlyphs">Abrimos</text><text class="ps" x="20" y="440" font-size="27" fill="#ffd34d">el 9 de enero</text><text class="pt" x="20" y="463" font-size="14">Cocinas Brizal · calle del Molino, 4</text></g>''')

# ---------------------------------------------------------------- horario de enero (Autoescuela Timón)
sym("p-horario", "0 0 400 400", '''<rect width="400" height="400" fill="#ffd34d"/><path d="M0 250C60 214 130 226 200 240s130 6 200-26v186H0z" fill="#0b6e52"/><path d="M170 238l60 1 118 161H40z" fill="#22303b"/>
<path d="M196 246h8l2 20h-12zM193 280h14l4 32h-22zM187 330h26l8 70h-42z" fill="#fff6d8"/>
<g transform="translate(318 96) scale(.8)"><circle r="76" fill="#fff"/><circle r="76" fill="none" stroke="#22303b" stroke-width="10"/><path d="M0 0V-48M0 0l34 24" stroke="#e4553f" stroke-width="10" stroke-linecap="round"/><circle r="8" fill="#22303b"/><path d="M0-66v10M0 56v10M-66 0h10M56 0h10" stroke="#22303b" stroke-width="6"/></g>
<g transform="translate(244 262)"><path d="M10 30l12-24c2-4 5-6 10-6h40c5 0 8 2 10 6l12 24v34H10z" fill="#e4553f"/><path d="M26 28l8-18h36l8 18z" fill="#dff1ff"/><circle cx="24" cy="44" r="6" fill="#fff6d8"/><circle cx="80" cy="44" r="6" fill="#fff6d8"/><rect x="12" y="62" width="18" height="12" rx="3" fill="#111"/><rect x="74" y="62" width="18" height="12" rx="3" fill="#111"/><rect x="42" y="-16" width="20" height="14" fill="#1c4a86"/><path d="M50 -13v8h6" stroke="#fff" stroke-width="2.500" fill="none"/></g>
<g fill="#22303b" class="ps"><text x="24" y="62" font-size="38">En enero,</text><text x="24" y="102" font-size="38">también</text><text x="24" y="142" font-size="38">de tarde</text></g><text class="pt" x="24" y="196" font-size="20" fill="#22303b">De 9 a 21 h, desde el día 7</text>''')

# ---------------------------------------------------------------- vídeo del horno
loaf = '<path d="M0 26C0 8 18 0 44 0s44 8 44 26c0 6-6 8-12 8H12C6 34 0 32 0 26z" fill="#d07a2a"/><path d="M4 22C8 8 24 4 44 4s34 5 40 16c-12-6-26-8-40-8S14 16 4 22z" fill="#f0ad59"/><path d="M22 8l8 14M40 6l8 15M58 8l8 14" stroke="#8a3f12" stroke-width="4" stroke-linecap="round"/>'
sym("p-horno", "0 0 640 360", f'''<rect width="640" height="360" fill="#2a130d"/><g fill="#3d1c13">{"".join(f'<rect x="{(c*84)-(r%2)*42}" y="{r*40}" width="78" height="34" rx="3"/>' for r in range(9) for c in range(9))}</g>
<path d="M110 318V210C110 100 200 46 320 46s210 54 210 164v108z" fill="#1a0a07"/><path d="M140 318V214c0-92 78-138 180-138s180 46 180 138v104z" fill="#5a1a0a"/><path d="M170 318v-70c0-70 60-112 150-112s150 42 150 112v70z" fill="#a8330d"/><path d="M214 318v-40c0-50 40-86 106-86s106 36 106 86v40z" fill="#e8671b"/><path d="M262 318v-18c0-36 22-60 58-60s58 24 58 60v18z" fill="#ffc14d"/>
<path d="M96 314h448v46H96z" fill="#6d3a22"/><path d="M96 314h448v10H96z" fill="#a05a35"/><g transform="translate(160 282)">{loaf}</g><g transform="translate(276 286)">{loaf}</g><g transform="translate(392 282)">{loaf}</g>''')

# ---------------------------------------------------------------- desayunos
sym("p-desayuno", "0 0 320 400", '''<rect width="320" height="400" fill="#f3b63f"/><path d="M0 300l320-60v160H0z" fill="#e09a26"/>
<circle cx="136" cy="196" r="112" fill="#b46f12" opacity=".35"/><circle cx="128" cy="184" r="112" fill="#fffaf0"/><circle cx="128" cy="184" r="82" fill="#f1e4cd"/>
<g transform="rotate(-14 128 184)"><path d="M76 146c-8-22 14-34 30-28 14-10 34-10 46 0 18-6 38 8 28 28-4 8-6 10-6 18v56a10 10 0 0 1-10 10H92a10 10 0 0 1-10-10v-56c0-8-3-10-6-18z" fill="#b8651f"/><path d="M86 146c-6-14 10-22 20-16 14-10 32-10 44 0 12-6 26 4 20 16-4 8-6 12-6 18v48a6 6 0 0 1-6 6H98a6 6 0 0 1-6-6v-48c0-6-2-10-6-18z" fill="#f7d08c"/><path d="M102 164c8-14 20 0 30-8s26 4 22 18 4 24-12 28-32 6-40-6-6-20 0-32z" fill="#c1121f"/><path d="M110 168c8-6 14 0 20-2" stroke="#ff8b86" stroke-width="5" fill="none" stroke-linecap="round"/></g>
<circle cx="256" cy="84" r="56" fill="#b46f12" opacity=".35"/><circle cx="250" cy="76" r="56" fill="#fffaf0"/><path d="M292 40l24-18" stroke="#fffaf0" stroke-width="16" stroke-linecap="round"/><circle cx="250" cy="76" r="42" fill="#5b2a12"/><path d="M250 100c-22-14-24-34-12-38 6-2 10 2 12 6 2-4 6-8 12-6 12 4 10 24-12 38z" fill="#e8c49a"/>
<g class="ps" fill="#7b1226"><text x="24" y="346" font-size="34">Buenos días,</text><text x="24" y="380" font-size="34">pan de aquí.</text></g>''')

# ---------------------------------------------------------------- historia del roscón, todavía en diseño
sym("p-boceto", "0 0 270 480", f'''<rect width="270" height="480" fill="#fff6e6"/><g fill="none" stroke="#c98a4b" stroke-width="2"><path d="M20 24h230v432H20z" stroke-dasharray="7 7"/><circle cx="135" cy="262" r="92"/><circle cx="135" cy="262" r="36"/><path d="M20 24l230 432M250 24L20 456" opacity=".25"/>{"".join(f'<circle cx="{135+64*cos(radians(a)):.0f}" cy="{262+64*sin(radians(a)):.0f}" r="9"/>' for a in range(0,360,45))}</g>
<g fill="#e9c9a1"><rect x="42" y="52" width="150" height="26"/><rect x="42" y="88" width="104" height="26"/><rect x="62" y="396" width="146" height="34"/></g>''')

# ---------------------------------------------------------------- signos
AG = "M62.690 7.860c8.410 2.530 15.760 7.510 21.220 14.110c-1.210.23-2.410.46-3.620.69c-5.530 1.050-11.030 2.290-14.810 6.850c-3.130 3.770-4.830 8.750-5.970 13.440c-2.880 11.920-1.560 25.910-8.040 36.730c-2.590 4.340-5.460 9.270-10.350 11.370c-1.170.5-2.460.85-3.760 1.110c-8.400-2.510-15.740-7.470-21.200-14.040c1.110-.21 2.210-.45 3.310-.73c4.510-1.130 8.810-1.590 12.630-4.550c4.700-3.640 6.960-9.950 8.330-15.540c2.850-11.560 1.780-24.600 7.240-35.430c2.450-4.860 5.980-10.680 11.200-12.920c1.190-.51 2.510-.84 3.810-1.090z"
sym("agente", "6 6 88 88", f'<path d="{AG}" fill="currentColor"/>')
sym("marca", "0 0 100 100", f'''<path fill="var(--m1)" d="M6 50c0-24.300 19.700-44 44-44c4.180 0 8.230.58 12.060 1.670c-1.110.25-2.220.52-3.340.82c-5.030 1.350-9.860 2.550-13.470 6.630c-3.400 3.840-5.030 9.300-6.130 14.200c-2.610 11.610-1.500 25.220-7.800 35.720c-2.800 4.670-6.560 9.670-11.760 11.800c-1.140.47-2.420.73-3.690.93c-6.170-7.570-9.880-17.240-9.880-27.780z"/><path fill="var(--m2)" d="{AG}"/><path fill="var(--m3)" d="M84.150 22.260c6.160 7.570 9.850 17.230 9.850 27.740c0 24.300-19.700 44-44 44c-4.080 0-8.040-.56-11.790-1.600c.63-.16 1.260-.33 1.880-.51c4.550-1.380 9.060-2.140 12.860-5.270c4.510-3.730 6.530-9.920 7.810-15.430c2.630-11.340 1.720-24.090 7.060-34.680c3.400-6.740 8.740-12.770 16.330-14.260z"/>''')


def ic(i, body):
    sym("i-" + i, "0 0 24 24", f'<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">{body}</g>')


ic("casa", '<path d="M3.500 11L12 4l8.500 7M6 9.500V20h12V9.500M10 20v-6h4v6"/>')
ic("clientes", '<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20c.4-4 3-6 6.500-6s6.100 2 6.500 6M16 5a3.300 3.300 0 0 1 0 6.400M18 14.600c2 .8 3.200 2.600 3.500 5.400"/>')
ic("buscar", '<circle cx="10.500" cy="10.500" r="6.500"/><path d="M15.500 15.500L21 21"/>')
ic("apps", '<rect x="4" y="4" width="6.500" height="6.500" rx="1"/><rect x="13.500" y="4" width="6.500" height="6.500" rx="1"/><rect x="4" y="13.500" width="6.500" height="6.500" rx="1"/><rect x="13.500" y="13.500" width="6.500" height="6.500" rx="1"/>')
ic("tel", '<path d="M5 3.500h4l1.500 5-2.500 1.700a12 12 0 0 0 5.800 5.800L15.500 13.500l5 1.500v4a1.500 1.500 0 0 1-1.600 1.500C11 20 4 13 3.500 5.100A1.500 1.500 0 0 1 5 3.500z"/>')
ic("correo", '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.500 7l8.500 6 8.500-6"/>')
ic("fuera", '<path d="M8 6h10v10M18 6L6 18"/>')
ic("atras", '<path d="M14.500 5l-7 7 7 7"/>')
ic("ok", '<path d="M4.500 12.500l5 5 10-11"/>')
ic("x", '<path d="M6 6l12 12M18 6L6 18"/>')
ic("enviar", '<path d="M12 20V5M5.500 11.500L12 5l6.500 6.500"/>')
ic("charla", '<path d="M4 5h16v11H10l-5 4v-4H4z"/>')
ic("info", '<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5M12 7.800v.1"/>')
ic("chincheta", '<path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7"/>')
ic("mas", '<path d="M12 5v14M5 12h14"/>')


def app(i, bg, body):
    sym("a-" + i, "0 0 48 48", f'<rect width="48" height="48" fill="{bg}"/>{body}')


W = 'fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"'
app("tareas", "#5b45d6", f'<g {W}><path d="M11 17l3 3 5-6M11 31l3 3 5-6M25 17h12M25 31h12"/></g>')
# las de OikSys llevan el color de OikSys (azul, o cian en oscuro); las de fuera, el suyo
app("campanas", "var(--ng)", '<rect x="10" y="12" width="28" height="24" rx="2" fill="var(--nf)"/><circle cx="18" cy="20" r="3" fill="var(--nt)"/><path d="M12 34l9-9 5 5 5-6 6 7v3z" fill="var(--ng)"/>')
app("citas", "var(--ng)", '<rect x="10" y="11" width="28" height="27" rx="2" fill="var(--nf)"/><rect x="10" y="11" width="28" height="7" fill="var(--nt)"/><text class="ps" x="24" y="33.500" font-size="15" text-anchor="middle" fill="var(--ng)">30</text>')
app("buzon", "var(--ng)", '<rect x="9" y="13" width="30" height="22" rx="2" fill="var(--nf)"/><path d="M9 15a2 2 0 0 1 2-2h26a2 2 0 0 1 2 2L24 26z" fill="var(--nt)"/>')
app("inicio", "var(--ng)", '<path d="M12 22h24v15H12z" fill="var(--nf)"/><path d="M24 9l16 14H8z" fill="var(--nt)"/><path d="M20.500 28h7v9h-7z" fill="var(--ng)"/>')
app("buscar", "var(--ng)", '<path d="M27.500 27.500l9 9" stroke="var(--nt)" stroke-width="5" stroke-linecap="round"/><circle cx="21" cy="21" r="9" fill="none" stroke="var(--nf)" stroke-width="4"/>')
app("telegram", "#2a86c8", '<path d="M8.500 23.500L39 11.500 33.500 37l-9-6.500-5 5-1.500-9z" fill="#fff"/><path d="M18 26.500L33.500 17l-9 13.500" fill="#2a86c8"/>')
app("anuncios", "#e8710a", '<path d="M11 21h6l15-8v22l-15-8h-6z" fill="#fff"/><path d="M17 28l3 9h5l-3-8z" fill="#ffd9b3"/><path d="M36 19c2.500 3 2.500 7 0 10" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/>')
app("webs", "#0b84b8", '<rect x="9" y="12" width="30" height="24" rx="2" fill="#fff"/><rect x="9" y="12" width="30" height="6" fill="#a5dcf3"/><path d="M14 24h12M14 29h8" stroke="#0b84b8" stroke-width="2.500"/><rect x="29" y="23" width="6" height="9" fill="#ffd34d"/>')
app("slack", "#5c2a66", '<path d="M20 12l-3 24M32 12l-3 24M12.500 19.500h24M11.500 28.500h24" stroke="#fff" stroke-width="3.500" stroke-linecap="round" fill="none"/>')
app("tiradas", "var(--ng)", '<rect x="16" y="9" width="16" height="9" fill="var(--nt)"/><rect x="10" y="18" width="28" height="14" rx="2" fill="var(--nf)"/><rect x="16" y="27" width="16" height="12" fill="var(--nt)"/><circle cx="33" cy="22.500" r="1.800" fill="var(--ng)"/>')


def sprite(ids=None):
    out = ['<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">']
    for i, (vb, body) in S.items():
        if ids is None or i in ids:
            out.append(f'<symbol id="{i}" viewBox="{vb}">{body}</symbol>')
    return "".join(out) + "</svg>"


def use(i, cls="", label=None):
    vb = S[i][0]
    a = f'role="img" aria-label="{label}"' if label else 'aria-hidden="true"'
    return f'<svg class="{cls}" viewBox="{vb}" {a}><use href="#{i}"/></svg>'
