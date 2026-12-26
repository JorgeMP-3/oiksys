#!/bin/sh
# What compose.yaml really hands over to the container: mcp/deploy/render.sh DIR. Needs only Docker.
# It writes in DIR what Compose makes of three .env files: few.json, with only the addresses; all.json, with every setting
# that the guide names, each with its own name as its value; and examples.json, with the lines the guide gives to copy.
# tests/test_deploy_compose.py reads them.
set -eu
root=$(CDPATH= cd -- "$(dirname "$0")/../.." && pwd)
dir=$(CDPATH= cd -- "$1" && pwd)
compose=docker/compose-bin:v2.40.3@sha256:e39da8206cc48c6e2c99ce371935eef9d7eff7db600a993fd357de8b75621edf

cat > "$dir/few.env" <<'EOF'
PLANE_MCP_IMAGE=sha256:0000000000000000000000000000000000000000000000000000000000000000
MCP_PUBLIC_URL=https://mcp.example.com
PLANE_PUBLIC_URL=https://plane.example.com
OIKSYS_INSTALLATION_DIR=/srv/example
MCP_PROXY_IPS=172.30.0.1
EOF
{ cat "$dir/few.env"
  { sed -n '/^## Installation/,/^## Add a tool/p' "$root/mcp/README.md"; cat "$root/mcp/docs/tools.md"; } |
    grep -oE '\b(PLANE_MCP|OIKSYS_MCP|ANUNCIOS|FORWARDED)_[A-Z0-9_]+' | sort -u | sed 's/.*/&=value of &/'
} > "$dir/all.env"
{ cat "$dir/few.env"
  sed -nE 's/^ *((PLANE_MCP|OIKSYS_MCP|ANUNCIOS)_[A-Z0-9_]+=.*)$/\1/p' "$root/mcp/README.md" "$root/mcp/docs/tools.md"
} > "$dir/examples.env"
for env in few all examples; do
  docker run --rm --network none -v "$root/mcp/deploy:/deploy:ro" -v "$dir:/env:ro" --entrypoint /docker-compose "$compose" \
    -f /deploy/compose.yaml --env-file "/env/$env.env" config --format json > "$dir/$env.json"
done
