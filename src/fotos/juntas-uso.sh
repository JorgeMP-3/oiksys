#!/bin/sh
# Uses juntas.html like its reader: sh juntas-uso.sh
C=oiksys-integration-20261225; S=$(cd "$(dirname "$0")" && pwd); R=/root/hosea-juntas-uso
incus exec $C -- sh -c "rm -rf $R; mkdir -p $R/d"; tar -C "$S/../.." --exclude=src -cf - . | incus exec $C -- tar -xf - -C $R/d; incus file push -q "$S/juntas-uso.mjs" $C$R/
/home/dev/oiksys/notes/short/short.sh incus exec $C -- sh -c "cd $R && timeout 80 node juntas-uso.mjs"; incus exec $C -- rm -rf $R
