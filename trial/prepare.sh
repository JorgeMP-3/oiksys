#!/bin/bash
# Use only in an empty temporary guest with Docker. Network access ends after setup.
set -euo pipefail
cd /srv/product
while read -r tag locked; do
    if ! docker image inspect "$tag" >/dev/null 2>&1; then
        docker pull -q "$locked"
        docker tag "$locked" "$tag"
    fi
    docker image inspect -f '{{range .RepoDigests}}{{println .}}{{end}}' "$tag" | grep -Fx "$locked"
done < trial/images.lock

extract_binary() {
    local id
    id=$(docker create "$1")
    docker cp "$id:$2" "$3"
    docker rm -v "$id" >/dev/null
}
extract_binary ghcr.io/astral-sh/uv:0.8.22 /uv /srv/uv
extract_binary restic/restic:0.20.0 /usr/bin/restic /srv/restic
mkdir -p /srv/{web,native,official,receipts}
cp trial/web/package*.json /srv/web/
docker run --rm -v /srv/web:/work -w /work node:24.24.0-bookworm npm ci --no-audit --no-fund --ignore-scripts
docker run --rm -v /srv/product:/work -w /work node:24.24.0-bookworm sh -ec \
    'corepack enable; pnpm install --frozen-lockfile --ignore-scripts'
install_locked() {
    docker run --rm -v /srv/uv:/uv:ro -v "$PWD/$1:/req.txt:ro" -v "$2:/deps" \
        python:3.12.10-slim-bookworm /uv pip install --target /deps --only-binary=:all: --require-hashes -r /req.txt
}
install_locked mcp/requirements.lock /srv/native
install_locked trial/official.lock /srv/official
