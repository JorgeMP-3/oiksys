"""A call every few minutes to a place outside, which writes to the owner when it is missing or says what is wrong.

A server that is off cannot tell anybody, so whoever tells is another machine, with Healthchecks. It hears three things
apart, because it writes only when one of them changes: a copy that is late would hide that the server fell the day
after. What this needs is outside the installation: a company restored on another server does not call in the place of
the real one. Neither does another one installed later on the same server: see `whose.py`.
"""
from contextlib import suppress
from datetime import datetime
import fcntl
import getpass
from http.client import HTTPException
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import time
from typing import Callable, NamedTuple
from urllib import error as errors, parse, request
import nightly
import whose
from durable import flush_directory, store

FOLDER = Path("/var/lib/oiksys-watch")
# When each trouble was first seen. A restart empties it, so the minutes before it count for nothing after it.
SEEN = Path("/run/oiksys-watch")
UNITS = Path("/etc/systemd/system")
SERVICE = "oiksys-watch"
EVERY = 2 * 60
# What the place waits for a call before it writes. A restart of the server fits in it.
SILENCE = 10 * 60
# What a trouble lasts before it is told: what comes back by itself, and what the installer closes on purpose.
PATIENCE, CLOSED = 5 * 60, 30 * 60
# What comes and goes never lasts. It is told when it has missed this much of the last hour, and that it is back when it
# has gone well for a while. A restart, an update and a copy within the same hour miss less.
HOUR, MISSED, STEADY = 60 * 60, 20 * 60, 15 * 60
# After this long the system stops a nightly copy, see TimeoutStartSec there.
NIGHT = 6 * 60 * 60
# Room to work: an update, and the database meanwhile. To it goes what the nightly copy asks for.
ROOM = 3 * 1024 ** 3
# The database writes in pieces of this size. Without room for one it goes on answering, but nobody can sign in.
FULL = 16 * 1024 ** 2
# Only the first of the three speaks by its silence. This is the longest that the place takes.
YEAR = 365 * 24 * 3600
RETRY = (5, 15)
# How long the trial leaves between the two mails.
TRIAL = 30
TEXT = json.loads(Path(__file__).with_name("watch.es.json").read_text())


class Host(NamedTuple):
    """What the installer lends to this: where things are, and how it checks that both addresses answer."""
    state: Path
    release: Path
    lock: Path
    answers: Callable


class Failure(Exception):
    """Why a call did not arrive. It never has the address, which is a secret."""
    def __init__(self, reason, **values):
        super().__init__(TEXT["failures"][reason].format(**values))


def arguments(commands):
    parser = commands.add_parser("watch", help="tell the owner by mail when this server falls, from another machine")
    orders = parser.add_subparsers(dest="order", required=True)
    orders.add_parser("set", help="say which Healthchecks writes to the owner").add_argument(
        "place", help="its address, https://...")
    orders.add_parser("test", help="send the owner the two mails, to see that they arrive")
    orders.add_parser("off", help="stop calling")
    orders.add_parser("run", help="what the timer runs")


def read(folder, name):
    # An empty file is one that a power cut left halfway.
    with suppress(FileNotFoundError, ValueError):
        return json.loads((folder / name).read_text())


def write(folder, name, value):
    """Always through the same second file: with the disk full, one try after another must not leave a trail."""
    part = folder / (name + ".part")
    part.write_text(json.dumps(value) + "\n")
    part.replace(folder / name)


def chosen(state):
    # In doubt it calls: a company that has lost part of its files is just what the owner has to hear.
    return whose.chosen(read(FOLDER, "settings.json"), state, untold=True)


def keep(place):
    store(FOLDER / "settings.json", (json.dumps(place) + "\n").encode(), True, os.getuid())


def disown():
    whose.disown(read(FOLDER, "settings.json"), keep)


def forget():
    """What was said until now, to another place or of another company."""
    for folder in (SEEN, FOLDER):
        (folder / "last.json").unlink(missing_ok=True)


def remembered():
    """What was said and seen. With the disk full only the one in memory is right, and a restart leaves the other."""
    return read(SEEN, "last.json") or read(FOLDER, "last.json") or {}


def uptime():
    return time.clock_gettime(time.CLOCK_BOOTTIME)


# The other machine

class Straight(request.HTTPRedirectHandler):
    """Another address would get the key too."""
    def redirect_request(self, *args):
        return None


def ask(address, body=None, key=None):
    headers = {"User-Agent": "OikSys", **({"X-Api-Key": key} if key else {})}
    try:
        with request.build_opener(Straight).open(request.Request(address, body, headers), timeout=15) as answer:
            return answer.read(1024 ** 2)
    except errors.HTTPError as error:
        raise Failure("keyRefused" if key and error.code in (401, 403) else "answer", code=error.code) from None
    except (OSError, HTTPException) as error:
        raise Failure("unreachable", detail=getattr(error, "reason", None) or type(error).__name__) from None


def call(address, well, text):
    for pause in (*RETRY, None):
        try:
            # A call that the place ignores, for example because there are too many, can also answer 200.
            if ask(address + ("" if well else "/fail"), text.encode()).strip() != b"OK":
                raise Failure("ignored")
            return
        except Failure:
            if pause is None:
                raise
            time.sleep(pause)


# What is looked at

def works(host):
    """Why nobody can work now, or None."""
    if not (host.state / "settings.json").exists():
        return "missing"
    if shutil.disk_usage(host.state).free < FULL:
        return "full"
    try:
        seen = subprocess.run(["docker", "ps", "--filter", "name=^/oiksys-", "--format", "{{.Names}} {{.Status}}"],
                              capture_output=True, text=True, timeout=20, check=True).stdout.splitlines()
    except (OSError, subprocess.SubprocessError):
        return "docker"
    healthy = {line.split()[0] for line in seen if line.endswith("(healthy)")}
    for service, trouble in (("postgres", "database"), ("login", "accounts"), ("portal", "portal"), ("proxy", "portal")):
        if f"oiksys-{service}-1" not in healthy:
            return trouble
    try:
        host.answers()
    except Exception:
        return "address"


def busy(lock):
    """Whether the installer is at work. Shared and only for an instant, so as not to be in its way."""
    try:
        with open(lock) as stream:
            fcntl.flock(stream, fcntl.LOCK_SH | fcntl.LOCK_NB)
    except BlockingIOError:
        return True
    except FileNotFoundError:
        pass
    return False


def disk(host, told):
    """How much is left and how much is needed, in bytes, on the fullest of the disks that the company uses."""
    folders = [host.state, FOLDER]
    with suppress(OSError, subprocess.SubprocessError):
        folders.append(Path(subprocess.check_output(["docker", "info", "-f", "{{.DockerRootDir}}"], text=True,
                                                    stderr=subprocess.DEVNULL, timeout=20).strip()))
    free = min(shutil.disk_usage(folder).free for folder in folders if folder.exists())
    # The nightly copy asks for up to four times the last one, see check_space there. While it is being made it has that
    # room already, and gives it back. That does not mend a disk that was short before.
    night = nightly.chosen(host.state) and nightly.read("last.json") or {}
    needed = ROOM + (0 if copying(night) and not told else 4 * (night.get("good") or {}).get("bytes", 0))
    # Once told, it takes some more to say that it is over, or a disk at the edge would write all day.
    return free, needed, free < needed + (ROOM // 3 if told else 0)


def copying(night):
    """Whether tonight's copy is being made. One that was cut looks the same, but not for ever."""
    if not night.get("began") or night.get("ended"):
        return False
    return 0 <= time.time() - datetime.fromisoformat(night["began"]).timestamp() < NIGHT


def copy_age(state):
    """How old the last good copy is, in seconds. Without any, since they were asked for. None if nobody did.

    Only by its date: `failed` says nothing of a night on which the program could not even begin.
    """
    if not nightly.chosen(state):
        return None
    good = (nightly.read("last.json") or {}).get("good")
    since = datetime.fromisoformat(good["taken"]).timestamp() if good else nightly.path("settings.json").stat().st_mtime
    return time.time() - since


def gigabytes(size):
    return f"{size / 1024 ** 3:.1f}".replace(".", ",")


# What is said

def lasting(name, trouble, limit):
    """Whether it has been there for longer than it may."""
    seen = read(SEEN, "seen.json") or {}
    if trouble:
        seen.setdefault(name, uptime())
    else:
        seen.pop(name, None)
    write(SEEN, "seen.json", seen)
    return bool(trouble) and uptime() - seen[name] >= limit


def missed(last, now, trouble, held):
    """Add to `last` what was lost since the look before, and say whether it is too much for an hour."""
    gap = now - last.get("looked", now)
    lost = [one for one in last.get("lost", []) if 0 <= now - one[0] < HOUR]
    if not 0 <= gap < SILENCE:
        # The place has already told a silence like this one. Or somebody has changed the clock.
        lost, last["bad"] = [], now
    elif trouble or gap > 1.5 * EVERY:
        # Without looks the server was off, also if all is well now.
        lost.append([now, gap, held])
        last["bad"] = now
    last.update(looked=now, lost=lost)
    return sum(gap for _, gap, held in lost if not held) >= MISSED or sum(gap for _, gap, _ in lost) > CLOSED


def is_down(told, now):
    """Whether the last mail of the owner says that nothing works: this said so, or was silent for too long."""
    return bool(told) and (not told["well"] or not 0 <= now - told["at"] < SILENCE)


def company(host, last):
    """What to say of the company, or None to say nothing."""
    now, held, trouble, told = time.time(), busy(host.lock), works(host), last.get("works")
    # The minutes that the installer had it closed do not count for the shorter wait, and all count for the longer one.
    over = [lasting("works", trouble and not held, PATIENCE), lasting("closed", trouble, CLOSED)]
    often = missed(last, now, trouble, held)
    if trouble and (any(over) or told and not told["well"] and not last.get("unsteady")):
        return False, TEXT["troubles"]["long" if held and any(over) else trouble]
    if often and last["bad"] == now or is_down(told, now) and now - last.get("back", 0) < HOUR:
        last["unsteady"] = True
    if last.get("unsteady") and now - last.get("bad", 0) < STEADY:
        # To say each time that it is back would write all day.
        return False, TEXT["troubles"]["unsteady"]
    if not trouble:
        return True, TEXT["well"]["works"]
    if told and 0 <= now - told["at"] < SILENCE - EVERY / 2:
        # It has just stopped. Without this the place would write too soon. After a longer silence it has already
        # written, and to say now that all is well would send the owner the mail that it is back.
        return True, TEXT["well"]["waiting"]


def look(host, last):
    """What each of the three says now: whether it is well, and its text. The one that is not there says nothing."""
    says = {}
    if said := company(host, last):
        says["works"] = said
    told = last.get("disk")
    free, needed, low = disk(host, told and not told["well"])
    over = lasting("disk", low, CLOSED if busy(host.lock) else PATIENCE)
    if not low:
        says["disk"] = True, TEXT["well"]["disk"]
    elif over or told and not told["well"]:
        says["disk"] = False, TEXT["troubles"]["disk"].format(free=gigabytes(free), needed=gigabytes(needed))
    age = copy_age(host.state)
    if age is not None:
        if age > nightly.LATE.total_seconds():
            says["copy"] = False, TEXT["troubles"]["copy"].format(hours=int(age // 3600))
        elif age < -PATIENCE:
            # Made with the clock ahead: it would not be late until that day comes.
            says["copy"] = False, TEXT["troubles"]["ahead"]
        else:
            says["copy"] = True, TEXT["well"]["copy"]
    return says


def run(host):
    place = chosen(host.state)
    if not place:
        sys.exit(TEXT["off"])
    SEEN.mkdir(mode=0o700, exist_ok=True)
    last, failed = remembered(), None
    for name, (well, text) in look(host, last).items():
        if not well:
            print(text, flush=True)
        try:
            call(place["calls"][name], well, text)
        except Failure as error:
            failed = str(error)
            if name == "works":
                last["bad"] = time.time()
            break
        now = time.time()
        if name == "works" and well and is_down(last.get(name), now):
            last.update(back=now, lost=[], unsteady=False)
        last[name] = {"well": well, "at": now}
    last["failed"] = failed
    # The calls have left by now, which is what matters if the disk is full.
    write(SEEN, "last.json", last)
    write(FOLDER, "last.json", last)
    if failed:
        sys.exit(failed)


# What the operator chooses

def supported(release):
    return (release / "deploy/server/watch.py").is_file()


def is_address(address, lab):
    parts = parse.urlsplit(address)
    return bool(parts.scheme in ("https", *(["http"] if lab else [])) and parts.hostname and not parts.username
                and not parts.query and not parts.fragment and re.fullmatch(r"[!-~]+", address))


def create(place, key, identifier):
    """The three that this server calls, made there or put right. Their numbers and texts are the ones of this release."""
    mails = [channel["id"] for channel in json.loads(ask(place + "/api/v3/channels/", key=key))["channels"]
             if channel["kind"] == "email"]
    if not mails:
        raise Failure("noMail")
    calls = {}
    for name, check in TEXT["checks"].items():
        silence = dict(timeout=SILENCE // 2, grace=SILENCE // 2) if name == "works" else dict(timeout=YEAR, grace=YEAR)
        made = json.loads(ask(place + "/api/v3/checks/", json.dumps({
            "name": check["name"], "desc": "\n".join(check["todo"]), "slug": f"oiksys-{identifier}-{name}",
            "unique": ["slug"], "channels": ",".join(mails), **silence}).encode(), key))
        calls[name] = made["ping_url"]
    return calls


def choose(host, args):
    if not supported(host.release):
        sys.exit(TEXT["updateFirst"])
    if not whose.identifiers(host.state):
        # Without them the settings would not say whose they are, and the next company would take them for its own.
        sys.exit(TEXT["noOwners"])
    lab, place = json.loads((host.state / "settings.json").read_text())["LAB"] == "1", args.place.rstrip("/")
    if not is_address(place, lab):
        sys.exit(TEXT["badPlace"])
    if not sys.stdin.isatty():
        sys.exit(TEXT["terminal"])
    key = getpass.getpass(TEXT["key"]).strip()
    if not re.fullmatch(r"[\w-]{20,200}", key, re.ASCII):
        sys.exit(TEXT["badKey"])
    # A name of its own for each company: two of them never call the same address, whoever turns them on.
    before = read(FOLDER, "settings.json") or {}
    identifier = before["id"] if whose.ours(before, host.state) else secrets.token_hex(3)
    try:
        calls = create(place, key, identifier)
    except (ValueError, KeyError, TypeError):
        raise Failure("stranger") from None
    if not all(is_address(address, lab) for address in calls.values()):
        raise Failure("stranger")
    FOLDER.mkdir(mode=0o700, exist_ok=True)
    keep(whose.signed({"id": identifier, "on": True, "calls": calls, "host": parse.urlsplit(place).hostname}, host.state))
    forget()
    flush_directory(FOLDER)
    arrange(host.release)
    # Until the first call that says that all is well, the place does not miss any.
    if start() or not (read(FOLDER, "last.json") or {}).get("works", {}).get("well"):
        sys.exit(TEXT["silent"].format(reason=why_not()))
    print(TEXT["chosen"].format(host=parse.urlsplit(place).hostname))
    if copy_age(host.state) is None:
        print(TEXT["noCopy"])


def start():
    """One call now, the same as the timer makes."""
    return subprocess.run(["systemctl", "start", SERVICE + ".service"], stderr=subprocess.DEVNULL).returncode


def why_not():
    return (read(FOLDER, "last.json") or {}).get("failed") or TEXT["stopped"]


def arrange(release):
    program = release / "deploy/server/oiksys"
    units = {
        SERVICE + ".service": f"""[Unit]
Description=Tell the place outside how OikSys is
After=docker.service network-online.target
Wants=network-online.target

[Service]
Type=oneshot
Environment=HOME=/root
ExecStart={program} watch run
TimeoutStartSec=5min
""",
        SERVICE + ".timer": f"""[Unit]
Description=Tell the place outside how OikSys is

[Timer]
OnCalendar=*:0/{EVERY // 60}
AccuracySec=5s

[Install]
WantedBy=timers.target
"""}
    if any(not (UNITS / name).is_file() or (UNITS / name).read_text() != text for name, text in units.items()):
        for name, text in units.items():
            store(UNITS / name, text.encode())
        subprocess.run(["systemctl", "daemon-reload"], check=True)
    subprocess.run(["systemctl", "--quiet", "enable", SERVICE + ".timer"], check=True)
    # Also one that somebody stopped or that waits with an earlier text.
    subprocess.run(["systemctl", "restart", SERVICE + ".timer"], check=True)


def after_start(state, release):
    """The portal is open by now. Say so if the calls do not go on, which is no reason to undo an update."""
    if not (read(FOLDER, "settings.json") or {}).get("on"):
        return
    place = chosen(state)
    if not place:
        # The settings stay for the company that turned it on, in case it comes back. What it said last does not, or a
        # restore of this one would call in its name.
        subprocess.run(["systemctl", "--quiet", "disable", "--now", SERVICE + ".timer"], stderr=subprocess.DEVNULL)
        forget()
        print(TEXT["off"], file=sys.stderr)
        return
    if not supported(release):
        print(TEXT["waits"].format(host=place["host"]), file=sys.stderr)
        return
    try:
        if whose.signed(place, state) != place:
            keep(whose.signed(place, state))
        arrange(release)
        reason = why_not() if start() else None
    except (OSError, subprocess.CalledProcessError) as error:
        reason = error
    if reason:
        print(TEXT["silent"].format(reason=reason), file=sys.stderr)


def before_restore():
    """The program that calls is part of what is put back, so the calls stop: what is said now is what the mail shows."""
    place, last, now = read(FOLDER, "settings.json"), remembered(), time.time()
    told = last.get("works")
    if not place or not place["on"] or not told:
        return
    # A little before the ten minutes the place may have written, and a good call would say that it is back.
    well = told["well"] and 0 <= now - told["at"] < SILENCE - EVERY / 2
    # Without network or room the restore goes on all the same.
    with suppress(Failure, OSError):
        call(place["calls"]["works"], well, TEXT["well"]["restoring"])
        last["works"] = {"well": well, "at": now}
        SEEN.mkdir(mode=0o700, exist_ok=True)
        write(SEEN, "last.json", last)
        write(FOLDER, "last.json", last)


def test(host):
    place, last = chosen(host.state), read(FOLDER, "last.json") or {}
    if not place:
        sys.exit(TEXT["off"])
    if not last.get("works", {}).get("well"):
        sys.exit(TEXT["notNow"])
    call(place["calls"]["works"], False, TEXT["trial"])
    print(TEXT["trialSent"], flush=True)
    time.sleep(TRIAL)
    call(place["calls"]["works"], True, TEXT["well"]["works"])
    print(TEXT["trialEnds"])


def turn_off():
    place = read(FOLDER, "settings.json")
    if place and place["on"]:
        subprocess.run(["systemctl", "--quiet", "disable", "--now", SERVICE + ".timer"], check=True)
        keep({**place, "on": False})
        print(TEXT["pause"].format(host=place["host"]))
    print(TEXT["off"])


def status(state):
    place, last = chosen(state), read(FOLDER, "last.json") or {}
    if not place:
        print(TEXT["off"])
    else:
        at = last.get("works", {}).get("at")
        minutes = int((time.time() - at) // 60) if at else None
        if minutes is None or not 0 <= minutes * 60 < SILENCE or last.get("failed"):
            print(TEXT["late" if at else "never"].format(host=place["host"], minutes=minutes,
                                                         reason=last.get("failed") or TEXT["stopped"]))
        else:
            print(TEXT["calls"].format(host=place["host"], every=EVERY // 60, minutes=minutes))
    # Docker writes next, straight to the output.
    sys.stdout.flush()


def main(host, args):
    if args.order in ("set", "test") and not (host.state / "settings.json").exists():
        sys.exit(TEXT["noInstall"])
    try:
        {"set": lambda: choose(host, args), "test": lambda: test(host), "off": turn_off, "run": lambda: run(host)}[args.order]()
    except Failure as error:
        sys.exit(str(error))
