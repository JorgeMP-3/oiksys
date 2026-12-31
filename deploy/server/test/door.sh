#!/bin/sh
# What the address of the agents lets through, with the real Caddy and an echo in place of the connector. It needs only
# Docker, no installation. Run it from anywhere: sh deploy/server/test/door.sh
set -eu
cd "$(dirname "$0")/.."
image=$(sed -n 's/^ *image: \(caddy:.*\)$/\1/p' compose.yaml)
net=oiksys-door-test-$$ folder=$(mktemp -d)
clean() { docker rm -f "$net-echo" "$net-proxy" >/dev/null 2>&1 || true; docker network rm "$net" >/dev/null 2>&1 || true; rm -rf "$folder"; }
trap clean EXIT
docker network create "$net" >/dev/null
cat > "$folder/echo" <<'ECHO'
:8000 {
	header Set-Cookie "__Host-mcp-connect=new; Path=/; Secure"
	header Referrer-Policy same-origin
	respond "cookie=[{header.Cookie}] token=[{header.Authorization}] identity=[{header.X-Oiksys-Identity}{header.Oiksys-Service}] proto=[{header.X-Forwarded-Proto}] device=[{header.X-Oiksys-Device}]"
}
ECHO
docker run -d --name "$net-echo" --network "$net" --network-alias connector -v "$folder/echo:/etc/caddy/Caddyfile:ro" "$image" >/dev/null

failed=0
expect() { # name, text, what it has to contain
	case "$2" in *"$3"*) echo "ok   $1" ;; *) echo "FAIL $1: expected $3"; echo "$2"; failed=1 ;; esac
}
refuse() { case "$2" in *"$3"*) echo "FAIL $1: it contains $3"; failed=1 ;; *) echo "ok   $1" ;; esac; }
proxy() { # further options of docker run
	docker rm -f "$net-proxy" >/dev/null 2>&1 || true
	docker run -d --name "$net-proxy" --network "$net" -e PORTAL=lab.test:1 -e LOGIN=lab.test:2 -e PORTAL_SITE=http://lab.test:8083 \
		-e LOGIN_SITE=http://lab.test:8084 -e AGENTS_SITE=http://lab.test:8085 -e TLS= \
		-v "$PWD/Caddyfile:/etc/caddy/Caddyfile:ro" -v "$PWD/connector.caddy:/etc/caddy/agents/site.caddy:ro" "$@" "$image" >/dev/null
	for _ in 1 2 3 4 5 6 7 8 9 10; do docker exec "$net-proxy" wget -q -O /dev/null --header "Host: lab.test" http://127.0.0.1:8085/mcp 2>/dev/null && return; sleep 0.5; done
	docker logs "$net-proxy" 2>&1 | grep '"error"' | tail -3; echo "Caddy does not start"; exit 1
}
ask() { path=$1; shift; docker exec "$net-proxy" wget -S -O - "$@" --header "Host: lab.test" "http://127.0.0.1:8085$path" 2>&1 || true; }

proxy
answer=$(ask /mcp --header "Authorization: Bearer agent" --header "X-Oiksys-Identity: untrusted" --header "Oiksys-Service: untrusted" --header "X-Forwarded-Proto: http")
expect "the token of the agent reaches the connector" "$answer" "token=[Bearer agent]"
expect "nobody names themselves from outside" "$answer" "identity=[]"
expect "the connector knows that it is HTTPS" "$answer" "proto=[https]"
expect "no device header from a public client" "$(ask /oauth/token --header 'X-Oiksys-Device: 100.64.0.1')" "device=[unknown]"
expect "a public installation keeps HSTS" "$answer" "Strict-Transport-Security: max-age=31536000"
expect "the connector decides its referrer policy" "$answer" "Referrer-Policy: same-origin"
refuse "and it is the only one" "$answer" "no-referrer"
for path in / /healthz /internal/connections/v1/all /internal/context/v1/read /internal/requests/v1/list /internal/ /api/bff/v1/agents /auth/metodos /oauth/connect/../../internal/connections/v1/all //internal/connections/v1/all /mcp/../healthz; do
	expect "closed: $path" "$(ask "$path")" "404 Not Found"
done

# Behind Tailscale Serve the browser sends every cookie to all three ports.
for prefix in lab oiksys; do
    proxy -e HSTS=-Strict-Transport-Security -e AGENTS_PORT=8493 -e COOKIE_PREFIX="$prefix" -e HOST_SIDE=127.0.0.1 \
        -v "$PWD/tailnet-login.caddy:/etc/caddy/login/visitor.caddy:ro" \
        -v "$PWD/tailnet-connector.caddy:/etc/caddy/agents-tailnet/cookies.caddy:ro"
    answer=$(ask /oauth/authorize --header "Cookie: a=1; __Host-$prefix-8493-mcp-connect=mine; __Host-$prefix-8491-nexo=portal")
    refuse "$prefix: the connector leaves other ports alone" "$answer" "Strict-Transport-Security"
    expect "$prefix: the connector receives its own cookie and no other" "$answer" "cookie=[__Host-mcp-connect=mine]"
    expect "$prefix: its cookie carries the port" "$answer" "Set-Cookie: __Host-$prefix-8493-mcp-connect=new"
    expect "$prefix: no fallback to the shared address" "$answer" "device=[unknown]"
    for ip in 100.64.0.1 100.64.0.2 fd7a:115c:a1e0::1; do
        expect "$prefix: Serve identifies one device" "$(ask /oauth/token --header "X-Forwarded-For: $ip" --header 'X-Oiksys-Device: 100.64.0.3')" "device=[$ip]"
    done
    for invalid in "100.64.0.1, 100.64.0.2" 192.0.2.1; do
        expect "$prefix: no device for an ambiguous or external address" "$(ask /oauth/token --header "X-Forwarded-For: $invalid")" "device=[unknown]"
    done
    for cookie in "__Host-$prefix-8491-nexo=portal; __Host-mcp-connect=other" "x__Host-$prefix-8493-mcp-connect=bad" "__Host-$prefix-8494-mcp-connect=other"; do
        expect "$prefix: nothing arrives of: $cookie" "$(ask /oauth/authorize --header "Cookie: $cookie")" "cookie=[]"
    done
done
proxy -e AGENTS_PORT=8493 -e HOST_SIDE=192.0.2.1 \
    -v "$PWD/tailnet-login.caddy:/etc/caddy/login/visitor.caddy:ro" \
    -v "$PWD/tailnet-connector.caddy:/etc/caddy/agents-tailnet/cookies.caddy:ro"
expect "no device outside the host side of the port" "$(ask /oauth/token --header 'X-Forwarded-For: 100.64.0.1')" "device=[unknown]"
exit "$failed"
