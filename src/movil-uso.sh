#!/bin/sh
# Runs movil-uso.mjs in the shared browser, in the lane of the short ones. Its pictures end in portal/fotos/movil. Only some pages: sh movil-uso.sh cliente.html perfil.html
C=oiksys-integration-20261225; S=$(cd "$(dirname "$0")" && pwd); D=$(cd "$S/.." && pwd); R=/root/hosea-movil-uso
incus exec $C -- sh -c "rm -rf $R; mkdir -p $R/d"
tar -C "$D" --exclude=src --exclude=img -cf - . | incus exec $C -- tar -xf - -C $R/d
incus file push -q "$S/movil-uso.mjs" $C$R/
/home/dev/oiksys/notes/short/short.sh incus exec $C -- sh -c "cd $R; timeout 100 node movil-uso.mjs $*"
incus exec $C -- sh -c "cd $R; tar -cf - *.png" | tar -C "$D/../fotos/movil" -xf -
incus exec $C -- rm -rf $R
