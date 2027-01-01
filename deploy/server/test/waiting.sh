#!/bin/sh
# What each door says while an update has the company closed, with the real Caddy and an echo in place of the portal, the
# accounts and the connector. It needs only Docker, no installation: sh deploy/server/test/waiting.sh
set -eu
cd "$(dirname "$0")/.."
image=$(sed -n 's/^ *image: \(caddy:.*\)$/\1/p' compose.yaml)
net=oiksys-waiting-test-$$ folder=$(mktemp -d)
clean() { docker rm -f "$net-echo" "$net-proxy" >/dev/null 2>&1 || true; docker network rm "$net" >/dev/null 2>&1 || true; rm -rf "$folder"; }
trap clean EXIT
mkdir "$folder/data"
docker network create --internal "$net" >/dev/null
failed=0
expect() { case "$2" in *"$3"*) echo "ok   $1" ;; *) echo "FAIL $1: expected $3"; echo "$2" | head -15; failed=1 ;; esac; }
refuse() { case "$2" in *"$3"*) echo "FAIL $1: it contains $3"; failed=1 ;; *) echo "ok   $1" ;; esac; }
behind() { # what the three of behind answer, or nothing if they are stopped
	docker rm -f "$net-echo" >/dev/null 2>&1 || true
	[ -n "$1" ] || return 0
	if [ "$1" = cut ]; then echo ":8080, :9000, :8000 {
		log
		abort
	}" > "$folder/echo"; else printf ':8080, :9000, :8000 {\n\trespond "behind the door" %s\n}\n' "$1" > "$folder/echo"; fi
	docker run -d --name "$net-echo" --network "$net" --network-alias portal --network-alias login --network-alias connector -v "$folder/echo:/etc/caddy/Caddyfile:ro" "$image" >/dev/null
	for _ in 1 2 3 4 5 6 7 8 9 10; do docker exec "$net-echo" nc -z 127.0.0.1 8080 2>/dev/null && return; sleep 0.3; done
}
docker run -d --name "$net-proxy" --network "$net" -e PORTAL=lab.test:1 -e LOGIN=lab.test:2 -e PORTAL_SITE=http://lab.test:8083 \
	-e LOGIN_SITE=http://lab.test:8084 -e AGENTS_SITE=http://lab.test:8085 -e TLS= -v "$folder/data:/data" -v "$PWD/waiting:/waiting:ro" \
	-v "$PWD/../../public/_frame/v1/fonts:/fonts:ro" -v "$PWD/Caddyfile:/etc/caddy/Caddyfile:ro" -v "$PWD/connector.caddy:/etc/caddy/agents/site.caddy:ro" "$image" >/dev/null
for _ in 1 2 3 4 5 6 7 8 9 10; do docker exec "$net-proxy" nc -z 127.0.0.1 8083 2>/dev/null && break; sleep 0.3; done
docker exec "$net-proxy" nc -z 127.0.0.1 8083 || { docker logs "$net-proxy" 2>&1 | grep '"error"\|Error' | tail -3; echo "Caddy does not start"; exit 1; }
ask() { # port, path, method, what it accepts
	# Whoever hangs up before the answer gets none (499), so it waits a moment, and longer on a machine that is busy.
	for moment in 0.3 1 4; do
		said=$(asked "$moment" "$@")
		case "$said" in "HTTP/1.1 499"*) ;; *) break ;; esac
	done
	printf '%s\n' "$said"
}
asked() {
	moment=$1; shift
	{ printf '%s %s HTTP/1.1\r\nHost: lab.test\r\nUser-Agent: %s\r\nAccept: %s\r\nContent-Length: 0\r\nConnection: close\r\n\r\n' "${3:-GET}" "$2" "${5:-browser}" "${4:-text/html,application/xhtml+xml,*/*;q=0.8}"; sleep "$moment"; } | docker exec -i "$net-proxy" nc 127.0.0.1 "$1" | tr -d '\r'
}
portal=8083 login=8084 agents=8085 page="OikSys se está actualizando" flow=/if/flow/company-login/

behind ""
back="/buzon/_key/return"
# Keep the client connected past the retry window. The probe must still see the first failure.
asked 14 $portal / >"$folder/page" & home=$!
asked 14 $portal "$back?state=STATE&code=4%2FCODE" >"$folder/return" & callback=$!
asked 14 $portal "$back" >"$folder/clean" & clean_url=$!
expect "the monitor does not wait for a restart" "$(asked 3 $portal /auth/metodos GET '*/*' OikSys-check)" "HTTP/1.1 502"
wait "$home" "$callback" "$clean_url"
answer=$(cat "$folder/page")
expect "without an update, a portal that does not answer is a 502" "$answer" "HTTP/1.1 502"
refuse "and nobody says that it is being updated" "$answer" "$page"
expect "and the update is over for whoever waits" "$(ask $portal /_updating)" "HTTP/1.1 204"
# What opens somebody's account does not stay in the address of a page that says that something is down.
comes_back() {
	answer=$(cat "$folder/return")
	expect "$1, whoever comes back from another program" "$answer" "HTTP/1.1 302"
	expect "goes to the same place" "$answer" "Location: $back"
	refuse "without what they brought" "$answer" "CODE"
	expect "and there reads what happens" "$(cat "$folder/clean")" "HTTP/1.1 $2"
}
comes_back "without the portal" 502

# Bring back a missing portal while a browser loads, without letting the browser try twice.
asked 5 $portal /page.js >"$folder/script" & script=$!
asked 5 $login /static/brand/logo.svg >"$folder/logo" & logo=$!
asked 5 8081 /internal/identity/v1/me >"$folder/inside" & inside=$!
sleep 1
behind 200
wait "$script" "$logo" "$inside"
for file in script logo inside; do
	expect "$file waits for the portal" "$(cat "$folder/$file")" "behind the door"
done

behind cut
for door in "/save POST" "/change PUT" "/auth/oidc/callback GET"; do
	answer=$(ask $portal $door)
	expect "a cut after sending $door reaches the caller" "$answer" "HTTP/1.1 502"
	refuse "without encouraging a retry" "$answer" "Retry-After"
done
test "$(docker logs "$net-echo" 2>&1 | grep -c '"logger":"http.log.access')" = 3 || { echo "FAIL a request was sent again"; failed=1; }

behind ""
touch "$folder/data/updating"
ask $portal "$back?state=STATE&code=4%2FCODE" >"$folder/return"
ask $portal "$back" >"$folder/clean"
comes_back "in an update" 503
for door in "$portal /" "$portal /inicio/?a=1" "$portal /auth/oidc/callback?code=one&state=two" "$login $flow" "$login /application/o/authorize/?client_id=x"; do
	answer=$(ask $door)
	expect "in an update, $door is the page" "$answer" "$page"
	expect "with its status" "$answer" "HTTP/1.1 503"
	expect "which nobody keeps" "$answer" "Cache-Control: no-store"
	refuse "and says nothing of the company" "$answer" "lab.test"
done
for door in "$portal /api/bff/v1/agents" "$portal /auth/metodos GET */*" "$portal /auth/oidc/backchannel POST" "$login /api/v3/flows/executor/company-login/ GET application/json" "$login $flow POST" "$agents /mcp POST" "$agents /mcp" "$agents /oauth/authorize"; do
	answer=$(set -f; ask $door)
	expect "a program at $door is told" "$answer" "HTTP/1.1 503"
	expect "when to ask again" "$answer" "Retry-After: 30"
	refuse "without the page" "$answer" "<html"
done
for door in $portal $login; do
	expect "$door has the letters of the page" "$(ask $door /static/fonts/archivo-latin-standard-5.3.0.woff2 | head -12 | tr -d '\000')" "HTTP/1.1 200"
	expect "$door says that it goes on" "$(ask $door /_updating)" "HTTP/1.1 503"
done
refuse "nothing else is read from there" "$(ask $portal /static/fonts/../../data/updating)" "HTTP/1.1 200"

behind cut
for door in "$portal /api/bff/v1/agents POST" "$login $flow POST" "$agents /mcp POST"; do
	answer=$(ask $door)
	expect "what $door was saving when it closed is not known" "$answer" "HTTP/1.1 502"
	refuse "and nobody is told to repeat it" "$answer" "Retry-After"
done
expect "and whoever was reading is told when to ask again" "$(ask $portal /api/bff/v1/agents)" "Retry-After: 30"

behind 503
expect "accounts that are starting are the page too" "$(ask $login $flow)" "$page"
expect "but not what a program asks them" "$(ask $login /api/v3/flows/executor/company-login/ GET application/json)" "Retry-After: 30"
behind 200
expect "whoever is already open is let through" "$(ask $portal /)" "behind the door"
expect "and the accounts too" "$(ask $login $flow)" "behind the door"
answer=$(ask $portal /api/admin/permisos PUT application/json)
expect "but no permission is saved until the release is confirmed" "$answer" "HTTP/1.1 503"
expect "and whoever gives it is told why" "$answer" '{"error":"updating"}'
refuse "without the portal seeing it" "$answer" "behind the door"
expect "though everybody reads them" "$(ask $portal /api/admin/permisos GET application/json)" "behind the door"

rm "$folder/data/updating"
expect "without an update, a permission is saved" "$(ask $portal /api/admin/permisos PUT application/json)" "behind the door"
behind 503
answer=$(ask $login $flow)
expect "without an update, the accounts speak for themselves" "$answer" "behind the door"
refuse "and not the page" "$answer" "$page"
exit "$failed"
