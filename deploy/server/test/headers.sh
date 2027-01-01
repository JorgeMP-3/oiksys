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
    -v "$PWD/Caddyfile:/fixture:ro" -v "$PWD/tailnet-portal.caddy:/etc/caddy/portal/lab.caddy:ro" \
    -v "$PWD/tailnet-login.caddy:/etc/caddy/login/visitor.caddy:ro" -e HOST_SIDE=127.0.0.1 "$image" sh -ec '
    cp /fixture /tmp/Caddyfile
    mkdir -p /etc/caddy/applications
    echo "import key concert music
    import application concert music /api/music/status 1 /concert/" > /etc/caddy/applications/concert.caddy
    echo "
    :8080, :9000 {
        @check path /internal/auth/v1/verify
        handle @check {
            @denied header Cookie denied=yes
            respond @denied 403
            @module header_regexp X-Oiksys-Module ^(clave:)?concert$
            header @module X-Oiksys-Identity {header.X-Oiksys-Module}
            respond @module 200
            respond 403
        }
        respond /api/music/* \"checked:{header.X-Oiksys-Identity}\"
        respond /concert/ 503
        respond /if/flow/company-cancel/ \"visitor:{header.X-Forwarded-For}\"
        redir /application/o/authorize/ /if/flow/company-login/?next=continue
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
    goes "/application/o/authorize/?client_id=oiksys-app" "/if/flow/company-login/?next=continue"
    goes "/application/o/authorize/?client_id=oiksys-app&oiksys_face=1" "/if/flow/company-face/?next=continue"
    goes "/application/o/authorize/?client_id=another&oiksys_face=1" "/if/flow/company-login/?next=continue"
    for path in "/if/flow/company-start/" "/if/flow/company-start/?next=//elsewhere.example/?flow_token=sample"; do
        if wget -qO/dev/null "$login$path" 2>/dev/null; then echo "$path is open"; exit 1; fi
    done
    echo "Earlier links open the enrolment and leaving it goes to the portal."

    # Whose passwords are counted together. Serve is on the host side and writes the address of the device.
    visitor() {
        actual=$(wget -qO- ${2:+--header="X-Forwarded-For: $2"} "$login/if/flow/company-cancel/")
        test "$actual" = "visitor:$1" || { echo "«${2:-}» was counted as $actual instead of $1"; exit 1; }
    }
    for device in 100.64.0.1 100.127.255.9 fd7a:115c:a1e0::44d:ae20; do visitor "$device" "$device"; done
    # Anything else, or more than one, is counted together, as before.
    visitor 127.0.0.1
    for other in 203.0.113.7 100.63.0.1 100.128.0.1 "100.64.0.1, 203.0.113.7" "203.0.113.7, 100.64.0.1" fd00::1 nobody; do
        visitor 127.0.0.1 "$other"
    done
    killall caddy; while pidof caddy >/dev/null; do sleep 0.1; done
    # From another container the address written is worth nothing. Nor without the import, with a name for each address.
    HOST_SIDE=192.0.2.1 caddy start --config /tmp/Caddyfile >/dev/null 2>&1
    visitor 127.0.0.1 100.64.0.1
    echo "Only the host side can say the address of a device, and only one of Tailscale."

    # Only the exact public health request skips the check. Both branches of the portal proxy
    # must pass the right module to forward_auth and copy its answer to the gateway.
    for state in open updating; do
        if test "$state" = updating; then touch /data/updating; fi
        music=$portal/api/music
        test "$(wget -qO- "$music/status")" = checked:
        test "$(wget -qO- "$music/status?other")" = checked:concert
        test "$(wget -qO- --post-data=submit "$music/status")" = checked:concert
        test "$(wget -qO- "$music/_key/start")" = checked:clave:concert
        for path in private _key/start; do
            wget -SO- --header="Cookie: denied=yes" "$music/$path" 2>&1 | grep -q "403 Forbidden"
        done
    done
    rm /data/updating
    echo "The application and its key receive their own pass, also during an update."

    # The unavailable page receives the already translated request. Its
    # response still needs the lab prefix, exactly once.
    wget -qS -O/tmp/body --header="Cookie: __Host-nexo=other; __Host-lab-8471-nexo=own; __Host-nexo-face=other; __Host-lab-8471-nexo-face=1" \
        "$portal/concert/" 2>/tmp/headers
    grep -q "unavailable:.*__Host-nexo=own" /tmp/body
    grep -q "unavailable:.*__Host-nexo-face=1" /tmp/body
    if grep -q "other" /tmp/body; then exit 1; fi
    test "$(grep -ic "set-cookie:" /tmp/headers)" = 1
    grep -qi "set-cookie: __Host-lab-8471-nexo=sample" /tmp/headers
    echo "Unavailable page received only the lab session and set only a port-specific cookie."
'
