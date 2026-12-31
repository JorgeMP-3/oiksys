#!/bin/sh
# The drawn screens that are built, each in the four windows, so that nobody has to open the drawing to compare: sh ventanas.sh, or only some pages, sh ventanas.sh perfil oficina, or the ones that are missing, sh ventanas.sh faltan.
# They end in portal/fotos/ventanas/NAME-{wide,desk,low,phone}.png. One turn of the browser, by the lane of the short ones.
C=oiksys-integration-20261225; S=$(cd "$(dirname "$0")" && pwd); D=$(cd "$S/../.." && pwd); O=$D/../fotos/ventanas; R=/root/hosea-ventanas; L=$(mktemp)
mkdir -p "$O"
python3 - "$O" "$@" > "$L" <<'P'
import json, os, sys
O, *quiero = sys.argv[1:]; faltan = quiero == ["faltan"]; solo = os.environ.get("SOLO", "").split() # SOLO="agentes-leido oficina" sh ventanas.sh: only those
X = {"clientes": ["", "q=ines", "nuevo=Mes%C3%B3n%20Migas", "archivados", "pocos"], "clientes-vacio": [""], "oficina": ["", "ver", "vacia", "pocas"], "ayuda": ["", "iphone", "sitios", "nada", "problemas", "video", "contar", "administra"], "inicio-fuera": ["c=pago", "c=invitaciones", "c=respuesta"], "agentes": ["todos", "leido", "mio-correo"], "cliente-nuevo": ["", "sin-agente"], "primer-dia": ["", "b=plotter", "pregunta", "pregunta-lumbre"],
     "aplicaciones": ["", "marta", "sin-conectar", "nada", "m-cara"], "administracion": ["", "baja", "baja-cliente", "baja-clientes", "sin-mirar", "todo-fuera", "luis", "falta-cliente", "quitar-cliente", "permiso", "bruno", "aplicaciones", "plane-parado", "agentes", "puestos", "puesto", "puesto-campanas", "registro", "empresa", "empresa-cambiando", "empresa-otra"],
     "perfil": ["", "agente", "recien", "uno-no", "cortar", "sin-agente", "sin-agente-claude", "sin-agente-terminal", "iniciales", "plane-parado", "permisos"], "correo": [""], "cuenta": ["", "usado", "sin-cara", "entrar"], "cliente-mensajes": ["ya", "esperando", "ninguno", "sin-conectar", "cinco"], "cliente-equipo": ["tres", "tres.luis", "nueve", "uno", "solo"]}
name = lambda f, h: f + ("-" + {"q=ines": "ines", "nuevo=Mes%C3%B3n%20Migas": "nuevo", "b=plotter": "plotter", "c=pago": "pago", "c=invitaciones": "invitaciones", "c=respuesta": "respuesta"}.get(h, h.replace(".", "-")) if h else "")
vs = lambda n: [v for v in ("wide", "desk", "low", "phone") if not faltan or not os.path.exists(f"{O}/{n}-{v}.png")]
print(json.dumps([[name(f, h), f + ".html" + ("#" + h if h else ""), vs(name(f, h))] for f, hs in X.items() if solo or faltan or not quiero or f in quiero for h in hs if not solo or name(f, h) in solo]))
P
incus exec $C -- sh -c "rm -rf $R; mkdir -p $R/d $R/o"
tar -C "$D" --exclude=src --exclude=img/juntas -cf - . | incus exec $C -- tar -xf - -C $R/d
incus file push -q "$L" $C$R/lista.json; incus file push -q "$S/ventanas.mjs" $C$R/
/home/dev/oiksys/notes/short/short.sh incus exec $C -- sh -c "cd $R && timeout 280 node ventanas.mjs lista.json"
incus exec $C -- tar -C $R/o -cf - . | tar -C "$O" -xf -
incus exec $C -- rm -rf $R; rm -f "$L"; ls "$O" | wc -l; du -sh "$O"
