#!/bin/sh
# Keeps the drawings on GitHub, in a branch of their own:  sh guardar.sh "what changed"
set -e
B=JorgeMP-3/portal-drawings; W=$HOME/oiksys/worktrees/oiksys/portal-drawings; D=$(cd "$(dirname "$0")/.." && pwd)
[ -d "$W" ] || git -C "$HOME/oiksys/repos/oiksys" worktree add --orphan -b "$B" "$W"
rsync -a --delete --exclude=.git --exclude=/img --exclude=__pycache__ --exclude='/a-*.html' --exclude='/b-*.html' --exclude=/que-falla.html --exclude=/antes.html --exclude=/aprendido.html "$D/" "$W/"
mv "$W/src/README.md" "$W/README.md"
cd "$W"; git add -A; git diff --cached --quiet && { echo "nada nuevo"; exit 0; }
git commit -q -m "$1" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"; git push -q -u origin "$B"; git log -1 --format='%h %s'
