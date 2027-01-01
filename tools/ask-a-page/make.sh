#!/bin/bash
# Makes the place where a page asked of an agent is seen and tried: its folder, its container and its address. Again, it
# brings them up to date and keeps what the pages have, CLAUDE.md, lo-que-hay.md and herramientas/.
#
#     tools/ask-a-page/make.sh            from the worktree whose kit you want. With two containers, the last one (beside.sh)
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd -P); repo=$(cd "$here/../.." && pwd -P)
base=${ASK_BASE:-oiksys-ask-a-page}
box=$(incus list -c n -f csv | grep -E "^$base-[0-9]{8}$" | sort | tail -1 || true)
[ -z "${ASK_NEW:-}" ] || box=
# Where a container that is already there has its things. ASK_… gives it others.
of() { [ -n "$box" ] && incus config device get "$box" "$1" "$2" 2> /dev/null | grep . || echo "$3"; }
folder=${ASK_FOLDER:-$(of kit source /home/dev/oiksys/notes/ask-a-page)}; state=${ASK_STATE:-$(of place source "$folder-place")}
port=${ASK_PORT:-$(of link connect 8475)}; port=${port##*:}; inner=${ASK_INNER:-$(of web listen 18475)}; inner=${inner##*:}
# Only over Tailscale, at the name this machine has there.
self() { tailscale status --json | node -p "const { DNSName, TailscaleIPs } = JSON.parse(require('fs').readFileSync(0)).Self; $1"; }
address="https://$(self 'DNSName.replace(/\.$/, "")'):$port"
say() { echo "· $*"; }

if [ -z "$box" ]; then
  say "a new container"
  (cd "$repo" && box new "$base" "Las páginas que Jorge pide a un agente: donde se ven y se prueban (puerto $port)")
  box=$(incus list -c n -f csv | grep -E "^$base-[0-9]{8}$" | sort | tail -1)
  box keep "$box"
fi
[ "$(incus list "^$box$" -c s -f csv)" = RUNNING ] || incus start "$box"
incus config set "$box" limits.memory=3GiB boot.autostart=true environment.OIKSYS_SIM_DATABASE=/srv/place/cache/empty-database environment.PLACE_ADDRESS="$address"
root() { incus exec "$box" -- "$@" < /dev/null; }
as() { incus exec "$box" --user 1000 --group 1001 --env HOME=/home/ubuntu --cwd "${at:-/srv/app}" -- "$@" < /dev/null; }

say "the folder: $folder"
mkdir -p "$folder"/{herramientas,pictures,.claude} "$state"
rsync -a --delete --exclude=node_modules --exclude=dist --filter='protect /*.md' --exclude=/CLAUDE.md --exclude=/lo-que-hay.md --exclude=/herramientas --exclude=/pictures \
  --exclude=/.claude --exclude=/devkit --exclude=/inside --exclude=/show --exclude=/reset --exclude=/company.json "$repo/devkit/" "$folder/"
cp "$here/company.json" "$folder/"
for command in devkit inside show reset; do
  sed "s/CONTAINER/$box/g; s#STATE#$state#g; s#BRIEF#${ASK_BRIEF:-$folder-brief}#g" "$here/host/$command" > "$folder/$command.new"
  chmod 755 "$folder/$command.new"; mv "$folder/$command.new" "$folder/$command"
done
echo '{ "permissions": { "deny": ["Bash(git:*)", "Bash(gh:*)", "Bash(node:*)", "Bash(pnpm:*)", "Bash(npm:*)", "Bash(npx:*)"] } }' > "$folder/.claude/settings.json"

say "Node and the browser"
root sh -c 'command -v node > /dev/null' || {
  tar -C /opt --exclude=node/lib/node_modules/@openai -cf - node | incus exec "$box" -- tar -xf - -C /opt
  root sh -c 'ln -sf /opt/node/bin/node /usr/local/bin/node; ln -sf /opt/node/bin/pnpm /usr/local/bin/pnpm; systemctl disable --now docker.service docker.socket containerd.service unattended-upgrades 2> /dev/null; true'
}
root sh -c 'for one in app kit place; do [ -d /srv/$one ] || install -d -o ubuntu -g ubuntu /srv/$one; done'
tar -C "$here" --exclude=node_modules -cf - place pages company.json -C "$repo/public/_frame/v1" fonts | incus exec "$box" -- sh -c '
  rm -rf /srv/app/new && mkdir /srv/app/new && tar --no-same-owner -xf - -C /srv/app/new && cd /srv/app/new && for one in place/*.mjs; do node --check $one || exit 1; done && cp -r place/. ../ && rm -rf ../pages ../fonts && mv pages fonts ../ && rm -rf /srv/app/new && chown -R ubuntu:ubuntu /srv/app'
as pnpm install --ignore-scripts --silent
root sh -c 'ls /home/ubuntu/.cache/ms-playwright/chromium_headless_shell-* > /dev/null 2>&1' || {
  root node /srv/app/node_modules/playwright-core/cli.js install-deps chromium > /dev/null
  as node /srv/app/node_modules/playwright-core/cli.js install chromium-headless-shell > /dev/null
}

say "what it shares with this machine"
# The kit goes read only: what runs in there cannot change the commands or the instructions that the agent follows out here.
device() {
  if [ "$(incus config device get "$box" "$1" "${3%%=*}" 2> /dev/null)" = "${3#*=}" ]; then return; fi
  incus config device remove "$box" "$1" > /dev/null 2>&1 || true
  incus config device add "$box" "$@" > /dev/null
}
# One that changes of folder: the outer one cannot leave while the inner ones are in it.
if [ "$(of kit source "$folder")" != "$folder" ]; then
  root systemctl stop ask-a-page ask-a-page-browser
  for one in kit-pages kit-pictures kit; do incus config device remove "$box" $one > /dev/null; done
fi
device kit disk source="$folder" path=/srv/kit readonly=true shift=true
device kit-pages disk source="$folder/herramientas" path=/srv/kit/herramientas shift=true
device kit-pictures disk source="$folder/pictures" path=/srv/kit/pictures shift=true
device place disk source="$state" path=/srv/place shift=true
device web proxy listen=tcp:127.0.0.1:"$inner" connect=tcp:127.0.0.1:4393
# So that try.sh opens the real address from inside: its certificate and the way in are tried too.
device link proxy listen=tcp:127.0.0.2:"$port" connect=tcp:"$(self 'TailscaleIPs[0]')":"$port" bind=instance
as sh -c 'ln -sfn /srv/app/node_modules /srv/place/node_modules'

say "the packages of the two kinds of page, for ./devkit crear without the network"
warm() {
  as sh -c "cd /srv/kit/templates/$1 && stamp=/srv/place/cache/$1-\$(cat pnpm-lock.yaml /srv/app/vendor.mjs ../../ui/vite.mjs | sha256sum | cut -c1-12)
    [ -e \$stamp ] && exit; at=/srv/kit/herramientas/.warm-$1; rm -rf \$at; cp -r . \$at && cd \$at && pnpm install --frozen-lockfile --silent && node /srv/app/vendor.mjs . && mkdir -p /srv/place/cache && touch \$stamp
    code=\$?; rm -rf \$at; exit \$code"
}
warm light-tool & first=$!
warm full-module & second=$!
as sh -c 'mkdir -p /srv/place/cache && node empty-database.mjs'
wait $first; wait $second
say "the tests of the server of the template, for each kind of page that keeps data"
as sh -c 'at=/srv/kit/herramientas/.warm-tests; rm -rf $at; cp -r /srv/kit/templates/full-module $at && cd $at && node --input-type=module -e "const { prepare } = await import(\"/srv/kit/bin/prepare.mjs\"); prepare(process.cwd());" && pnpm install --frozen-lockfile --offline --silent && node /srv/app/server-tests.mjs .; code=$?; rm -rf $at; exit $code'

say "the address"
root sh -c 'install -m 644 /srv/app/ask-a-page*.service /etc/systemd/system/ && systemctl daemon-reload && systemctl enable -q ask-a-page ask-a-page-browser && systemctl restart ask-a-page ask-a-page-browser'
tailscale serve status | grep ":$port " > /dev/null || sudo -n tailscale serve --bg --https="$port" "http://127.0.0.1:$inner" > /dev/null
for _ in $(seq 40); do curl -sf -o /dev/null "http://127.0.0.1:$inner/salud" && break; sleep 0.5; done
curl -sf -o /dev/null "http://127.0.0.1:$inner/salud" || { root journalctl -u ask-a-page -n 30 --no-pager; exit 1; }

if [ -z "${ASK_SKIP_SEED:-}" ] && [ -z "$(find "$folder/herramientas" -mindepth 1 -maxdepth 1 -not -name '.*')" ]; then
  say "the two pages that are there from the beginning"
  "$folder/reset" --first
fi
say "ready: $address/"
