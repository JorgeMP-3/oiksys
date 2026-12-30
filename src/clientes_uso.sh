#!/bin/sh
# Runs clientes_uso.mjs in the shared browser, in its turn, as fotos/fotos.sh does.
C=oiksys-integration-20261225; S=$(cd "$(dirname "$0")" && pwd); D=$(cd "$S/.." && pwd); R=/root/hosea-clientes-uso
incus exec $C -- sh -c "rm -rf $R; mkdir -p $R/d"
tar -C "$D" -cf - clientes.html aplicaciones.html cliente.html cliente-nuevo.html index.html archivo.woff2 mono.woff2 | incus exec $C -- tar -xf - -C $R/d
incus file push -q "$S/clientes_uso.mjs" $C$R/
/home/dev/oiksys/notes/short/short.sh incus exec $C -- sh -c "cd $R; timeout 100 node clientes_uso.mjs"
incus exec $C -- sh -c "cd $R; tar -cf - *.png" | tar -C "$D/../fotos/clientes" -xf -
incus exec $C -- rm -rf $R
