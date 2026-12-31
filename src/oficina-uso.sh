#!/bin/sh
# Runs oficina-uso.mjs in the shared browser, in the lane of the short ones. Its pictures end in portal/fotos/oficina.
C=oiksys-integration-20261225; S=$(cd "$(dirname "$0")" && pwd); D=$(cd "$S/.." && pwd); R=/root/hosea-oficina-uso
incus exec $C -- sh -c "rm -rf $R; mkdir -p $R/d"
tar -C "$D" --exclude=src --exclude=img -cf - . | incus exec $C -- tar -xf - -C $R/d
incus file push -q "$S/oficina-uso.mjs" $C$R/
/home/dev/oiksys/notes/short/short.sh incus exec $C -- sh -c "cd $R; timeout 100 node oficina-uso.mjs"
incus exec $C -- sh -c "cd $R; tar -cf - *.png" | tar -C "$D/../fotos/oficina" -xf -
incus exec $C -- rm -rf $R
