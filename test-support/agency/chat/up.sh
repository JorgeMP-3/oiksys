#!/bin/bash
# Inside the agency. Updating does not reset the conversation or any grant.
set -euo pipefail
cd /srv/agency-chat
umask 077
mkdir -p data
exec 9>data/lock
flock 9
if [ ! -s data/client.json ]; then
  python3 -I - > data/client.new <<'PY'
import json, secrets
print(json.dumps(dict(client_id=secrets.token_hex(12), client_secret=secrets.token_urlsafe(36))))
PY
  mv data/client.new data/client.json
fi
if [ ! -s data/server.crt ]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj '/CN=Canales Lab' -addext keyUsage=critical,keyCertSign,cRLSign \
    -keyout data/root.key -out data/root.crt 2>/dev/null
  openssl req -newkey rsa:2048 -nodes -subj '/CN=mcp.canales.tejado.test' -keyout data/server.key -out data/server.csr 2>/dev/null
  openssl x509 -req -in data/server.csr -CA data/root.crt -CAkey data/root.key -CAcreateserial -days 3650 \
    -extfile <(printf 'subjectAltName=DNS:mcp.canales.tejado.test,DNS:canales.tejado.test\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nauthorityKeyIdentifier=keyid\n') \
    -out data/server.crt.new 2>/dev/null
  mv data/server.crt.new data/server.crt
fi
./control init "$1"
install -m 644 agency-chat.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable -q agency-chat
systemctl restart agency-chat
for _ in {1..20}; do
  if curl -fsS -o /dev/null http://127.0.0.1:28499/ 2>/dev/null &&
    curl -fsS -o /dev/null --cacert data/root.crt --resolve mcp.canales.tejado.test:18499:172.17.0.1 \
      https://mcp.canales.tejado.test:18499/.well-known/oauth-authorization-server; then
    echo "Canales is ready."
    exit 0
  fi
  sleep .5
done
echo "Check systemctl status agency-chat."
exit 1
