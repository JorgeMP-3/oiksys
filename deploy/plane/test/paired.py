"""One disposable system container with a tailnet-style lab portal on two loopback ports."""
import ipaddress
import json
from pathlib import Path
import shutil
import subprocess
import sys
import time
import mail

state = Path("/var/lib/oiksys")
# For a portal-only release under review, supply this candidate separately.
kit = Path(__file__).resolve().parents[1]
plane, join = kit / "plane", kit / "join"
board = kit / "example.json"
link = Path("/root/plane-join")
data = Path("/var/lib/plane")


def run(*args, **kwargs):
    subprocess.run(args, check=True, **kwargs)


def main():
    settings = json.loads((state / "settings.json").read_text())
    if settings.get("LAB") != "1" or settings["PORTAL"] != "rehearsal.example.ts.net:8471":
        raise SystemExit("Disposable lab only")
    if json.loads(board.read_text())["host"] != "plane.example.test" or link.exists() or data.exists():
        raise SystemExit("Fresh example only")
    address = json.loads(subprocess.check_output(["ip", "-4", "-j", "addr", "show", "docker0"]))
    ip = address[0]["addr_info"][0]["local"]
    if not ipaddress.IPv4Address(ip).is_private:
        raise SystemExit("Private Docker bridge required")
    run(join, "--check")
    start = time.monotonic()
    with Path("/etc/hosts").open("a") as out:
        out.write("\n127.0.0.1 relay.example.test\n")
    server = mail.start()
    try:
        run(plane, "install", board, "--bind", ip, "--password-stdin", "--relay-ca", mail.cert,
            "--defer-board", input=(mail.password + "\n").encode())
        link.mkdir(mode=0o700)
        shutil.copyfile(data / "tls/caddy/pki/authorities/local/root.crt", link / "root.crt")
        (link / "target").write_text(f"plane.example.test {ip} equipo\n")
        run(join, link)
        policy = json.loads((state / "site/roles.json").read_text())["applications"]["plane-tasks"]
        assert policy["private_outside"] is True and policy["outside"] == "https://plane.example.test/equipo"
        route = json.loads((state / "applications.json").read_text())["services"]["way-out-plane-tasks"]
        assert route["extra_hosts"] == {"plane.example.test": ip} and route["dns"] == ["127.0.0.1"]
        assert route["environment"]["NODE_EXTRA_CA_CERTS"] == "/run/outside.crt"
        assert not (data / "kinds.json").exists()
        run(plane, "board")
        run("/etc/oiksys/backup-pre")
        shutil.copyfile(data / "kinds.json", link / "kinds.json")
        run(join, link, "kinds")
        check = subprocess.check_output(["docker", "exec", "oiksys-app-plane-tasks-1", "cat", "/data/kinds.json"])
        assert check == (link / "kinds.json").read_bytes()
        run(plane, "check")
        print(f"Plane, Tareas and kinds installed in {time.monotonic() - start:.1f} s", flush=True)
        if "--invite" in sys.argv:
            mail.check_invitation()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
