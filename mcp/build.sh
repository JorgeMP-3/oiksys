#!/bin/sh
# Build the connector's image from this clone: mcp/build.sh [tag]. It sends Docker only the files the image needs.
set -eu
root=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
tag=${1:-oiksys-mcp:local}
tar -C "$root" --exclude node_modules --exclude dist --exclude dist-widgets --exclude __pycache__ --exclude mcp/tests \
  -cf - mcp devkit/ui public/_shell/v1/shell.css public/_frame/v1/fonts deploy/example/site.json | docker build -q -t "$tag" -f mcp/Dockerfile -
