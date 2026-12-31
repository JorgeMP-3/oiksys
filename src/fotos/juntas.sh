#!/bin/sh
# Takes the pictures of juntas.html and writes the page: sh juntas.sh, or only of some pages, sh juntas.sh perfil aplicaciones. One turn of the browser, by the lane of the short ones.
C=oiksys-integration-20261225; S=$(cd "$(dirname "$0")" && pwd); D=$(cd "$S/../.." && pwd); O=$D/img/juntas; R=/root/hosea-juntas; L=$(mktemp)
mkdir -p "$O"; python3 "$S/../juntas.py" lista > "$L"
python3 - "$L" "$O" "$@" <<'P'
import json, pathlib, shutil, sys
if sys.argv[3:]:
    x = json.load(open(sys.argv[1])); x["dibujo"] = [d for d in x["dibujo"] if d[1].split(".html")[0] in sys.argv[3:]]; x["hoy"] = {n: p for n, p in x["hoy"].items() if not (pathlib.Path(sys.argv[2]) / f"{n}.webp").exists()}; json.dump(x, open(sys.argv[1], "w"))
for n, p in json.load(open(sys.argv[1]))["hoy"].items(): shutil.copyfile(p, pathlib.Path(sys.argv[2]) / f"{n}.png")
P
incus exec $C -- sh -c "rm -rf $R; mkdir -p $R/d $R/hoy $R/o"
tar -C "$D" --exclude=src --exclude=img/juntas -cf - . | incus exec $C -- tar -xf - -C $R/d
(cd "$O" && tar -cf - hoy-*.png) | incus exec $C -- tar -xf - -C $R/hoy
incus file push -q "$L" $C$R/lista.json; incus file push -q "$S/juntas.mjs" $C$R/
/home/dev/oiksys/notes/short/short.sh incus exec $C -- sh -c "cd $R && timeout 170 node juntas.mjs lista.json"
incus exec $C -- tar -C $R/o -cf - . | tar -C "$O" -xf -
incus exec $C -- rm -rf $R; rm -f "$L"
python3 "$S/../juntas.py"; du -sh "$O"; ls "$O" | wc -l
