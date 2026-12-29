"""Only in a disposable system container, with the example installation."""
import json
from pathlib import Path
import subprocess
import sys
import time
import mail

here = Path(__file__).resolve().parents[1]
if __name__ == "__main__":
    start = time.monotonic()
    example = json.loads((here / "example.json").read_text())
    size = example["file_limit_mib"] * 1024**2
    steps = next(k["steps"] for k in example["kinds"] if k["id"] == "video")
    action = sys.argv[1]
    if action not in ("install", "restore"):
        raise SystemExit("trial.py install|restore")
    if action == "restore":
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
            subprocess.run([here / "plane", "install", here / "example.json", "--password-stdin", "--relay-ca", mail.cert],
                           input=(mail.password + "\n").encode(), check=True)
        else:
            subprocess.run([here / "plane", "restore"], check=True)
        print(f"{action} {time.monotonic() - start:.1f} s", flush=True)
        # Another machine receives a fresh test mailbox. Configure it only in this invented drill.
        if action == "restore":
            Path("/var/lib/plane/relay-ca.pem").write_bytes(mail.cert.read_bytes())
            api = subprocess.check_output(["docker", "ps", "-q", "--filter", "name=^/plane-api-1$"]).strip()
            subprocess.run(["docker", "exec", "-i", api, "python", "manage.py", "shell", "-c",
                            "import sys; from plane.license.models import InstanceConfiguration as C; "
                            "from plane.license.utils.encryption import encrypt_data as enc; "
                            "C.objects.filter(key='EMAIL_HOST_PASSWORD').update(value=enc(sys.stdin.read()))"],
                           input=mail.password.encode(), check=True)
        def fixture(mode):
            result = subprocess.check_output(["docker", "exec", "-i", "plane-api-1", "python", "manage.py", "shell", "-c",
                                             (here / "test/fixture.py").read_text()], input=json.dumps([mode, steps, size]).encode())
            return next(line[8:] for line in result.decode().splitlines() if line.startswith("FIXTURE "))

        ids = fixture("create" if action == "install" else "verify")
        with subprocess.Popen(["node", here / "test/phone.mjs", ids, str(size)], stdin=subprocess.PIPE) as browser:
            try:
                code = mail.codes.get(timeout=60)
                browser.communicate((code + "\n").encode(), timeout=140)
                if browser.returncode:
                    raise RuntimeError("Browser check failed")
            finally:
                if browser.poll() is None:
                    browser.kill()
        fixture("verify")
        subprocess.run(["/etc/oiksys/backup-pre"], check=True)
        print("Dump verified", flush=True)
    finally:
        server.shutdown()
        server.server_close()
