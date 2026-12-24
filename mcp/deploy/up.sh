#!/bin/sh
# Start the connector by the exact ID of an image that is already loaded. Usage: sh up.sh sha256:<64 hex> (POSIX: it
# also works with bash). Compose only requires that PLANE_MCP_IMAGE is not empty; this is the check that pins it to the
# ID.
set -eu
die() { printf 'FAILED: %s\n' "$*" >&2; exit 1; }
usage='usage: up.sh sha256:<64 hex> (an exact ID, not a tag)'
[ $# -eq 1 ] || die "$usage"
hex=${1#sha256:}
case $hex in *[!0123456789abcdef]*) die "$usage" ;; esac
[ "sha256:$hex" = "$1" ] && [ ${#hex} -eq 64 ] || die "$usage"
image=$1
here=$(cd "$(dirname "$0")" && pwd)
cd "$here"
[ "$(docker image inspect --format '{{.Id}}' "$image" 2>/dev/null)" = "$image" ] || die "image $image is not loaded"
PLANE_MCP_IMAGE=$image docker compose -f "$here/compose.yaml" --project-directory "$here" up -d
container=$(PLANE_MCP_IMAGE=$image docker compose -f "$here/compose.yaml" --project-directory "$here" ps -q plane-mcp)
[ -n "$container" ] || die 'plane-mcp did not start'
[ "$(docker inspect --format '{{.Image}}' "$container")" = "$image" ] || die 'the container does not run the image asked for'
printf 'plane-mcp runs %s\n' "$image"
