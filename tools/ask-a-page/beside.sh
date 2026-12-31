#!/bin/bash
# A change of the place itself, tried beside the one in use, which stays open as it is until the new one has passed.
#
#     tools/ask-a-page/beside.sh make    a new container with the kit of this worktree and a copy of the folder, of the pages and of what
#                                        people wrote in them, at port 8476. After it, try.sh is for this one
#     tools/ask-a-page/beside.sh move    brings again what the one in use has, and puts the new one at its address
#     tools/ask-a-page/beside.sh back    the one before, as it was. What was made or written after the move stays in the new one
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd -P); folder=/home/dev/oiksys/notes/ask-a-page; port=8475; beside=8476; saved=$folder-before
# The one in use is the one that the address goes to. The other is the last one that was made, if it is not that one.
boxes() { incus list -c n -f csv | grep -E '^oiksys-ask-a-page-[0-9]{8}$' | sort; }
of() { incus config device get "$@"; }
run() { local box=$1; shift; incus exec "$box" --user 1000 --group 1001 --env HOME=/home/ubuntu --cwd /srv/app -- "$@" < /dev/null; }
web() { of "$1" web listen | sed 's#^tcp:#http://#'; }
well() { for _ in $(seq 60); do curl -sf -o /dev/null "$(web "$1")/salud" && return; sleep 0.5; done; echo "$1 does not answer"; exit 1; }
live() { local at box; at=$(tailscale serve status | grep -A1 ":$port " | grep -o '127.0.0.1:[0-9]*'); for box in $(boxes); do [ "$(web "$box")" != "http://$at" ] || echo "$box"; done; }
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
    old=$(live); next=$folder-next; [ -n "$old" ] || { echo "nothing answers at $port"; exit 1; }
    new=$(boxes | tail -1); [ "$new" != "$old" ] || { new=; export ASK_NEW=1; }
    if [ -z "$new" ] || ! of "$new" place source 2> /dev/null | grep . > /dev/null; then
      state=$folder-place-$(date +%Y-%m-%d-%H%M); inner=18475; while ss -ltn | grep ":$inner " > /dev/null; do inner=$((inner + 1)); done
      rm -rf "$next"; mkdir "$state"; bring "$old" "$state"; export ASK_STATE="$state" ASK_INNER="$inner"
    fi
    [ -e "$next" ] || { cp -a "$folder" "$next"; cp "$here/guide/agent.md" "$next/CLAUDE.md"; cp "$here/guide/page-guide.md" "$next/"; }
    ASK_FOLDER=$next ASK_PORT=$beside "$here/make.sh" ;;
  move)
    old=$(live); new=$(boxes | tail -1)
    [ -n "$old" ] && [ "$old" != "$new" ] || { echo "there is none beside: beside.sh make"; exit 1; }
    [ ! -e "$saved" ] || mv "$saved" "$saved-$(date +%Y-%m-%d-%H%M%S)" # of a move before
    cp -a "$folder" "$saved"
    incus exec "$new" -- systemctl stop ask-a-page < /dev/null
    bring "$old" "$(of "$new" place source)"
    cp "$here/guide/agent.md" "$folder/CLAUDE.md"; cp "$here/guide/page-guide.md" "$folder/"
    ASK_FOLDER=$folder ASK_PORT=$port "$here/make.sh"
    well "$new"; put "$new"
    sudo -n tailscale serve --https="$beside" off > /dev/null 2>&1 || true
    echo "· the address has the new one. To go back: tools/ask-a-page/beside.sh back" ;;
  back)
    [ -e "$saved" ] || { echo "nothing was moved"; exit 1; }
    old=$(grep -o 'oiksys-ask-a-page-[0-9]*' "$saved/show" | head -1) # the one that its commands were for
    rsync -a --delete --exclude=/herramientas --exclude=/pictures --exclude=/lo-que-hay.md "$saved/" "$folder/"
    incus exec "$old" -- systemctl restart ask-a-page ask-a-page-browser < /dev/null
    well "$old"; put "$old"
    mv "$saved" "$saved-$(date +%Y-%m-%d-%H%M%S)"
    echo "· the address has the one before" ;;
  *) sed -n 2,8p "$0"; exit 2 ;;
esac
