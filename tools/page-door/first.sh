#!/bin/bash
set -euo pipefail
kit=/home/dev/oiksys/notes/page-door-20261231/kit
name=mis-clientes-de-diseno
if [ ! -e "$kit-place/pages/$name/state.json" ]; then
  [ -d "$kit/herramientas/$name" ] || "$kit/devkit" crear "$name" --titulo "Mis clientes de diseño"
  # This seed uses bff.clientes. The optional block from the current template requires bff.my-clients.
  rm -f "$kit/herramientas/$name/src/home-block.tsx"
  "$kit/reset" --first
fi
