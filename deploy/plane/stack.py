"""Compose equivalent of deployments/cli/community, using upstream images only."""
import json
from pathlib import Path
import re

HERE = Path(__file__).resolve().parent
ROOT = Path("/var/lib/plane")
GATEWAY = "172.29.81.1"
FRONT = "172.29.81.250"
BASE = ["plane-db", "plane-redis", "plane-mq", "plane-minio"]
APP = ["api", "worker", "beat-worker", "web", "live", "proxy"]


def compose(data, version):
    limit = data["file_limit_mib"] * 1024**2
    images = json.loads((HERE / (version + ".json")).read_text())
    services = {}

    def add(service, image, env=None, command=None, mounts=()):
        ref = images[image]
        if not re.fullmatch(r"[a-z0-9/.-]+:[\w.-]+@sha256:[a-f0-9]{64}", ref):
            raise ValueError(image)
        item = services[service] = dict(image=ref, restart="unless-stopped", dns=["127.0.0.1"],
                                        logging={"driver": "none"}, environment=env or {}, volumes=list(mounts))
        if command:
            item["command"] = command
        return item

    db = dict(POSTGRES_DB="plane", POSTGRES_USER="plane", POSTGRES_PASSWORD="${DB:?}")
    redis = dict(REDIS_URL="redis://plane-redis:6379/", REDIS_HOST="plane-redis", REDIS_PORT="6379")
    live = dict(LIVE_SERVER_SECRET_KEY="${LIVE:?}")
    host = data["host"]
    # Upstream ends each process of the API after 1,200 to 2,200 requests and starts it again. With one, its default, nobody is
    # answered meanwhile: 19 seconds, measured on 31 December 2026. With two, the other one answers.
    api = dict(**db, **redis, **live, PGHOST="plane-db", POSTGRES_HOST="plane-db", POSTGRES_PORT="5432",
               DATABASE_URL="postgresql://plane:${DB:?}@plane-db:5432/plane",
               AMQP_URL="amqp://plane:${MQ:?}@plane-mq:5672/plane", SECRET_KEY="${APP:?}",
               AWS_ACCESS_KEY_ID="storage", AWS_SECRET_ACCESS_KEY="${STORE:?}", AWS_REGION="us-east-1",
               AWS_S3_BUCKET_NAME="uploads", AWS_S3_ENDPOINT_URL="http://plane-minio:9000", USE_MINIO="1",
               WEB_URL="https://" + host, CORS_ALLOWED_ORIGINS="https://" + host, APP_DOMAIN=host,
               API_KEY_RATE_LIMIT="300/minute", AUTHENTICATION_RATE_LIMIT="10/minute", NUM_PROXIES="1",
               FILE_SIZE_LIMIT=str(limit), GUNICORN_WORKERS="2", ENABLE_SIGNUP="0", DISABLE_WORKSPACE_CREATION="1",
               ENABLE_MAGIC_LINK_LOGIN="1", ENABLE_EMAIL_PASSWORD="0")
    add("plane-db", "postgres", db, mounts=["pgdata:/var/lib/postgresql/data"])
    add("plane-redis", "valkey", mounts=["redisdata:/data"])
    add("plane-mq", "rabbitmq", dict(RABBITMQ_DEFAULT_USER="plane", RABBITMQ_DEFAULT_PASS="${MQ:?}",
                                    RABBITMQ_DEFAULT_VHOST="plane"), mounts=["queue:/var/lib/rabbitmq"])["hostname"] = "plane-mq"
    add("plane-minio", "silo", dict(MINIO_ROOT_USER="storage", MINIO_ROOT_PASSWORD="${STORE:?}"),
        ["server", "/export", "--console-address", ":9090"], [f"{ROOT}/uploads:/export"])
    for service in ("api", "worker", "beat-worker", "migrator"):
        script = "beat" if service == "beat-worker" else service
        mounts = [f"{HERE}/seed.py:/seed.py:ro"] if service == "api" else []
        if (ROOT / "relay-ca.pem").exists() and service in ("api", "worker", "beat-worker"):
            mounts.append(f"{ROOT}/relay-ca.pem:/relay-ca.pem:ro")
            api = dict(api, SSL_CERT_FILE="/relay-ca.pem")
        command = ["./bin/docker-entrypoint-" + script + ".sh"]
        if service == "worker":
            command = ["celery", "-A", "plane", "worker", "-l", "warning", "--concurrency=2"]
        item = add(service, "plane-backend", api, command, mounts)
        item["extra_hosts"] = {data["mail"]["host"]: GATEWAY}
        if service == "migrator":
            item["restart"] = "no"
    # 1.5.1 fixes the limit at 300 in its Caddyfile. 1.5.3 reads this setting itself.
    web_config = [f"{HERE}/web-1.5.1.caddy:/etc/caddy/Caddyfile:ro"] if version == "1.5.1" else []
    add("web", "plane-frontend", dict(WEB_ASSET_RATE_LIMIT="3000"), mounts=web_config)
    add("live", "plane-live", dict(**live, **redis, API_BASE_URL="http://api:8000"))
    # Multipart form data has overhead in addition to the signed object size.
    proxy = add("proxy", "plane-proxy", dict(APP_DOMAIN=host, FILE_SIZE_LIMIT=str(limit + 65536)),
                mounts=[f"{HERE}/Caddyfile:/etc/caddy/Caddyfile:ro", f"{ROOT}/tls:/data"])
    proxy["networks"] = {"default": {"ipv4_address": FRONT}}
    network = dict(internal=True, ipam={"config": [{"subnet": "172.29.81.0/24", "gateway": GATEWAY}]})
    return dict(services=services, networks={"default": network}, volumes={name: {} for name in ("pgdata", "redisdata", "queue")})
