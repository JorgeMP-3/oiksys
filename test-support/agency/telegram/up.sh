#!/bin/bash
# Inside the agency. Updating does not reset the conversation or the bot.
set -euo pipefail
cd /srv/agency-telegram
umask 077
mkdir -p data
exec 9>data/lock
flock 9
if [ ! -s data/server.crt ]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj '/CN=Phone Lab' -addext keyUsage=critical,keyCertSign,cRLSign \
    -keyout data/root.key -out data/root.crt 2>/dev/null
  openssl req -newkey rsa:2048 -nodes -subj '/CN=telegram.tejado.test' -keyout data/server.key -out data/server.csr 2>/dev/null
  openssl x509 -req -in data/server.csr -CA data/root.crt -CAkey data/root.key -CAcreateserial -days 3650 \
    -extfile <(printf 'subjectAltName=DNS:telegram.tejado.test\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nauthorityKeyIdentifier=keyid\n') \
    -out data/server.crt.new 2>/dev/null
  mv data/server.crt.new data/server.crt
fi
./control init "$1" "${2:-$(hostname)}"
install -m 644 agency-telegram.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable -q agency-telegram
systemctl restart agency-telegram
for _ in {1..20}; do
  if curl -fsS -o /dev/null http://127.0.0.1:28500/ 2>/dev/null &&
    curl -fsS -o /dev/null --cacert data/root.crt --resolve telegram.tejado.test:18500:172.17.0.1 \
      https://telegram.tejado.test:18500/health; then
    echo "Phone is ready."
    exit 0
  fi
  sleep .5
done
echo "Check systemctl status agency-telegram."
exit 1
