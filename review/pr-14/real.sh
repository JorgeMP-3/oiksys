set -e; cd /srv/new
rm -rf /srv/my-company; mkdir -p /srv/my-company /root/sec; cp -R deploy/workshop/{site.json,roles.json,theme.css,public,news.json,capabilities.json} /srv/my-company/
export OIKSYS_INSTALLATION_DIR=/srv/my-company
[ -d /srv/realsrc ] || cp -a /srv/new /srv/realsrc; cd /srv/realsrc; pnpm build 2>&1 | tail -1
docker rm -f rpg >/dev/null 2>&1 || true
umask 077; cd /root/sec; openssl rand -hex 24 > pg; openssl rand 32 > key; U=$(cat /proc/sys/kernel/random/uuid); echo "[\"$U\"]" > owners; openssl rand -hex 32 > oidc; echo $U > uid
docker run -d --name rpg -e POSTGRES_USER=bff -e POSTGRES_DB=bff -e POSTGRES_PASSWORD="$(cat pg)" -p 127.0.0.1:5433:5432 postgres:17-alpine >/dev/null
for i in $(seq 1 30); do docker exec rpg pg_isready -U bff -h 127.0.0.1 >/dev/null 2>&1 && break; sleep 1; done
cat > env <<X
export OIKSYS_INSTALLATION_DIR=/srv/my-company NEXO_PG_HOST=127.0.0.1 NEXO_PG_PORT=5433 NEXO_PG_PASSWORD_FILE=/root/sec/pg NEXO_TOKEN_KEY_FILE=/root/sec/key NEXO_OWNER_IDS_FILE=/root/sec/owners NEXO_OIDC_CLIENT_SECRET_FILE=/root/sec/oidc NEXO_OIDC_ENTRADA=1 NEXO_DIST_DIR=/srv/realsrc/dist/oiksys NEXO_OIDC_INTERNAL_ORIGIN=http://127.0.0.1:9000
X
. ./env; cd /srv/realsrc
echo "-- migrate"; pnpm migrate 2>&1 | tail -2
echo "-- first owner"; printf 'subject-lucia\n' | node src/auth-oidc/first-owner.mjs; echo "-- first owner twice"; printf 'subject-otro\n' | node src/auth-oidc/first-owner.mjs || true
echo "-- start"
pkill -f idp.mjs || true; (ISS=https://cuentas.taller.example/application/o/oiksys-app/ setsid node /root/idp.mjs > /root/idp.log 2>&1 &)
(NEXO_PORT=8080 NEXO_HOST=127.0.0.1 setsid pnpm start:production > /root/prod.log 2>&1 &)
for i in $(seq 1 30); do curl -fs http://127.0.0.1:8080/healthz >/dev/null 2>&1 && break; sleep 0.5; done; tail -n 2 /root/prod.log
