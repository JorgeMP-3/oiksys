"""Only in the disposable Incus guest. Never expose a credential to a terminal."""
from pathlib import Path
import json
import secrets
import subprocess as sp
import sys
import uuid

root = Path("/srv/product")
sub = root / "trial"
node = "node:24.24.0-bookworm"
python = "python:3.12.10-slim-bookworm"
docker = ["docker", "run", "--rm", "--network", "lab", "--log-driver", "none", "-i", "-w", "/work",
          "-v", f"{root}:/work:ro", "-e", "PYTHONDONTWRITEBYTECODE=1"]
cases = sys.argv[1:] or ["direct", "native", "official", "feed", "notice"]
if cases == ["notice"]:
    rows = [dict(project=str(uuid.uuid4()), user=str(uuid.uuid4())) for _ in range(2)]
else:
    raw = sp.check_output(["docker", "exec", "-i", "api", "python", "manage.py", "shell", "-v", "0"],
                          input=(sub / "seed.py").read_bytes())
    rows = json.loads(raw.splitlines()[-1])
    assert len(rows) == 2

service, events = secrets.token_hex(32), secrets.token_hex(32)
data = dict(service=service, events=events)
setup = dict(data, input=[{k: row[k] for k in ("project", "user")} for row in rows])
portal = sp.Popen([*docker, "--name", "portal", node, "node", "trial/portal.mjs"], stdin=sp.PIPE)
try:
    portal.stdin.write(json.dumps(setup).encode())
    portal.stdin.close()
    for case in cases:
        args = ["-v", "/srv/native:/native:ro", "-e", "PYTHONPATH=/native:/work/mcp",
                "--tmpfs", "/state", python, "python", "-u", "trial/" + case + ".py"]
        entry = dict(data, rows=rows)
        if case == "official":
            args = ["-v", "/srv/official:/official:ro", "-e", "PYTHONPATH=/official", python,
                    "python", "-u", "trial/official.py"]
        if case == "notice":
            entry = data
            args = ["-v", "/srv/web:/web:ro", "-v", "/srv/receipts:/receipts", node, "node", "trial/notice.mjs"]
        sp.run([*docker, "--name", "probe", *args], input=json.dumps(entry).encode(), check=True)
finally:
    sp.run(["docker", "stop", "-t", "1", "portal"], stdout=sp.DEVNULL, stderr=sp.DEVNULL)
    portal.wait(timeout=5)
