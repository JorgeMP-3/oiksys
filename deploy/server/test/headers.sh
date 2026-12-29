#!/bin/sh
# Use the release proxy with local echoes. No accounts, sessions or network access.
set -eu
cd "$(dirname "$0")/.."
image=$(awk '/image: caddy:/ {print $2}' compose.yaml)
docker run --rm --network none \
    --add-host login:127.0.0.1 --add-host portal:127.0.0.1 \
    --add-host gateway-concert:127.0.0.1 --add-host school.music.ts.net:127.0.0.1 \
    -e LOGIN=school.music.ts.net:8472 -e PORTAL=school.music.ts.net:8471 \
    -e LOGIN_SITE=http://school.music.ts.net:8084 -e PORTAL_SITE=http://school.music.ts.net:8083 \
    -e PORTAL_PORT=8471 -e HSTS=-Strict-Transport-Security -e REVISION=test \
    -v "$PWD/Caddyfile:/fixture:ro" -v "$PWD/tailnet-portal.caddy:/etc/caddy/portal/lab.caddy:ro" "$image" sh -ec '
    cp /fixture /tmp/Caddyfile
    mkdir -p /etc/caddy/applications
    echo "import application concert music /api/music/status 1 /concert/" > /etc/caddy/applications/concert.caddy
    echo "
    :8080, :9000 {
        respond /internal/auth/v1/verify 200
        respond /concert/ 503
        header Set-Cookie __Host-nexo=sample
        header Strict-Transport-Security max-age=3600
        respond /_shell/no-disponible/concert/ \"unavailable:{header.Cookie}\"
        respond \"seen:{header.X-Authentik-CSRF}|{header.X-Authentik-Username}|{header.X-Authentik-Groups}|{header.X-Authentik-CSRF-Other}\"
    }" >> /tmp/Caddyfile
    caddy start --config /tmp/Caddyfile >/dev/null 2>/tmp/start.log || { cat /tmp/start.log; exit 1; }
    check() {
        actual=$(wget -qO- \
            --header="X-authentik-CSRF: sample" --header="X-Authentik-Username: example" \
            --header="X-Authentik-Groups: example" --header="X-Authentik-CSRF-Other: example" \
            "$@")
        test "$actual" = "seen:$expected|||" || { echo "Unexpected upstream headers for $*"; exit 1; }
    }
    login=http://school.music.ts.net:8084
    portal=http://school.music.ts.net:8083
    flow=$login/api/v3/flows/executor/company-login/
    wget -S -O/dev/null http://portal:8080/auth/session 2>/tmp/headers
    grep -qi "Strict-Transport-Security: max-age=3600" /tmp/headers
    for path in "$portal/auth/session" "$login/if/flow/company-login/"; do
        wget -S -O/dev/null "$path" 2>/tmp/headers
        grep -qi "X-Content-Type-Options: nosniff" /tmp/headers
        if grep -qi "Strict-Transport-Security:" /tmp/headers; then echo "HSTS escaped on $path"; exit 1; fi
    done
    echo "Neither port behind Serve sent HSTS, even when the upstream did."
    expected=sample
    check --post-data=submit "$flow"
    expected=""
    check "$flow"
    check --post-data=submit "$login/if/flow/company-activate/"
    check --post-data=submit "$login/api/v3/core/users/me/"
    check --post-data=submit "$portal/auth/session"
    echo "Only a flow submission received the CSRF header. Neither service received identity headers."

    # Links sent before the enrolment had a single page, and the way out of its pages.
    goes() { wget -qS -O/dev/null "$login$1" 2>&1 | grep -qix " *location: $2" || { echo "$1 does not go to $2"; exit 1; }; }
    goes "/if/flow/company-start/?next=/if/flow/company-activate/%3Fflow_token%3Dsample" "/if/flow/company-activate/?invitation_token=sample"
    goes /flows/-/cancel/ /if/flow/company-cancel/
    for path in "/if/flow/company-start/" "/if/flow/company-start/?next=//elsewhere.example/?flow_token=sample"; do
        if wget -qO/dev/null "$login$path" 2>/dev/null; then echo "$path is open"; exit 1; fi
    done
    echo "Earlier links open the enrolment and leaving it goes to the portal."

    # The unavailable page receives the already translated request. Its
    # response still needs the lab prefix, exactly once.
    wget -qS -O/tmp/body --header="Cookie: __Host-nexo=other; __Host-lab-8471-nexo=own" \
        "$portal/concert/" 2>/tmp/headers
    grep -q "unavailable:.*__Host-nexo=own" /tmp/body
    if grep -q "other" /tmp/body; then exit 1; fi
    test "$(grep -ic "set-cookie:" /tmp/headers)" = 1
    grep -qi "set-cookie: __Host-lab-8471-nexo=sample" /tmp/headers
    echo "Unavailable page received only the lab session and set only a port-specific cookie."
'
