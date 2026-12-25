# A company of its own, installed as docs/without-plane.md says, on the version in /srv/r27. 8080: as it is. 8081: the same server with the front page Git would give after joining PR 20.
set -e; export OIKSYS_INSTALLATION_DIR=/srv/my-company
rm -rf /srv/my-company; mkdir -p /srv/my-company; cd /srv/r27; cp -R deploy/workshop/site.json deploy/workshop/roles.json deploy/workshop/theme.css deploy/workshop/public deploy/workshop/news.json deploy/workshop/capabilities.json /srv/my-company/
rm -rf dist; pnpm build > /root/r27b.log 2>&1; cp -a dist dist20; cp /root/p27/entry-joint.js dist20/oiksys/_frame/v1/entry.js; cp /root/p27/menu-model-joint.js dist20/oiksys/_frame/v1/menu-model.js
umask 077; mkdir -p /root/sec27; cd /root/sec27; openssl rand -hex 24 > pg; openssl rand 32 > key; U=$(cat /proc/sys/kernel/random/uuid); echo "[\"$U\"]" > owners; openssl rand -hex 32 > oidc; echo $U > uid
[ -f tls.crt ] || openssl req -x509 -newkey rsa:2048 -nodes -keyout tls.key -out tls.crt -days 2 -subj /CN=taller.example >/dev/null 2>&1
docker rm -f rpg27 >/dev/null 2>&1 || true; docker run -d --name rpg27 -e POSTGRES_USER=bff -e POSTGRES_DB=bff -e POSTGRES_PASSWORD="$(cat pg)" -p 127.0.0.1:5434:5432 postgres:17-alpine >/dev/null
for i in $(seq 1 40); do docker exec rpg27 pg_isready -U bff -h 127.0.0.1 >/dev/null 2>&1 && break; sleep 0.5; done
cat > env <<X
export OIKSYS_INSTALLATION_DIR=/srv/my-company NEXO_PG_HOST=127.0.0.1 NEXO_PG_PORT=5434 NEXO_PG_PASSWORD_FILE=/root/sec27/pg NEXO_TOKEN_KEY_FILE=/root/sec27/key NEXO_OWNER_IDS_FILE=/root/sec27/owners NEXO_OIDC_CLIENT_SECRET_FILE=/root/sec27/oidc NEXO_OIDC_ENTRADA=1 NEXO_DIST_DIR=/srv/r27/dist/oiksys NEXO_OIDC_INTERNAL_ORIGIN=http://127.0.0.1:9000
X
. ./env; cd /srv/r27; pnpm migrate 2>&1 | tail -n 1; printf 'subject-lucia\n' | node src/auth-oidc/first-owner.mjs
(ISS=https://cuentas.taller.example/application/o/oiksys-app/ setsid node /root/idp.mjs > /root/idp.log 2>&1 &)
(NEXO_PORT=8080 NEXO_HOST=127.0.0.1 setsid pnpm start:production > /root/prod27.log 2>&1 &); (NEXO_DIST_DIR=/srv/r27/dist20/oiksys NEXO_PORT=8081 NEXO_HOST=127.0.0.1 setsid pnpm start:production > /root/prod20.log 2>&1 &)
for p in 8080 8081; do for i in $(seq 1 40); do curl -fs http://127.0.0.1:$p/healthz >/dev/null 2>&1 && break; sleep 0.5; done; echo $p $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$p/healthz) "entry handles the link: $(curl -s http://127.0.0.1:$p/_frame/v1/entry.js | grep -c 'JSON.stringify({ emergency })')"; done
