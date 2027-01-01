#!/usr/bin/env python3
"""Check the local Caddy listeners. A Tailscale installation also needs a check from the tailnet."""
from http.client import HTTPConnection
import json
from pathlib import Path
import socket
import ssl
import subprocess

root = Path("/var/lib/oiksys")
config = json.loads((root / "settings.json").read_text())
lab = config["LAB"] == "1"
assert lab or (config["FIRST_ADMIN"].endswith(".test") and ":" in config["PORTAL"])
portal, login = config["PORTAL"], config["LOGIN"]
# Empty or absent while the door for agents is closed.
door = config.get("AGENTS")
tailnet = ":" in portal
if not tailnet:
    context = ssl.create_default_context(cafile=root / "caddy/caddy/pki/authorities/local/root.crt")
revision = (root / "release/revision").read_text().strip()


def check(host, path, expected, headers=None, redirect=False, method="GET"):
    port = int(host.split(":")[1]) if tailnet else (80 if redirect else 443)
    conn = HTTPConnection("127.0.0.1", port, timeout=10)
    sock = socket.create_connection(("127.0.0.1", port), timeout=10)
    conn.sock = sock if tailnet or redirect else context.wrap_socket(sock, server_hostname=host)
    try:
        conn.request(method, path, headers={"Host": host, **(headers or {})})
        response = conn.getresponse()
        print(host, path, response.status)
        assert response.status in expected, (path, response.status)
        assert not response.getheader("X-Oiksys-Identity")
        if redirect:
            assert response.getheader("Location") == "https://" + host + path
        elif tailnet:
            assert response.getheader("Strict-Transport-Security") is None
        else:
            assert response.getheader("Strict-Transport-Security") == "max-age=31536000"
        if path == "/auth/oidc/login":
            assert response.getheader("Location").startswith("https://" + login + "/application/o/authorize/?")
            prefix = "lab" if lab else "oiksys"
            name = f"__Host-{prefix}-{port}-nexo-flow" if tailnet else "__Host-nexo-flow"
            assert response.getheader("Set-Cookie", "").startswith(name + "=")
    finally:
        conn.close()


def docker(*args):
    return subprocess.check_output(["docker", *args], text=True)


bindings, running = set(), set()
for container in docker("ps", "--filter", "label=com.docker.compose.project=oiksys", "-q").split():
    running.add(docker("inspect", "-f", '{{index .Config.Labels "com.docker.compose.service"}}', container).strip())
    ports = json.loads(docker("inspect", "-f", "{{json .NetworkSettings.Ports}}", container))
    for port, targets in (ports or {}).items():
        for target in targets or []:
            bindings.add((port, target["HostIp"], target["HostPort"]))
if tailnet:
    assert bindings == {("8083/tcp", "127.0.0.1", portal.split(":")[1]),
                        ("8084/tcp", "127.0.0.1", login.split(":")[1]),
                        *([("8085/tcp", "127.0.0.1", door.split(":")[1])] if door else [])}, bindings
else:
    assert bindings == {("80/tcp", "0.0.0.0", "80"), ("443/tcp", "0.0.0.0", "443")}, bindings
assert ("connector" in running) == bool(door), running
notices = ["LICENSE", "devkit/LICENSE", "THIRD_PARTY_NOTICES.md", "licenses/node-LICENSE.txt",
           "licenses/postgres-LICENSE.txt", "public/_frame/v1/fonts/archivo-LICENSE.txt",
           "public/_frame/v1/fonts/jetbrains-mono-LICENSE.txt"]
if (root / "release/public/brand/rubik-latin-variable.woff2").is_file():
    notices.append("public/brand/rubik-OFL.txt")
for notice in notices:
    docker("exec", "oiksys-portal-1", "test", "-s", "/app/" + notice)
for secret in (root / "secrets").iterdir():
    assert secret.is_file() and not secret.is_symlink() and secret.stat().st_mode & 0o077 == 0
if not tailnet:
    for host in filter(None, (login, portal, door)):
        check(host, "/", [308], redirect=True)
check(portal, "/", [200, 302])
check(portal, "/auth/metodos", [200])
check(portal, "/equipo/", [302])
check(portal, "/auth/oidc/login", [302])
# Only a POST reaches the portal, which still checks its origin and request body.
check(portal, "/auth/callback", [403], method="POST")
check(portal, "/auth/callback", [404], method="PUT")
for path in ["/auth/session", "/api/admin/invitations", "/source/oiksys-" + revision + ".tar.gz"]:
    check(portal, path, [401], {"X-Oiksys-Identity": "untrusted", "X-Forwarded-Host": login, "Remote-User": "unknown"})
for path in ["/internal/auth/v1/verify", "/internal/identity/v1/me", "/internal/context/v1/read", "/internal/requests/v1/list", "/healthz", "/__entrar", "/auth/login", "/auth/callback"]:
    check(portal, path, [404])
for path in ["/", "/if/admin/", "/if/flow/initial-setup/", "/api/v3/flows/executor/initial-setup/",
             "/api/v3/core/users/", "/application/o/token/", "/application/o/oiksys-app/jwks/"]:
    check(login, path, [404])
# «Volver al portal» in the pages of the accounts service leads to the portal.
check(login, "/flows/-/cancel/", [302])
for path in ["/if/flow/company-login/", "/if/flow/company-activate/", "/if/flow/company-cancel/", "/static/brand/logo.svg", "/static/brand/logo-on-dark.svg",
             "/static/fonts/archivo-latin-standard-5.3.0.woff2",
             "/static/fonts/jetbrains-mono-latin-wght-5.3.0.woff2"]:
    check(login, path, [200])
if door:
    for secret in (root / "connector/secrets").iterdir():
        assert secret.is_file() and not secret.is_symlink() and secret.stat().st_mode & 0o077 == 0
    # Without a token there is only the way to ask for one. Nothing internal and no page of the portal is behind this name.
    check(door, "/mcp", [401], method="POST")
    for path in ["/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-authorization-server"]:
        check(door, path, [200])
    check(door, "/oauth/authorize", [400])
    for path in ["/", "/healthz", "/internal/connections/v1/all", "/internal/context/v1/read", "/internal/requests/v1/list", "/internal/", "/api/bff/v1/agents", "/auth/metodos",
                 "/oauth/connect/../../internal/connections/v1/all", "//internal/connections/v1/all"]:
        check(door, path, [404], {"X-Forwarded-Host": portal, "Authorization": "Bearer untrusted"})
    # A way out would let whoever writes to an agent make the connector call them.
    out = subprocess.run(["docker", "exec", "oiksys-connector-1", "python", "-c",
                          "import socket; socket.create_connection(('1.1.1.1', 443), 5)"], capture_output=True)
    assert out.returncode, "The connector can reach the internet"
