#!/bin/sh
# Pictures of the pages, and what is wrong in them, in one turn of the shared browser, by the lane of the short ones (under five minutes).
#   fotos.sh GROUP file[~hash]:name:width:height:dark|light[:whole] ...
# e.g. fotos.sh clientes clientes.html:lista:3440:1409:dark clientes.html:lista-l:1440:900:light
# The pictures end in portal/fotos/GROUP/name.png. It also says which texts stand out too little, what sticks out of the window, and the errors of the page.
[ $# -lt 2 ] && { sed -n '2,5p' "$0"; exit 1; }
G=$1; shift
C=oiksys-integration-20261225; S=$(cd "$(dirname "$0")" && pwd); D=$(cd "$S/../.." && pwd); O=$D/../fotos/$G; R=/root/hosea-$G
mkdir -p "$O"
incus exec $C -- sh -c "rm -rf $R; mkdir -p $R/d $R/o"
tar -C "$D" --exclude=src -cf - . | incus exec $C -- tar -xf - -C $R/d
incus file push -q "$S/shot.mjs" "$S/contraste.mjs" $C$R/
/home/dev/oiksys/notes/short/short.sh incus exec $C -- sh -c "cd $R; timeout 100 node shot.mjs $* & timeout 100 node contraste.mjs $* & wait"
incus exec $C -- tar -C $R/o -cf - . | tar -C "$O" -xf -
incus exec $C -- rm -rf $R
echo "$O"
