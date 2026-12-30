#!/usr/bin/env python3
"""Reproduce the first full Python collection after an idle sign-in service has gone to swap.

Run as root on a disposable Linux lab with disk swap and writable cgroup v2 controllers.
Only the login container loses memory and has its disk reads slowed down.
"""
import json
from pathlib import Path
import subprocess
import sys
import time


def docker(*args):
    return subprocess.check_output(["docker", *args, "oiksys-login-1"], text=True).strip()


def writes():
    return {device: int(dict(pair.split("=") for pair in fields).get("wbytes", 0))
            for device, *fields in (line.split() for line in (group / "io.stat").read_text().splitlines())}


if json.loads(Path("/var/lib/oiksys/settings.json").read_text())["LAB"] != "1":
    sys.exit("Only run this on a disposable lab")

# Both processes must still have their first collection ahead of them.
docker("restart")
for _ in range(120):
    if docker("inspect", "-f", "{{.State.Health.Status}}") == "healthy":
        break
    time.sleep(1)
else:
    sys.exit("Sign-in did not start")

container, pid = docker("inspect", "-f", "{{.Id}} {{.State.Pid}}").split()
group = Path("/sys/fs/cgroup") / Path(f"/proc/{pid}/cgroup").read_text().strip().removeprefix("0::/")
limit = group / "io.max"
if group.name not in (container, f"docker-{container}.scope") or limit.read_text().strip():
    sys.exit("Need a separate login cgroup without disk limits")

before = writes()
try:
    (group / "memory.reclaim").write_text("320M swappiness=max")
except BlockingIOError:
    # The kernel can reclaim less than requested. Check what it actually wrote.
    pass
devices = [dev for dev, size in writes().items() if size - before.get(dev, 0) >= 200 * 1024**2]
if len(devices) != 1:
    sys.exit("Need at least 200 MiB paged out to one disk")

# A first page may be slow. Nobody should get a 503 because Gunicorn killed a busy process.
device = devices[0]
try:
    limit.write_text(f"{device} riops=1200")
    subprocess.run([sys.executable, Path(__file__).with_name("cancel.py"), "--night"], check=True)
finally:
    limit.write_text(f"{device} riops=max")
