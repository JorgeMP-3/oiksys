"""An installed collector, publisher and one fixed connection to the Git API. Absent until explicitly enabled."""
import getpass
import json
import os
from pathlib import Path
import re
import stat
import sys
import tempfile
import warnings
from durable import flush_directory, flush_filesystem, store

TEXT = json.loads(Path(__file__).with_name("tools.es.json").read_text())
IMAGE = "oiksys-tools"
BUILDER = "oiksys-rebuilder"
NAME = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?")
MANIFEST = "tools.yaml"
EXIT = "git-api.yaml"


def enabled(state):
    return (state / "tools").exists()


def require_support(release):
    if not (release / "deploy/rebuild/server.mjs").is_file() or not all(
            (release / "deploy/server" / name).is_file() for name in (MANIFEST, EXIT)):
        raise ValueError(TEXT["first"])


def organization(state):
    name = (state / "tools/organization").read_text().strip()
    if not NAME.fullmatch(name):
        raise ValueError(TEXT["invalid"])
    return name


def read_key(state, release, name, lab):
    require_support(release)
    if not NAME.fullmatch(name):
        raise ValueError(TEXT["invalid"])
    if enabled(state) and organization(state) != name:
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


def save(state, name, key):
    # A cut leaves either the old configuration or the new one. No temporary secret in the archive.
    target = state / "tools"
    with tempfile.TemporaryDirectory(dir=state.parent) as work:
        fresh = Path(work)
        store(fresh / "key", key, private=True)
        if enabled(state):
            (fresh / "key").replace(target / "key")
            flush_directory(target)
            return
        store(fresh / "organization", name.encode())
        for folder in ("published", "published/.handed-in", "collector", "publisher", "api"):
            path = fresh / folder
            path.mkdir(mode=0o700)
            os.chown(path, 1000, 1000)
        flush_filesystem(fresh)
        fresh.rename(target)
        flush_directory(state)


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
    for folder in ("published", "published/.handed-in", "collector", "publisher", "api"):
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
