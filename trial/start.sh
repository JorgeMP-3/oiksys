#!/bin/bash
# Disposable Docker host only. No published ports. The API data lives in RAM.
set -euo pipefail
cd /srv/product
docker network create --internal lab >/dev/null
run=(docker run --network lab --log-driver none)
"${run[@]}" -d --name db --tmpfs /var/lib/postgresql/data -e POSTGRES_HOST_AUTH_METHOD=trust \
  -e POSTGRES_DB=plane postgres:15.7-alpine >/dev/null
"${run[@]}" -d --name cache --tmpfs /data valkey/valkey:7.2.11-alpine valkey-server --save '' >/dev/null
api=(-e DATABASE_URL=postgresql://postgres@db:5432/plane -e REDIS_URL=redis://cache:6379/0
     -e AMQP_URL=redis://cache:6379/1 -e WEB_URL=http://api:8000 -e USE_MINIO=0
     -e CORS_ALLOWED_ORIGINS=http://api:8000 -e DEBUG=0 --tmpfs /code/logs:mode=1777
     makeplane/plane-backend:v1.5.1)
"${run[@]}" --rm "${api[@]}" ./bin/docker-entrypoint-migrator.sh | tail -3
"${run[@]}" -d --name api "${api[@]}" gunicorn -w 1 -k uvicorn.workers.UvicornWorker \
   plane.asgi:application --bind 0.0.0.0:8000 >/dev/null
"${run[@]}" -d --name mail --tmpfs /data axllent/mailpit:v1.27.8 >/dev/null
