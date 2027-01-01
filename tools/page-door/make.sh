#!/bin/bash
# Keep the entire trial separate from the terminal trial, even on a second run.
set -euo pipefail
cd "$(dirname "$0")"
export ASK_SKIP_SEED=1 ASK_BASE=oiksys-page-door ASK_PORT=8477 ASK_INNER=18477
export ASK_FOLDER=/home/dev/oiksys/notes/page-door-20261231/kit
export ASK_STATE=$ASK_FOLDER-place
mkdir -p "$(dirname "$ASK_FOLDER")/empty"
../ask-a-page/make.sh
./first.sh
./install.sh
