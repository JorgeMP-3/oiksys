#!/bin/sh
# Runs nuestra-uso.mjs in the shared browser, in the lane of the short ones.
C=oiksys-integration-20261225; S=$(cd "$(dirname "$0")" && pwd); D=$(cd "$S/.." && pwd); R=/root/hosea-nuestra-uso
incus exec $C -- sh -c "rm -rf $R; mkdir -p $R/d"
tar -C "$D" --exclude=src --exclude=img -cf - . | incus exec $C -- tar -xf - -C $R/d
incus file push -q "$S/nuestra-uso.mjs" $C$R/
/home/dev/oiksys/notes/short/short.sh incus exec $C -- sh -c "cd $R; timeout 100 node nuestra-uso.mjs"
incus exec $C -- rm -rf $R
