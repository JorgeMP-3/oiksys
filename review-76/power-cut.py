# What a power cut leaves behind, for the review of pull request 76 and of update-application. Not part of the product.
# Runs the installer's own functions on an ext4 image and copies the image at several moments: what the copy holds is
# what had really reached the disk. Docker is replaced by nothing; the pauses stand for the time the services take.
#   mkdir commit && git archive COMMIT deploy/server | tar -x -C commit
#   sudo unshare -m python3 -I power-cut.py "$PWD/commit" add|update [flushed]     (flushed: sync before confirming the update)
import hashlib, json, os, shutil, subprocess, sys, tempfile, time
from pathlib import Path
from types import SimpleNamespace
here = Path(__file__).resolve().parent; tree, op = sys.argv[1:3]; flushed = "flushed" in sys.argv
sys.path.insert(0, str(Path(tree) / "deploy/server")); import applications as a
work = Path(tempfile.mkdtemp(prefix="power-cut-")); image, mnt = work / "disk.img", work / "mnt"; mnt.mkdir(exist_ok=True)
sh = lambda *c: subprocess.run(c, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
sh("truncate", "-s", "96M", str(image)); sh("mkfs.ext4", "-q", "-F", str(image)); sh("mount", "-o", "loop", str(image), str(mnt))
state = mnt / "oiksys"; state.mkdir()
def flush(p):
    d = os.open(p, os.O_DIRECTORY); os.fsync(d); os.close(d)
for d in ("release/deploy/server", "site", "caddy"): (state / d).mkdir(parents=True)
(state / "release" / a.OPERATOR).write_text("x")
(state / "site/roles.json").write_text(json.dumps({"roles": [{"id": "admin"}, {"id": "member"}, {"id": "client"}]}))
a.catalogue = lambda site, revision, names: [{"id": n, "path": "citas", "page": True, "health": "/api/citas/salud", "timeout": 5} for n in names]
real = subprocess.run
a.subprocess = SimpleNamespace(run=lambda c, **k: real(c, **k) if c[0] == "cp" else SimpleNamespace(returncode=0, stdout=""), check_output=subprocess.check_output, CalledProcessError=subprocess.CalledProcessError)
def quiet(*c, **k):
    if c[:1] == ('up',): time.sleep(3)
pkg = work / "pkg"; shutil.rmtree(pkg, ignore_errors=True); shutil.copytree(here / "package", pkg)
args = SimpleNamespace(action="add-app", directory=pkg, roles=["admin", "member"]); args.digest = a.digest(a.manifest_bytes(pkg), pkg / "server")
marker, pending = state / "maintenance", state / ".application-change"
def add():
    a.prepare(state, "test", args); a.store(marker, b"application"); flush(state)
if op == "update":
    add(); a.apply(state, quiet); marker.unlink(); shutil.rmtree(pending)
    data = state / "applications/cita/data"; (data / "citas.json").write_text(json.dumps([{"cliente": "Pino", "texto": "cita %d" % i} for i in range(20000)]))
    import sqlite3; db = sqlite3.connect(data / "citas.db"); db.execute("create table c(t)"); db.executemany("insert into c values(?)", [("cita %d" % i,) for i in range(20000)]); db.commit(); db.close()
    sh("sync", "-f", str(mnt)); before = {p.name: (p.stat().st_size, hashlib.sha256(p.read_bytes()).hexdigest()) for p in data.iterdir()}
    m = json.loads((pkg / a.MANIFEST).read_text()); m["version"] = "1.0.1"; (pkg / a.MANIFEST).write_text(json.dumps(m))
    args = SimpleNamespace(action="update-app", id="cita", directory=pkg); args.digest = a.digest(a.manifest_bytes(pkg), pkg / "server")
    a.prepare(state, "test", args); a.store(marker, b"application-update"); flush(state)
    a.try_update(state, "test", quiet); (flushed and sh("sync", "-f", str(mnt))); a.store(marker, b"application-ready"); flush(state)          # as change_application()
    a.finish_update(state, quiet, True); marker.unlink(); flush(state); shutil.rmtree(pending)       # as finish_application_update(True)
    print("update-app has finished: 'Application updated: cita'")
else:
    sh("sync", "-f", str(mnt)); add(); print("add-app has written its marker")
start = time.monotonic()
for at in (1, 10, 18):
    time.sleep(max(0, at - (time.monotonic() - start)))
    cut, look = work / f"cut-{at}.img", work / f"look-{at}"; look.mkdir(exist_ok=True)
    shutil.copyfile(image, cut); sh("mount", "-o", "loop", str(cut), str(look)); s = look / "oiksys"
    if op == "add":
        files = {str(p.relative_to(s)): p.stat().st_size for p in (s / ".application-change/package/server").glob("*")}
        try: a.apply(s, quiet); result = "start goes on"
        except Exception as e: result = "start: " + str(e)
        print(f"power off {at:2d}s later: marker={ (s / 'maintenance').exists() } {files} -> {result}")
    else:
        d = s / "applications/cita/data"; now = {p.name: (p.stat().st_size, hashlib.sha256(p.read_bytes()).hexdigest()) for p in d.iterdir()} if d.exists() else {}
        left = [str(p.relative_to(s)) for p in s.rglob("citas.db") if p.parent != d]
        print(f"power off {at:2d}s later: " + ", ".join(f"{n} {before[n][0]} -> {now.get(n, ('gone',))[0]} bytes{'' if now.get(n) == before[n] else ' LOST'}" for n in sorted(before)), "| marker", (s / "maintenance").read_text() if (s / "maintenance").exists() else "none", "| other copy", left or "none")
    sh("umount", str(look)); cut.unlink()
sh("umount", str(mnt))
shutil.rmtree(work)
