#!/bin/sh
# The kit, inside the container. `crear` also leaves the packages of the page in place, without the network.
[ "$1" = crear ] || exec node /srv/kit/bin/devkit.mjs "$@"
out=$(node /srv/kit/bin/devkit.mjs "$@" 2>&1) || { echo "$out"; exit 1; }
shift
while [ $# -gt 0 ]; do case "$1" in --titulo|--alcance) shift ;; --completo) full=1 ;; --*) ;; *) name=$1 ;; esac; shift; done
cd "/srv/kit/herramientas/$name" && out=$(pnpm install --frozen-lockfile --offline 2>&1) || { echo "$out"; exit 1; }
[ -z "$full" ] || cp /srv/app/steps.example.mjs steps.mjs
echo "Hecha y lista para trabajar: herramientas/$name (con sus paquetes)."
echo "Rellena en oiksys-modulo.json para qué sirve (descripcion) y quién la pide (dueno). Para enseñarla: ./show $name"
[ -z "$full" ] || echo "steps.mjs dice cómo se usa, paso a paso: cámbialo con la página. ./show lo hace en una copia antes de enseñarla."
