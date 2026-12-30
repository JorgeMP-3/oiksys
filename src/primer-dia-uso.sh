#!/bin/sh
# Runs primer-dia-uso.mjs in the shared browser, in the lane of the short ones.
C=oiksys-integration-20261225; S=$(cd "$(dirname "$0")" && pwd); D=$(cd "$S/.." && pwd); R=/root/hosea-primer-dia-uso
incus exec $C -- sh -c "rm -rf $R; mkdir -p $R/d"
tar -C "$D" --exclude=src -cf - . | incus exec $C -- tar -xf - -C $R/d
incus file push -q "$S/primer-dia-uso.mjs" $C$R/
/home/dev/oiksys/notes/short/short.sh incus exec $C -- sh -c "cd $R; timeout 100 node primer-dia-uso.mjs"
incus exec $C -- rm -rf $R
