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
    -v "$PWD/Caddyfile:/fixture:ro" -v "$PWD/test/portal.caddy:/etc/caddy/portal/lab.caddy:ro" "$image" sh -ec '
    cp /fixture /tmp/Caddyfile
    mkdir -p /etc/caddy/applications
    printf "%s\n" "import key concert music" "import application concert music /api/music/status 1 /api/music/v1/home" > /etc/caddy/applications/concert.caddy
    echo "
    :8080, :9000 {
        respond /internal/auth/v1/verify 200
        respond /music/ 503
        respond /music/_key/ 503
        respond /api/music/_key/me 503
        respond /_shell/no-disponible/concert/ \"unavailable:{header.Cookie}\"
        header Set-Cookie __Host-nexo=sample
        respond /music/new \"application:{header.Cookie}\"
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

    # An application receives no cookie and gives none, also when it does not answer.
    door=$portal/_app/$(printf %080d 0)
    own="Cookie: __Host-nexo=other; __Host-lab-8471-nexo=own"
    test "$(wget -qS -O- --header="$own" "$door/music/new" 2>/tmp/headers)" = "application:"
    ! wget -qS -O/dev/null --header="$own" "$door/music/" 2>>/tmp/headers
    grep -q " 503 " /tmp/headers
    if grep -qi "set-cookie:" /tmp/headers; then exit 1; fi
    echo "The application received no cookie and set none, with an answer and without one."

    # No application leaves a script installed, wherever it says that it is.
    for path in "$door/music/a.js" "$door/api/music/a" "$portal/api/music/status" "$portal/api/music/v1/home" "$portal/music/_key/page.js"; do
        if wget -qS -O/dev/null --header="Service-Worker: script" "$path" 2>/tmp/headers; then echo "$path gives a worker"; exit 1; fi
        grep -q " 403 " /tmp/headers
    done
    echo "No address of an application gives a script to leave installed."

    # The page of the key is of OikSys and outside the frame. When it does not answer, the unavailable page receives the
    # already translated request. Its response still needs the lab prefix, exactly once. What the page asks keeps its error.
    wget -qS -O/tmp/body --header="$own" "$portal/music/_key/" 2>/tmp/headers
    grep -q "unavailable:.*__Host-nexo=own" /tmp/body
    if grep -q "other" /tmp/body; then exit 1; fi
    test "$(grep -ic "set-cookie:" /tmp/headers)" = 1
    grep -qi "set-cookie: __Host-lab-8471-nexo=sample" /tmp/headers
    ! wget -qS -O/tmp/body --header="$own" "$portal/api/music/_key/me" 2>/tmp/headers
    grep -q " 503 " /tmp/headers
    echo "Unavailable page of the key received only the lab session and set only a port-specific cookie."
'
