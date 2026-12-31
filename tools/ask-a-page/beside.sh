#!/bin/bash
# A change of the place itself, tried beside the one in use, which stays open as it is until the new one has passed.
#
#     tools/ask-a-page/beside.sh make    a new container with the kit of this worktree and a copy of the folder, of the pages and of what
#                                        people wrote in them, at port 8476. After it, try.sh is for this one
#     tools/ask-a-page/beside.sh move    brings again what the one in use has, and puts the new one at its address
#     tools/ask-a-page/beside.sh back    the one before, as it was. What was made or written after the move stays in the new one
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd -P); folder=/home/dev/oiksys/notes/ask-a-page; port=8475; beside=8476; saved=$folder-before
boxes() { incus list -c n -f csv | grep -E '^oiksys-ask-a-page-[0-9]{8}$' | sort; }
of() { incus config device get "$@"; }
run() { local box=$1; shift; incus exec "$box" --user 1000 --group 1001 --env HOME=/home/ubuntu --cwd /srv/app -- "$@" < /dev/null; }
web() { of "$1" web listen | sed 's#^tcp:#http://#'; }
well() { for _ in $(seq 60); do curl -sf -o /dev/null "$(web "$1")/salud" && return; sleep 0.5; done; echo "$1 does not answer"; exit 1; }
put() { sudo -n tailscale serve --bg --https="$port" "$(web "$1")" > /dev/null; }

# The pages and what people wrote. The place that has them goes on working: each database is copied by the server that has it open.
bring() {
  local from; from=$(of "$1" place source); local to=$2
  rm -rf "$from/moving"; mkdir -p "$from/moving" "$to/vendor" "$to/before"
  run "$1" node --input-type=module -e '
    import { request } from "node:http"; import { SOCKET, pagesShown } from "/srv/app/paths.mjs";
    for (const name of pagesShown()) await new Promise((ok, no) => request({ socketPath: SOCKET, path: "/copy", method: "POST" }, (r) => { let t = ""; r.on("data", (d) => { t += d; }).on("end", () => (JSON.parse(t).error ? no(new Error(t)) : ok())); }).end(JSON.stringify({ name, to: "/srv/place/moving/" + name })));'
  [ ! -e "$to/pages" ] || { local copy; copy="$to/before/$(date +%Y-%m-%d-%H%M%S)"; mkdir "$copy"; mv "$to/pages" "$to/data" "$copy/"; }
  cp -a "$from/pages" "$to/pages"; mv "$from/moving" "$to/data"; cp -a --update=none "$from/vendor/." "$to/vendor/"
  # The versions that were made before the pages had a frame asked for their packages out of their folder.
  for page in "$to"/pages/*/; do find "$page" -path '*/dist/assets/*.js' -exec sed -i "s#/_place/vendor/#/m/$(basename "$page")/_vendor/#g" {} +; done
}

case "${1:-}" in
  make)
    # Again, it brings the kit of the one beside up to date, also if it was cut half way.
    next=$folder-next; [ "$(boxes | wc -l)" -gt 1 ] || export ASK_NEW=1
    if [ ! -e "$next-place/pages" ]; then
      rm -rf "$next" "$next-place"; cp -a "$folder" "$next"; mkdir "$next-place"; bring "$(boxes | head -1)" "$next-place"
      cp "$here/guide/agent.md" "$next/CLAUDE.md"; cp "$here/guide/page-guide.md" "$next/"
    fi
    ASK_FOLDER=$next ASK_PORT=$beside ASK_INNER=1$beside "$here/make.sh" ;;
  move)
    old=$(boxes | tail -2 | head -1); new=$(boxes | tail -1)
    [ "$old" != "$new" ] || { echo "there is only one: beside.sh make"; exit 1; }
    [ ! -e "$saved" ] || { echo "$saved is already there: it is of another move"; exit 1; }
    cp -a "$folder" "$saved"
    incus exec "$new" -- systemctl stop ask-a-page < /dev/null
    bring "$old" "$(of "$new" place source)"
    cp "$here/guide/agent.md" "$folder/CLAUDE.md"; cp "$here/guide/page-guide.md" "$folder/"
    ASK_FOLDER=$folder ASK_PORT=$port "$here/make.sh"
    well "$new"; put "$new"
    ! tailscale serve status | grep -q ":$beside " || sudo -n tailscale serve --https="$beside" off > /dev/null
    echo "· the address has the new one. To go back: tools/ask-a-page/beside.sh back" ;;
  back)
    old=$(boxes | tail -2 | head -1)
    [ -e "$saved" ] || { echo "nothing was moved"; exit 1; }
    rsync -a --delete --exclude=/herramientas --exclude=/pictures --exclude=/lo-que-hay.md "$saved/" "$folder/"
    incus exec "$old" -- systemctl restart ask-a-page ask-a-page-browser < /dev/null
    well "$old"; put "$old"
    mv "$saved" "$saved-$(date +%Y-%m-%d-%H%M%S)"
    echo "· the address has the one before" ;;
  *) sed -n 2,8p "$0"; exit 2 ;;
esac
