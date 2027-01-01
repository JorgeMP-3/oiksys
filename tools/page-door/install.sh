#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
box=oiksys-page-door-20261231
address=$(incus config get "$box" environment.PLACE_ADDRESS)
[[ "$address" = https://*:8477 ]]
tar -cf - *.mjs page-door.service guide.md -C ../ask-a-page/place server.mjs show.mjs routes.mjs |
  incus exec "$box" -- tar -C /srv/app -xf -
incus exec "$box" --env TRIAL_URL="$address" -- bash -ec '
  cd /srv/app
  for f in *.mjs; do node --check "$f"; done
  systemctl disable --now ask-a-page-browser
  systemctl reset-failed ask-a-page-browser
  install -m644 page-door.service /etc/systemd/system/
  mkdir -p /etc/systemd/system/{ask-a-page,page-door}.service.d
  printf "[Service]\nEnvironment=PLACE_ADDRESS=%s\n" "$TRIAL_URL" > /etc/systemd/system/page-door.service.d/address.conf
  cp /etc/systemd/system/page-door.service.d/address.conf /etc/systemd/system/ask-a-page.service.d/
  printf "[Service]\nEnvironment=PAGE_DOOR=1\n" > /etc/systemd/system/ask-a-page.service.d/door.conf
  systemctl daemon-reload
  systemctl enable page-door
  systemctl restart ask-a-page page-door
'
for _ in $(seq 40); do
  if curl -sf "$address/mcp" -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"ping"}' >/dev/null; then
    echo "$address/mcp"
    exit 0
  fi
  sleep 0.5
done
incus exec "$box" -- journalctl -u page-door -n 12 --no-pager
exit 1
