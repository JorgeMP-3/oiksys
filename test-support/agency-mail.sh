#!/bin/bash
# agency-mail.sh CONTAINER PORT: gives the invented agency, or a copy of it, a mail server of its own, and installs Buzón to read it.
# On the host, from a checkout of `integration`. PORT: a free one of the tailnet, where its people open their mail.
# Again, it takes what is new and loses no letter. How it is made and what each person does afterwards: test-support/agency/mail/README.md
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/agency/mail"; C=${1:-} PORT=${2:-} AT=/srv/agency-mail
[[ $# = 2 && $C =~ ^[a-zA-Z0-9][a-zA-Z0-9-]*$ && $PORT =~ ^[1-9][0-9]{3}$ ]] || { sed -n '2,4s/^# //p' "../../$(basename "$0")"; exit 2; }
inside() { incus exec "$C" -- "$@"; }
stop() { echo "STOPPED: $*"; exit 1; }
inside grep -q '"Agencia Tejado"' /var/lib/oiksys/site/site.json || stop "$C is not the invented agency. Nothing was touched."
inside sh -c 'test ! -e /var/lib/oiksys/maintenance && flock -n /run/lock/oiksys.lock true' || stop "$C is being updated. Nothing was touched."
NAME=$(tailscale status --json | python3 -I -c 'import json, sys; print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))') PAGE=https://$NAME:$PORT/ HERE=127.0.0.1:$((PORT + 30000))
serves() { tailscale serve status --json | python3 -I -c 'import json, sys; web = json.load(sys.stdin).get("Web") or {}; print(*[one.get("Proxy") for at, said in web.items() if at.endswith(":" + sys.argv[1]) for one in said["Handlers"].values()])' "$PORT"; }
# The port has to be free, or already ours: with another program behind it, nothing begins.
MINE=$(incus config device get "$C" agency-mail listen 2> /dev/null || true)
[ -z "$MINE" ] || [ "$MINE" = "tcp:$HERE" ] || stop "the mail of $C is already in port $((${MINE##*:} - 30000)). Nothing was touched."
[ -n "$MINE" ] || [ -z "$(serves)$(ss -Hltn "src $HERE")" ] || stop "port $PORT is of another program. Nothing was touched."

echo "== The mail"
tar --exclude=./data --exclude=./.gitignore -cf - . | inside bash -c "mkdir -p $AT && tar -xf - --no-same-owner -C $AT" && inside bash $AT/up.sh
echo "== Its page"
[ -n "$MINE" ] || incus config device add "$C" agency-mail proxy "listen=tcp:$HERE" connect=tcp:127.0.0.1:18485 > /dev/null
[ -n "$(serves)" ] || sudo tailscale serve --bg --https="$PORT" "http://$HERE" > /dev/null
curl -fsS -m 20 -o /dev/null "$PAGE" || stop "$PAGE does not answer"; echo "$PAGE"
echo "== Buzón"
if inside test -d /var/lib/oiksys/applications/mail; then echo "It is already installed."; else
  # It restarts the portal, so it waits for its turn. Without a digest: the installer compares it with the release that is running.
  $(command -v box > /dev/null && echo box turn) incus exec "$C" --cwd /srv/oiksys -- deploy/server/oiksys add-app deploy/mail --roles admin member --outside imaps://correo.tejado.test --private-outside
fi
echo "== Its people"
inside docker exec -i oiksys-portal-1 node --input-type=module - "$PAGE" < portal.mjs
