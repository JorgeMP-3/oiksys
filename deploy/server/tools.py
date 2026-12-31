"""An installed collector, publisher and one fixed connection to the Git API. Absent until explicitly enabled.

What the folder is called is the whole decision: the tools are on, or off with the published pages open, or off with them
closed. One rename changes it, so a cut leaves the one before or the one after. A release from before `tools-off`, and the
timers that it leaves on the server, look only for «tools»: they find nothing, and open neither the deliveries nor the pages.
"""
from contextlib import suppress
import getpass
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import time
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
# As GitHub writes them, with capitals too (deploy/herramientas/git-app.mjs).
ORGANIZATION, APPLICATION = re.compile(r"(?i:[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?)"), re.compile(r"[a-z0-9](?:[a-z0-9-]{0,98}[a-z0-9])?")
MANIFEST = "tools.yaml"
EXIT = "git-api.yaml"
ON, KEPT, CLOSED = PLACES = ("tools", "tools-kept", "tools-closed")
# Any of them, and the ones that `move` puts aside.
FOLDER = re.compile("(?:" + "|".join(PLACES) + r")(?:-\d{8}-\d{6})?")
# What the portal gets while they are off, with what Administración says of it.
OFF = {KEPT: "tools-kept.yaml", CLOSED: "tools-closed.yaml"}


def place(state):
    """What was decided, or None if they have never been enabled."""
    return next((name for name in PLACES if (state / name).exists()), None)


def enabled(state):
    return place(state) == ON


def keeps(release):
    """Whether that release can leave the published pages open without taking in new ones."""
    return (release / "deploy/server" / OFF[KEPT]).is_file()


def services(state, lab):
    """What has the folder open now. It goes away before the rename: Docker makes the folder of a container again, empty and
    for root, if the server starts and it is not there."""
    return ["portal", *(["collector", "publisher", "rebuilder", *([] if lab else ["git-api"])] if enabled(state) else [])]


def move(state, target):
    """The decision. Another folder of before is only there if an earlier release enabled them again: it is put aside whole."""
    current = place(state)
    for name in PLACES:
        if name != current and (state / name).exists():
            aside = state / f"{name}-{time.strftime('%Y%m%d-%H%M%S')}"
            (state / name).rename(aside)
            print(TEXT["aside"].format(folder=aside), file=sys.stderr)
    if current not in (None, target):
        (state / current).rename(state / target)
    flush_directory(state)


def others(state):
    """The folders that are not the one that counts: put aside, or closed here before an earlier release enabled them again."""
    now = place(state)
    return sorted(path.name for path in state.glob("tools*") if path.name != now and FOLDER.fullmatch(path.name) and path.is_dir())


def registered(state, folder=None):
    """The applications of GitHub that the collector knows of, also one that somebody disconnected: they exist there until
    somebody deletes them. Only two names are taken from its files. None stands for a file that does not say them."""
    found = []
    for file in ("connection.json", "pending.json"):
        try:
            # The collector writes in that folder. Neither a link nor a pipe of its own is followed from here.
            with open(os.open(state / (folder or place(state)) / "app" / file, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), encoding="utf-8") as stream:
                value = json.loads(stream.read(100_000)) if stat.S_ISREG(os.fstat(stream.fileno()).st_mode) else {}
            one = (value["organisation"], value["slug"])
            if not (ORGANIZATION.fullmatch(one[0]) and APPLICATION.fullmatch(one[1])):
                one = None
        except FileNotFoundError:
            continue
        except (OSError, ValueError, KeyError, TypeError, RecursionError):
            # Whatever it left there. This runs with the portal closed, and nothing in that file may keep it so.
            one = None
        if one not in found:
            found.append(one)
    return found


def known(state, folder):
    """What one folder gave access to in GitHub, in words."""
    lines = [TEXT["leftApp"].format(organization=one[0], app=one[1]) if one else TEXT["leftUnknown"] for one in registered(state, folder)]
    try:
        name = organization(state, folder)
        if name != NOBODY:
            lines.append(TEXT["leftKey"].format(organization=name))
    except (OSError, ValueError):
        # What cannot be read is not «nothing».
        lines.append(TEXT["leftUnknownKey"])
    return ["- " + line for line in lines]


def left(state):
    """What goes on in GitHub with the tools off. Nothing here can take it away, nor see whether somebody did."""
    lines = known(state, place(state))
    return [TEXT["left"], *lines, TEXT["leftOthers"], TEXT["leftAgain"]] if lines else [TEXT["leftNothing"]]


def left_aside(state):
    """The same of each folder that is not used, or its access is forgotten. What the one that counts also has is not said again: it
    may be in use, and nobody has to delete it."""
    used = known(state, place(state))
    for folder in others(state):
        lines = [line for line in known(state, folder) if line not in used]
        yield "\n".join([TEXT["other"].format(folder=state / folder), *([TEXT["left"], *lines] if lines else [])])


def status(state):
    now = place(state)
    if now is None:
        return
    if now != ON:
        print("\n".join([TEXT["off"], TEXT["pagesKept" if now == KEPT else "pagesClosed"], TEXT["team"], *left(state), *left_aside(state), TEXT["on"]]), flush=True)
        return
    result = subprocess.run(["du", "-sk", state / "tools/published/.handed-in"], capture_output=True, text=True)
    print(TEXT["enabled"])
    print(TEXT["usage"].format(kib=result.stdout.split()[0]) if result.returncode == 0 else TEXT["unavailable"], flush=True)
    for one in left_aside(state):
        print(one, flush=True)


def restored(state, close):
    """A copy brings them back as they were that day, and the pages that were closed later open with the portal. Whoever restores reads
    it before that, or has asked in the same order that they stay closed."""
    now = place(state)
    if now in (None, CLOSED):
        return
    if close:
        move(state, CLOSED)
    print(TEXT["restoredClosed" if close else "restoredOn" if now == ON else "restoredKept"], flush=True)


def require_support(release):
    if not (release / "deploy/rebuild/server.mjs").is_file() or not all(
            (release / "deploy/server" / name).is_file() for name in (MANIFEST, EXIT)):
        raise ValueError(TEXT["first"])


def organization(state, folder=None):
    name = (state / (folder or place(state)) / "organization").read_text().strip()
    if not NAME.fullmatch(name):
        raise ValueError(TEXT["invalid"])
    return name


def connects(release):
    """Whether an owner can connect GitHub from Administración in that release."""
    return (release / "deploy/herramientas/connection.mjs").is_file()


def prepare(state):
    """The private folder of the connection, in an installation from before it. Docker would create it for root.

    And all of them private again: each one belongs to the program that writes in it, which can change that, and `check` would then
    leave the portal closed until somebody corrected it by hand."""
    folder = state / "tools/app"
    if enabled(state) and not folder.exists():
        folder.mkdir(mode=0o700)
        os.chown(folder, 1000, 1000)
        flush_directory(state / "tools")
    for name in FOLDERS if place(state) else ():
        # What is missing or is something else is for `check` to say.
        with suppress(OSError):
            at = os.open(state / place(state) / name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
            try:
                os.fchmod(at, 0o700)
            finally:
                os.close(at)


def read_key(state, release, name, lab):
    require_support(release)
    if name is None:
        if not connects(release):
            raise ValueError(TEXT["first"])
        print(TEXT["warningApp"], flush=True)
        return NO_KEY
    if not NAME.fullmatch(name):
        raise ValueError(TEXT["invalid"])
    if place(state) and organization(state) not in (name, NOBODY):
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
    target, fresh = state / (place(state) or ON), state / ".tools-incoming"
    discard_staging(state)
    fresh.mkdir(mode=0o700)
    try:
        store(fresh / "key", key, private=True)
        if target.exists():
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


def check(state, release, whole=False):
    """What each decision needs to start. `whole`: everything, before they are turned on again."""
    now = place(state)
    if now is None or (now == CLOSED and not whole):
        return
    root = state / now
    if now == KEPT and not whole:
        check_folders(root, FOLDERS[:1])
        return
    require_support(release)
    organization(state)
    key = (root / "key").lstat()
    if not (stat.S_ISREG(key.st_mode) and key.st_uid == 1000 and stat.S_IMODE(key.st_mode) == 0o400
            and 16 <= key.st_size <= 512 and key.st_nlink == 1):
        raise ValueError(TEXT["incomplete"])
    check_folders(root, FOLDERS)


def check_folders(root, folders):
    for folder in folders:
        # An installation or a copy from before the connection has no folder for it until it starts (`prepare`).
        if folder == "app" and not (root / folder).exists():
            continue
        info = (root / folder).lstat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != 1000 or stat.S_IMODE(info.st_mode) != 0o700:
            raise ValueError(TEXT["incomplete"])


def compose(state, release, config, files, lab):
    manifest = OFF.get(place(state))
    if manifest and (release / "deploy/server" / manifest).is_file():
        config.update(TOOLS_LEFT=" ".join("/".join(one) if one else "?" for one in dict.fromkeys(
            one for folder in (place(state), *others(state)) for one in registered(state, folder))))
        files.extend(["-f", manifest])
    if not enabled(state):
        return
    name = organization(state)
    host = "http://localhost" if lab else "https://github.com"
    config["TOOLS_ADDRESS"] = f"{host}/{name}"
    files.extend(["-f", MANIFEST])
    if not lab:
        files.extend(["-f", EXIT])
