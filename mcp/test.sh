#!/bin/sh
# Every test of the connector: mcp/test.sh. Needs only Docker.
# It builds the image and runs the tests inside it, as the service's own user and with the repository read-only.
# The files are shared out between MCP_TEST_PARTS containers that run at once, each with its own /tmp.
set -eu
root=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
parts=${MCP_TEST_PARTS:-6}
tag=${MCP_TEST_IMAGE:-oiksys-mcp:test}
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
[ -n "${MCP_TEST_IMAGE:-}" ] || "$root/mcp/build.sh" "$tag" > /dev/null
mkdir "$out/compose"
"$root/mcp/deploy/render.sh" "$out/compose"

# Check the bundles actually in the image. With the portal's Playwright, also open the consent page and the widgets.
built=$(docker create "$tag")
trap 'docker rm -v "$built" > /dev/null; rm -rf "$out"' EXIT   # -v: the image declares a volume
docker cp -q "$built:/service/plane_mcp/widgets" "$out/widgets"
docker cp -q "$built:/service/plane_mcp/connect_web" "$out/connect_web"
if [ -n "${PROFILE_BROWSER_MODULE:-}" ]; then
  WIDGET_HTML="$out/widgets/anuncios.html" CONNECT_WEB="$out/connect_web" \
    node --test "$root/mcp/web/widget-test.mjs" "$root/mcp/web/browser-test.mjs" "$root/mcp/web/previous-look-test.mjs" > "$out/web" 2>&1 &
else
  docker run --rm --network none -v "$root:/src:ro" -v "$out:/built:ro" -w /src/mcp/web --entrypoint node \
    -e WIDGET_HTML=/built/widgets/anuncios.html -e CONNECT_WEB=/built/connect_web \
    "$(sed -n 's/^FROM \(node@[^ ]*\) AS web$/\1/p' "$root/mcp/Dockerfile")" \
    --test widget-test.mjs browser-test.mjs previous-look-test.mjs > "$out/web" 2>&1 &
fi
web=$!

# The largest files first, dealt back and forth, so that the parts take about the same time.
(cd "$root/mcp" && ls -S tests/test_*.py deploy/test_*.py) |
  awk -v n="$parts" -v out="$out" '{ k = (NR - 1) % (2 * n); print > (out "/part" (k < n ? k : 2 * n - 1 - k)) }'
pids=
for list in "$out"/part*; do
  # shellcheck disable=SC2046
  docker run --rm --network none --tmpfs /tmp:mode=1777 -v "$root:/src:ro" -w /src/mcp -e PYTHONPATH=/src/mcp \
    -v "$out/compose:/compose:ro" -e MCP_COMPOSE_RENDERED=/compose --entrypoint python "$tag" \
    -m pytest $(cat "$list") -q -rfEs -p no:cacheprovider > "$list.log" 2>&1 &
  pids="$pids $!"
done

status=0
for pid in $pids; do wait "$pid" || status=1; done
wait "$web" || { status=1; cat "$out/web"; }
[ "$status" = 0 ] || grep -hv '^SKIPPED' "$out"/part*.log   # the skipped ones come next, once
grep -h '^SKIPPED' "$out"/part*.log | sort || true
grep -hE '^(ℹ|#) (pass|fail|skipped) ' "$out/web" | tr '\n' ' ' | sed 's/^/web: /; s/$/\n/'
cat "$out"/part*.log | awk '/^[0-9]+ (passed|failed|skipped|error)/ || /^=+ .* in [0-9.]+s/ {
    for (i = 1; i < NF; i++) if ($(i + 1) ~ /^(passed|failed|skipped|errors?),?$/) { sub(/,$/, "", $(i + 1)); total[$(i + 1)] += $i } }
  END { printf "connector: %d passed, %d failed, %d errors, %d skipped\n", total["passed"], total["failed"], total["error"] + total["errors"], total["skipped"] }'
exit "$status"
