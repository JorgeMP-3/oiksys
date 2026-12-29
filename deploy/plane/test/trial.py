"""Only in a disposable system container, with the example installation."""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import queue
import signal
import subprocess
import sys
import time
import mail

here = Path(__file__).resolve().parents[1]


def checkpoint(name):
    # When a portal is present, let the outer command operate it across the zone boundary.
    if "--join" in sys.argv and input("JOIN " + name + "\n") != name:
        raise RuntimeError("Portal did not confirm " + name)


def read_codes(browser):
    received = {}
    deadline = time.monotonic() + 60
    while browser.poll() is None and time.monotonic() < deadline:
        try:
            address, code = mail.codes.get(timeout=1)
        except queue.Empty:
            continue
        received[address] = code
        if set(received) == set(mail.addresses):
            return json.dumps(received).encode()
    raise RuntimeError("Missing sign-in mail")


@contextmanager
def terminator():
    # Reuse the installed proxy image for a loopback-only simulation of the HTTPS edge.
    config = json.loads(Path("/var/lib/plane/compose.json").read_text())
    image = config["services"]["proxy"]["image"]
    edge = subprocess.check_output([
        "docker", "run", "--rm", "-d", "--network", "host", "--log-driver", "none",
        "--tmpfs", "/data", "--tmpfs", "/config", "-v", f"{here}/test/edge.caddy:/etc/caddy/Caddyfile:ro",
        image, "caddy", "run", "--config", "/etc/caddy/Caddyfile",
    ], text=True).strip()
    try:
        for _ in range(20):
            probe = subprocess.run([
                "docker", "exec", edge, "curl", "--max-time", "2", "--silent", "--fail", "--noproxy", "*",
                "--resolve", "plane.example.test:443:127.0.0.2", "--cacert", "/data/caddy/pki/authorities/local/root.crt",
                "https://plane.example.test/api/instances/",
            ], stdout=subprocess.DEVNULL)
            if not probe.returncode:
                yield edge
                return
            time.sleep(0.5)
        raise RuntimeError("HTTPS terminator unavailable")
    finally:
        subprocess.run(["docker", "stop", "-t", "2", edge], stdout=subprocess.DEVNULL)


if __name__ == "__main__":
    start = time.monotonic()
    example = json.loads((here / "example.json").read_text())
    size = example["file_limit_mib"] * 1024**2
    steps = next(k["steps"] for k in example["kinds"] if k["id"] == "video")
    action = sys.argv[1]
    if action not in ("install", "restore", "exercise"):
        raise SystemExit("trial.py install|restore|exercise")
    if action != "install":
        data = json.loads(Path("/var/lib/plane/board.json").read_text())
        if data != example:
            raise SystemExit("example only")
    hosts = Path("/etc/hosts")
    if "plane.example.test" not in hosts.read_text():
        with hosts.open("a") as out:
            out.write("\n127.0.0.1 plane.example.test relay.example.test\n")
    server = mail.start()
    try:
        if action == "install":
            subprocess.run([here / "plane", "install", here / "example.json", "--password-stdin", "--relay-ca", mail.cert,
                            "--defer-board"],
                           input=(mail.password + "\n").encode(), check=True)
            assert not Path("/var/lib/plane/kinds.json").exists()
            checkpoint("application")
            subprocess.run([here / "plane", "board"], check=True)
            checkpoint("kinds")
        elif action == "restore":
            subprocess.run([here / "plane", "restore"], check=True)
        else:
            subprocess.run([here / "plane", "check"], check=True)
        print(f"{action} {time.monotonic() - start:.1f} s", flush=True)
        # Another machine receives a fresh test mailbox. Configure it only in this invented drill.
        if action != "install":
            Path("/var/lib/plane/relay-ca.pem").write_bytes(mail.cert.read_bytes())
            api = subprocess.check_output(["docker", "ps", "-q", "--filter", "name=^/plane-api-1$"]).strip()
            subprocess.run(["docker", "exec", "-i", api, "python", "manage.py", "shell", "-c",
                            "import sys; from plane.license.models import InstanceConfiguration as C; "
                            "from plane.license.utils.encryption import encrypt_data as enc; "
                            "C.objects.filter(key='EMAIL_HOST_PASSWORD').update(value=enc(sys.stdin.read()))"],
                           input=mail.password.encode(), check=True)
            subprocess.run(["docker", "exec", api, "python", "manage.py", "clear_cache"], check=True)
        def fixture(mode):
            result = subprocess.run(["docker", "exec", "-i", "plane-api-1", "python", "manage.py", "shell", "-c",
                                     (here / "test/fixture.py").read_text()], stdout=subprocess.PIPE,
                                    input=json.dumps([mode, steps, size]).encode())
            if result.returncode:
                raise RuntimeError("Fixture check failed: " + mode)
            result = result.stdout
            return next(line[8:] for line in result.decode().splitlines() if line.startswith("FIXTURE "))

        ids = fixture("restored" if action == "restore" else "create")
        if action == "install" or "--invite" in sys.argv:
            mail.check_invitation()
        with terminator() as edge, subprocess.Popen(
            ["node", here / "test/phone.mjs", ids, str(size), edge], stdin=subprocess.PIPE, start_new_session=True
        ) as browser:
            try:
                codes = read_codes(browser)
                fixture("addresses")
                browser.communicate(codes, timeout=140)
                if browser.returncode:
                    raise RuntimeError("Browser check failed")
            finally:
                if browser.poll() is None:
                    browser.terminate()
                    try:
                        browser.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        os.killpg(browser.pid, signal.SIGKILL)
        fixture("verify")
        if action == "install" and "--join" in sys.argv:
            checkpoint("handoff")
            fixture("handoff")
        subprocess.run(["/etc/oiksys/backup-pre"], check=True)
        print("Dump verified", flush=True)
    finally:
        server.shutdown()
        server.server_close()
