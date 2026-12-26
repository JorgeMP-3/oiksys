set -eu
docker pull -q mariadb:11.4.13 & a=$!; docker pull -q linuxserver/bookstack:v26.09.3-ls302 & b=$!; wait $a; wait $b
docker network create lab >/dev/null
docker run -d --name db --network lab -e MARIADB_ROOT_PASSWORD=lab-only -e MARIADB_DATABASE=bookstack -e MARIADB_USER=bookstack -e MARIADB_PASSWORD=lab-only mariadb:11.4.13 >/dev/null
for i in $(seq 30); do docker exec db healthcheck.sh --connect --innodb_initialized >/dev/null 2>&1 && break; sleep 1; done
docker run -d --name app --network lab -p 6875:80 -e PUID=1000 -e PGID=1000 -e TZ=Europe/Madrid -e APP_URL=http://localhost:6875 -e APP_KEY=base64:MDEyMzQ1Njc4OTAxMjM0NTY3ODkwMTIzNDU2Nzg5MDE= -e DB_HOST=db -e DB_PORT=3306 -e DB_USERNAME=bookstack -e DB_PASSWORD=lab-only -e DB_DATABASE=bookstack linuxserver/bookstack:v26.09.3-ls302 >/dev/null
for i in $(seq 45); do curl -sf -o /dev/null http://localhost:6875/login && { echo "up after ${i}s"; break; }; sleep 1; done
docker stats --no-stream --format "{{.Name}} {{.MemUsage}}"
docker exec -w /app/www app sh -c 'php artisan --version; php artisan list | grep -iE "tinker|create-admin"; ls app/Api'
