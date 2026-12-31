#!/bin/bash
# agency-telegram.sh CONTAINER PORT [OUTSIDE]
# Put «Bolsillo de prueba» in the invented agency or update it. OUTSIDE is the port of a copy.
# Run on the host. See test-support/agency/telegram/README.md for the client and rehearsal.
#
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/agency/telegram"; C=${1:-} PORT=${2:-} OUT=${3:-${2:-}} AT=/srv/agency-telegram
[[ $# -ge 2 && $# -le 3 && $C =~ ^[a-zA-Z0-9][a-zA-Z0-9-]*$ && $PORT =~ ^[1-9][0-9]{3}$ && $OUT =~ ^[1-9][0-9]{3}$ ]] || { sed -n '2,5s/^# //p' "../../$(basename "$0")"; exit 2; }
inside() { incus exec "$C" -- "$@"; }
stop() { echo "STOPPED: $*"; exit 1; }
inside grep -q '"Agencia Tejado"' /var/lib/oiksys/site/site.json || stop "$C is not the invented agency. Nothing was touched."
inside sh -c 'test ! -e /var/lib/oiksys/maintenance && flock -n /run/lock/oiksys.lock true' || stop "$C is being updated. Nothing was touched."
NAME=$(tailscale status --json | python3 -I -c 'import json, sys; print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))') IP=$(tailscale ip -4 | head -1)
[ "$OUT" = "$PORT" ] && HERE=127.0.0.1:3$PORT || HERE=127.0.0.1:4$PORT
serves() { tailscale serve status --json | python3 -I -c 'import json, sys; web = json.load(sys.stdin).get("Web") or {}; print(*[one.get("Proxy") for at, said in web.items() if at.endswith(":" + sys.argv[1]) for one in said["Handlers"].values()])' "$OUT"; }
# The port has to be free, or already of this service: with another program behind it, nothing begins.
device() { incus config device get "$C" "$1" "$2" 2> /dev/null || true; }
if [ "$(device "web$PORT" connect)" = tcp:127.0.0.1:28500 ]; then [ "$(device "web$PORT" listen)" = "tcp:$HERE" ] || stop "the service of $C has another port outside. Nothing was touched."
else [ -z "$(device "web$PORT" listen)$(device "tail$PORT" listen)$(serves)$(ss -Hltn "src $HERE")" ] || stop "port $PORT or $OUT is of another program. Nothing was touched."; fi

[ -z "$(serves)" ] || [ "$(serves)" = "http://$HERE" ] || stop "port $OUT has a different destination"
tar -cf - --transform='s|^telegram/||' -C .. telegram/{bot.py,formatting.py,server.py,views.py,es.json,control,up.sh,agency-telegram.service,style.css,phone.js,check.py} \
  marta-gil.png luis-pardo.png nora-vidal.png bea-soto.png |
  inside bash -c "mkdir -p $AT && tar -xf - --no-same-owner -C $AT"
inside bash "$AT/up.sh" "https://$NAME:$OUT" "$C"
echo "== Its page"
[ -n "$(device "web$PORT" listen)" ] || incus config device add "$C" "web$PORT" proxy "listen=tcp:$HERE" connect=tcp:127.0.0.1:28500 > /dev/null
[ -n "$(serves)" ] || sudo tailscale serve --bg --https="$OUT" "http://$HERE" > /dev/null
# The agency reaches its own addresses from inside through tail@.
[ -n "$(device "tail$PORT" listen)" ] || incus config device add "$C" "tail$PORT" proxy bind=instance "listen=tcp:127.0.0.3:$PORT" "connect=tcp:$IP:$OUT" > /dev/null
inside sh -c "test ! -e /etc/systemd/system/tail@.socket || systemctl enable -q --now tail@$PORT.socket"
curl -fsS -m 20 -o /dev/null "https://$NAME:$OUT/" || stop "https://$NAME:$OUT/ does not answer"; echo "https://$NAME:$OUT/"
