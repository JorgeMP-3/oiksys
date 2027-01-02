#!/usr/bin/env bash
# From the task worktree. Only the new box gets Node, packages and browsers.
set -euo pipefail
mode=${1:-check}
case "$mode" in
  check|open) ;;
  *) echo "Usage: bash tools/shared-page-trial/run.sh [check|open]" >&2; exit 2 ;;
esac
cd "$(dirname "$0")/../.."
cases="$HOME/oiksys/notes/night-0101/page-look/lab/cases"
test -f "$cases/r1-claude-meeting/App.tsx"
trial=tools/shared-page-trial
container=$(box new "oiksys-page-trial-p$$" "Shared page trial in isolation")
trap 'box remove "$container"' EXIT
trap 'exit 130' INT TERM
inside() { incus exec "$container" --cwd "/srv/app/$trial" -- "$@"; }

incus exec "$container" -- mkdir -p /srv/app /srv/cases
tar --exclude=node_modules --exclude=dist -cf - "$trial" deploy/rebuild/draft devkit/ui/src/cn.ts devkit/ui/tokens-shell.css |
  incus exec "$container" -- tar -C /srv/app -xf -
(
  cd "$cases"
  shopt -s nullglob
  tar -cf - r[12]-*/{App.tsx,es.ts,logic.ts,data.ts}
) | incus exec "$container" -- tar -C /srv/cases -xf -

inside curl -fsSLo /srv/node.tar.xz https://nodejs.org/dist/v24.24.0/node-v24.24.0-linux-x64.tar.xz
echo "e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17  /srv/node.tar.xz" | inside sha256sum -c -
inside tar -C /usr/local --strip-components=1 -xf /srv/node.tar.xz
inside npm ci --ignore-scripts --no-audit --no-fund

if [ "$mode" = open ]; then
  incus config device add "$container" trial proxy listen=tcp:127.0.0.1:4387 connect=tcp:127.0.0.1:4387
  inside node server.mjs
else
  inside node node_modules/playwright-core/cli.js install --with-deps chromium --only-shell firefox webkit
  box turn incus exec "$container" --cwd "/srv/app/$trial" -- bash offline.sh
fi
