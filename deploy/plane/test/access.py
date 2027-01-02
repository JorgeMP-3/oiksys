"""Pass short-lived credentials for the disposable example over pipes only."""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import subprocess
import time
import uuid

HERE = Path(__file__).resolve().parents[1]
ROOT = Path("/var/lib/plane")
SHELL = ["docker", "exec", "-i", "plane-api-1", "python", "manage.py", "shell", "-c"]


def example_only():
    if json.loads((ROOT / "board.json").read_text()) != json.loads((HERE / "example.json").read_text()):
        raise SystemExit("Disposable example only")


@contextmanager
def temporary_key(mailbox):
    example_only()
    if mailbox not in ("owner", "member"):
        raise ValueError("mailbox")
    label = "Trial-" + uuid.uuid4().hex
    header = ("from plane.db.models import User, APIToken; from django.utils import timezone; "
              "from datetime import timedelta; "
              f"user = User.objects.get(email='{mailbox}@example.test'); label = '{label}'; ")
    create = header + ("print(APIToken.objects.create(user=user, label=label, "
                       "expired_at=timezone.now()+timedelta(minutes=15)).token)")
    try:
        result = subprocess.check_output([*SHELL, create])
        keys = re.findall(rb"^plane_api_[0-9a-f]{32}$", result, re.M)
        if len(keys) != 1:
            raise RuntimeError("Could not issue a temporary rehearsal key")
        yield keys[0]
    finally:
        subprocess.run([*SHELL, header + "APIToken.objects.filter(user=user,label=label).delete()"],
                       check=True, stdout=subprocess.DEVNULL)


if __name__ == "__main__":
    with temporary_key("owner") as key:
        os.environ["NODE_EXTRA_CA_CERTS"] = str(ROOT / "tls/caddy/pki/authorities/local/root.crt")
        start = time.monotonic()
        subprocess.run(["node", HERE.parent / "plane-tasks/check-plane.mjs", "https://plane.example.test/equipo"],
                       check=True, input=key)
        print(f"Compatibility {time.monotonic() - start:.1f} s")
