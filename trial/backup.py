"""Only inside the disposable guest. Real cold archive operations and restic, synthetic services."""
import hashlib
import json
import os
from pathlib import Path
import runpy
import secrets
import subprocess as sp
from unittest.mock import patch

os.environ["TMPDIR"] = "/srv"
fixture = runpy.run_path("deploy/server/test/site.py")["Installation"]()
fixture.setUp()
try:
    with patch("secrets.token_hex", return_value="placeholder"), patch("secrets.token_bytes", return_value=b"placeholder"):
        archive = fixture.installation()
    root = archive.parent
    env = dict(os.environ, RESTIC_REPOSITORY=str(root / "repo"), RESTIC_PASSWORD=secrets.token_hex(32),
               GOMAXPROCS="2", RESTIC_CACHE_DIR=str(root / "cache"))

    def restic(*args):
        return sp.check_output(["/srv/restic", *args], env=env, text=True)

    def digest(path):
        return hashlib.sha256(path.read_bytes()).digest()

    restic("init")
    # One illustrative cold data file. This is not a database workload or a size prediction.
    sample = fixture.state / "postgres/18/docker/base/4/illustration"
    sample.write_bytes(os.urandom(16 * 1024 * 1024))
    ids = []
    integrity = []
    for i in [1, 2]:
        if i == 2:
            with sample.open("r+b") as output:
                output.seek(4096)
                output.write(os.urandom(4096))
        path = root / f"night{i}.tgz"
        fixture.ops["backup"](path)
        assert path.stat().st_mode & 0o777 == 0o600
        summary = json.loads(restic("backup", "--json", str(path)).splitlines()[-1])
        print("Archive bytes", path.stat().st_size, "new repository bytes", summary["data_added_packed"])
        ids.append(summary["snapshot_id"])
        integrity.append((digest(path), digest(sample)))
        path.unlink()
    assert len(json.loads(restic("snapshots", "--json"))) == 2
    for options, expected in [([], 2), (["--group-by", "host"], 1)]:
        groups = json.loads(restic("forget", "--dry-run", "--json", "--keep-last", "1", *options))
        keep = sum(len(group["keep"] or []) for group in groups)
        print("Retention simulation, keep last 1", options or "defaults", "retained", keep)
        assert keep == expected
    restic("check", "--read-data")
    print("Both snapshots passed a full read")
    fixture.state.rename(root / "original")
    for i, snapshot in enumerate(ids, 1):
        output = root / f"restore{i}"
        restic("restore", snapshot, "--target", str(output))
        path, = list(output.rglob(f"night{i}.tgz"))
        assert digest(path) == integrity[i - 1][0] and path.stat().st_mode & 0o777 == 0o600
        fixture.ops["restore"](path)
        assert digest(sample) == integrity[i - 1][1]
        fixture.state.rename(root / f"recovered{i}")
    print("Two exact archives, private mode, real installer validation and extraction OK")
finally:
    fixture.doCleanups()
