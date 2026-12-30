#!/bin/bash
# up.sh: inside the container of the agency, in this folder. It starts the invented mail, fills it the first time, and says to OikSys where it is.
# Again: it takes what changed here and loses no letter. What it keeps is in ./data, outside OikSys, so an update of the portal does not touch it.
set -euo pipefail
cd "$(dirname "$0")"; umask 077; NAME=correo.tejado.test GATE=172.17.0.1; mkdir -p data/{mail,state,web,cert,config}
exec 9> data/lock; flock 9 # One at a time.
if [ ! -e data/cert/server.crt ]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=Autoridad inventada de Agencia Tejado" -addext keyUsage=critical,keyCertSign,cRLSign -keyout data/cert/root.key -out data/cert/root.crt 2>/dev/null
  openssl req -newkey rsa:2048 -nodes -subj "/CN=$NAME" -keyout data/cert/server.key -out data/cert/server.csr 2>/dev/null
  openssl x509 -req -in data/cert/server.csr -CA data/cert/root.crt -CAkey data/cert/root.key -CAcreateserial -days 3650 -extfile <(printf "subjectAltName=DNS:$NAME\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nauthorityKeyIdentifier=keyid\n") -out data/cert/server.crt.new 2>/dev/null
  mv data/cert/server.crt.new data/cert/server.crt
fi
# A key for each mailbox, made here the first time. They are of nobody and open nothing else.
[ -s data/keys.json ] || python3 -I - > data/keys.new <<'P'
import json, secrets
key = lambda: "-".join("".join(secrets.choice("abcdefghijkmnpqrstuvwxyz") for _ in range(4)) for _ in range(4))
people = json.load(open("letters.json"))["people"]
print(json.dumps({**{one: {"name": name, "address": one + "@tejado.test", "key": key()} for one, name in people.items()}, "out": {"name": "Fuera de la agencia", "address": "fuera@tejado.test", "key": key()}}, ensure_ascii=False))
P
[ ! -s data/keys.new ] || mv data/keys.new data/keys.json
cp config/* data/config/
if [ ! -s data/config/postfix-accounts.cf ]; then
  python3 -I -c 'import json; [print(one["address"], one["key"]) for one in json.load(open("data/keys.json")).values()]' | while read -r address key; do echo "$address|{SHA512-CRYPT}$(openssl passwd -6 -stdin <<< "$key")"; done > data/config/accounts.new
  mv data/config/accounts.new data/config/postfix-accounts.cf
fi
chmod 755 data/cert data/config web; chmod 644 data/cert/root.crt data/config/* web/* data/keys.json; chmod 755 web/install.sh data/config/user-patches.sh; chown 33:33 data/web data/keys.json; chmod 400 data/keys.json
# The programs of OikSys reach it at the one address that every network of Docker has, as they reach Plane.
cat > /etc/systemd/system/agency-mail@.socket <<S
[Socket]
ListenStream=$GATE:%i
FreeBind=yes
[Install]
WantedBy=sockets.target
S
cat > /etc/systemd/system/agency-mail@.service <<'S'
[Unit]
Requires=agency-mail@%i.socket
[Service]
ExecStart=/usr/lib/systemd/systemd-socket-proxyd 127.0.0.1:18%i
S
chmod 644 /etc/systemd/system/agency-mail@.*; systemctl daemon-reload; systemctl enable -q --now agency-mail@993.socket agency-mail@465.socket
if [ -d /var/lib/oiksys ]; then
  P=/var/lib/oiksys/private-outside; install -d -m 755 $P $P/mail; install -m 644 data/cert/root.crt $P/mail/root.crt; echo "$NAME $GATE" > $P/mail/host; chmod 644 $P/mail/host
fi
stopped() { echo "The mail does not start:"; docker compose logs --no-log-prefix --tail 12 mail; tail -2 data/fill.log 2>/dev/null; exit 1; }
# With other files here, both begin again with them.
FILES=$(cat compose.yaml config/* web/* | sha256sum | cut -c1-16) docker compose up -d --quiet-pull 2> data/compose.log || { tail -5 data/compose.log; exit 1; }
for n in $(seq 30); do python3 -I fill.py data 2> data/fill.log && break; [ "$n" -lt 30 ] && [ "$(docker inspect -f '{{.RestartCount}}' agency-mail-mail-1)" = 0 ] || stopped; sleep 2; done
for _ in $(seq 30); do curl -fsS -m 3 -o /dev/null http://127.0.0.1:18485/ 2>/dev/null && { echo "The mail is ready. Its page: 127.0.0.1:18485"; exit 0; }; sleep 2; done; echo "The page does not answer."; exit 1
