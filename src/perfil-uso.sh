#!/bin/sh
# Runs perfil-uso.mjs in the shared browser, in the lane of the short ones.
C=oiksys-integration-20261225; S=$(cd "$(dirname "$0")" && pwd); D=$(cd "$S/.." && pwd); R=/root/hosea-perfil-uso
incus exec $C -- sh -c "rm -rf $R; mkdir -p $R/d $R/o"
tar -C "$D" --exclude=src -cf - . | incus exec $C -- tar -xf - -C $R/d
incus file push -q "$S/perfil-uso.mjs" $C$R/
/home/dev/oiksys/notes/short/short.sh incus exec $C -- sh -c "cd $R; timeout 100 node perfil-uso.mjs"
incus exec $C -- rm -rf $R
