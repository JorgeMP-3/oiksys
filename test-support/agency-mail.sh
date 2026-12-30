#!/bin/bash
# agency-mail.sh CONTAINER PORT [OUTSIDE]: gives the invented agency a mail server of its own, and installs Buzón to read it.
# On the host, from a checkout of `integration`. PORT: a free one of the tailnet, where its people open their mail. OUTSIDE: in a copy of the agency,
# which keeps inside the addresses of the first one, the free port that leads to the copy.
# Again, it takes what is new and loses no letter. How it is made and what each person does afterwards: test-support/agency/mail/README.md
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/agency/mail"; C=${1:-} PORT=${2:-} OUT=${3:-${2:-}} AT=/srv/agency-mail
[[ $# -ge 2 && $# -le 3 && $C =~ ^[a-zA-Z0-9][a-zA-Z0-9-]*$ && $PORT =~ ^[1-9][0-9]{3}$ && $OUT =~ ^[1-9][0-9]{3}$ ]] || { sed -n '2,5s/^# //p' "../../$(basename "$0")"; exit 2; }
inside() { incus exec "$C" -- "$@"; }
stop() { echo "STOPPED: $*"; exit 1; }
inside grep -q '"Agencia Tejado"' /var/lib/oiksys/site/site.json || stop "$C is not the invented agency. Nothing was touched."
inside sh -c 'test ! -e /var/lib/oiksys/maintenance && flock -n /run/lock/oiksys.lock true' || stop "$C is being updated. Nothing was touched."
NAME=$(tailscale status --json | python3 -I -c 'import json, sys; print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))') IP=$(tailscale ip -4 | head -1)
[ "$OUT" = "$PORT" ] && HERE=127.0.0.1:3$PORT || HERE=127.0.0.1:4$PORT
serves() { tailscale serve status --json | python3 -I -c 'import json, sys; web = json.load(sys.stdin).get("Web") or {}; print(*[one.get("Proxy") for at, said in web.items() if at.endswith(":" + sys.argv[1]) for one in said["Handlers"].values()])' "$OUT"; }
# The port has to be free, or already of this mail: with another program behind it, nothing begins.
device() { incus config device get "$C" "$1" "$2" 2> /dev/null || true; }
if [ "$(device "web$PORT" connect)" = tcp:127.0.0.1:18485 ]; then [ "$(device "web$PORT" listen)" = "tcp:$HERE" ] || stop "the mail of $C has another port outside. Nothing was touched."
else [ -z "$(device "web$PORT" listen)$(device "tail$PORT" listen)$(serves)$(ss -Hltn "src $HERE")" ] || stop "port $PORT or $OUT is of another program. Nothing was touched."; fi

echo "== The mail"
tar --exclude=./data --exclude=./.gitignore -cf - . | inside bash -c "mkdir -p $AT && tar -xf - --no-same-owner -C $AT" && inside bash $AT/up.sh
echo "== Its page"
[ -n "$(device "web$PORT" listen)" ] || incus config device add "$C" "web$PORT" proxy "listen=tcp:$HERE" connect=tcp:127.0.0.1:18485 > /dev/null
[ -n "$(serves)" ] || sudo tailscale serve --bg --https="$OUT" "http://$HERE" > /dev/null
# The agency reaches its own addresses from inside through tail@.
[ -n "$(device "tail$PORT" listen)" ] || incus config device add "$C" "tail$PORT" proxy bind=instance "listen=tcp:127.0.0.3:$PORT" "connect=tcp:$IP:$OUT" > /dev/null
inside sh -c "test ! -e /etc/systemd/system/tail@.socket || systemctl enable -q --now tail@$PORT.socket"
curl -fsS -m 20 -o /dev/null "https://$NAME:$OUT/" || stop "https://$NAME:$OUT/ does not answer"; echo "https://$NAME:$OUT/"
echo "== Buzón"
if inside test -d /var/lib/oiksys/applications/mail; then echo "It is already installed."; else
  # It restarts the portal, so it waits for its turn. Without a digest: the installer compares it with the release that is running.
  $(command -v box > /dev/null && echo box turn) incus exec "$C" --cwd /srv/oiksys -- deploy/server/oiksys add-app deploy/mail --roles admin member --outside imaps://correo.tejado.test --private-outside
fi
echo "== Its people"
inside docker exec -i oiksys-portal-1 node --input-type=module - "https://$NAME:$PORT/" < portal.mjs
