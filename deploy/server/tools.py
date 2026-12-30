"""An installed collector, publisher and one fixed connection to the Git API. Absent until explicitly enabled."""
import getpass
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import warnings
from durable import flush_directory, flush_filesystem, store

TEXT = json.loads(Path(__file__).with_name("tools.es.json").read_text())
IMAGE = "oiksys-tools"
BUILDER = "oiksys-rebuilder"
# Until an owner connects GitHub from Administración there is no token. The two files stay valid, with a key that is not
# one, so that a release that only knows tokens still starts after a rollback. collector.mjs knows this name.
NOBODY = "oiksys-not-connected"
NO_KEY = b"there-is-no-token-here"
FOLDERS = ("published", "published/.handed-in", "collector", "publisher", "api", "app")
NAME = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?")
MANIFEST = "tools.yaml"
EXIT = "git-api.yaml"


def enabled(state):
    return (state / "tools").exists()


def status(state):
    if not enabled(state):
        return
    result = subprocess.run(["du", "-sk", state / "tools/published/.handed-in"], capture_output=True, text=True)
    print(TEXT["usage"].format(kib=result.stdout.split()[0]) if result.returncode == 0 else TEXT["unavailable"])


def require_support(release):
    if not (release / "deploy/rebuild/server.mjs").is_file() or not all(
            (release / "deploy/server" / name).is_file() for name in (MANIFEST, EXIT)):
        raise ValueError(TEXT["first"])


def organization(state):
    name = (state / "tools/organization").read_text().strip()
    if not NAME.fullmatch(name):
        raise ValueError(TEXT["invalid"])
    return name


def connects(release):
    """Whether an owner can connect GitHub from Administración in that release."""
    return (release / "deploy/herramientas/connection.mjs").is_file()


def prepare(state):
    """The private folder of the connection, in an installation from before it. Docker would create it for root."""
    folder = state / "tools/app"
    if enabled(state) and not folder.exists():
        folder.mkdir(mode=0o700)
        os.chown(folder, 1000, 1000)
        flush_directory(state / "tools")


def read_key(state, release, name, lab):
    require_support(release)
    if name is None:
        if not connects(release):
            raise ValueError(TEXT["first"])
        print(TEXT["warningApp"], flush=True)
        return NO_KEY
    if not NAME.fullmatch(name):
        raise ValueError(TEXT["invalid"])
    if enabled(state) and organization(state) not in (name, NOBODY):
        raise ValueError(TEXT["different"])
    print(TEXT["warning"], flush=True)
    if lab:
        print(TEXT["lab"], flush=True)
    try:
        if lab and not sys.stdin.isatty():
            key = sys.stdin.buffer.readline(513).rstrip(b"\r\n")
        elif sys.stdin.isatty():
            with warnings.catch_warnings():
                warnings.simplefilter("error", getpass.GetPassWarning)
                key = getpass.getpass(TEXT["prompt"]).encode()
        else:
            raise ValueError(TEXT["private"])
    except (getpass.GetPassWarning, EOFError, OSError, UnicodeError):
        raise ValueError(TEXT["key"]) from None
    if not re.fullmatch(rb"[A-Za-z0-9_-]{16,512}", key):
        raise ValueError(TEXT["key"])
    return key


def discard_staging(state):
    # Only this private installer directory can hold an uncommitted key, even after SIGKILL.
    fresh = state / ".tools-incoming"
    if fresh.exists():
        shutil.rmtree(fresh)
        flush_directory(state)


def save(state, name, key):
    name = name or NOBODY
    # The maintenance marker prevents a backup until start has recovered any interrupted change.
    target, fresh = state / "tools", state / ".tools-incoming"
    discard_staging(state)
    fresh.mkdir(mode=0o700)
    try:
        store(fresh / "key", key, private=True)
        if enabled(state):
            (fresh / "key").replace(target / "key")
            if organization(state) != name:
                store(target / "organization", name.encode())
            flush_directory(target)
            # The last decision counts: this token, and not the application that somebody connected before.
            for file in ("connection.json", "pending.json"):
                (target / "app" / file).unlink(missing_ok=True)
            if (target / "app").exists():
                flush_directory(target / "app")
            return
        store(fresh / "organization", name.encode())
        for folder in FOLDERS:
            path = fresh / folder
            path.mkdir(mode=0o700)
            os.chown(path, 1000, 1000)
        flush_filesystem(fresh)
        fresh.rename(target)
        flush_directory(state)
    finally:
        discard_staging(state)


def check(state, release):
    if not enabled(state):
        return
    require_support(release)
    organization(state)
    root = state / "tools"
    key = (root / "key").lstat()
    if not (stat.S_ISREG(key.st_mode) and key.st_uid == 1000 and stat.S_IMODE(key.st_mode) == 0o400
            and 16 <= key.st_size <= 512 and key.st_nlink == 1):
        raise ValueError(TEXT["incomplete"])
    for folder in FOLDERS:
        # An installation or a copy from before the connection has no folder for it until it starts (`prepare`).
        if folder == "app" and not (root / folder).exists():
            continue
        info = (root / folder).lstat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != 1000 or stat.S_IMODE(info.st_mode) != 0o700:
            raise ValueError(TEXT["incomplete"])


def compose(state, config, files, lab):
    if not enabled(state):
        return
    name = organization(state)
    host = "http://localhost" if lab else "https://github.com"
    config["TOOLS_ADDRESS"] = f"{host}/{name}"
    files.extend(["-f", MANIFEST])
    if not lab:
        files.extend(["-f", EXIT])
