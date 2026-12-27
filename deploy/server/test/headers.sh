#!/bin/sh
# Use the release proxy with two local echoes. No accounts, sessions or network access.
set -eu
cd "$(dirname "$0")/.."
image=$(awk '/image: caddy:/ {print $2}' compose.yaml)
docker run --rm --network none \
    --add-host login:127.0.0.1 --add-host portal:127.0.0.1 \
    --add-host id.school.test:127.0.0.1 --add-host portal.school.test:127.0.0.1 \
    -e LOGIN=id.school.test -e PORTAL=portal.school.test \
    -e LOGIN_SITE=id.school.test -e PORTAL_SITE=portal.school.test \
    -e TLS="tls internal" -e REVISION=test \
    -v "$PWD/Caddyfile:/fixture:ro" "$image" sh -ec '
    cp /fixture /tmp/Caddyfile
    echo "
    :8080, :9000 {
        respond \"seen:{header.X-Authentik-CSRF}|{header.X-Authentik-Username}|{header.X-Authentik-Groups}|{header.X-Authentik-CSRF-Other}\"
    }" >> /tmp/Caddyfile
    caddy start --config /tmp/Caddyfile >/dev/null 2>/tmp/start.log || { cat /tmp/start.log; exit 1; }
    # Internal certificates are issued asynchronously after Caddy starts.
    for url in https://id.school.test/api/v3/root/config/ https://portal.school.test/auth/session; do
        tries=0
        until wget --no-check-certificate -qO- "$url" >/dev/null 2>&1; do
            tries=$((tries+1))
            test "$tries" -lt 10 || { cat /tmp/start.log; exit 1; }
            sleep 1
        done
    done
    check() {
        actual=$(wget -qO- --no-check-certificate \
            --header="X-authentik-CSRF: sample" --header="X-Authentik-Username: example" \
            --header="X-Authentik-Groups: example" --header="X-Authentik-CSRF-Other: example" \
            "$@")
        test "$actual" = "seen:$expected|||" || { echo "Unexpected upstream headers for $*"; exit 1; }
    }
    flow=https://id.school.test/api/v3/flows/executor/company-login/
    expected=sample
    check --post-data=submit "$flow"
    expected=""
    check "$flow"
    check --post-data=submit https://id.school.test/if/flow/company-start/
    check --post-data=submit https://id.school.test/api/v3/core/users/me/
    check --post-data=submit https://portal.school.test/auth/session
    echo "Only a flow submission received the CSRF header. Neither service received identity headers."
'
