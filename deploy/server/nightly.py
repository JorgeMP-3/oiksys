"""A copy every night, encrypted for a key that only the owner has, on another machine.

The portal closes only while the archive is written and read back. Encrypting, sending and deleting happen with it
open. Both the archive and its encrypted form live in files without a name, which Linux drops with the process that
holds them, so a cut leaves nothing behind. What this needs is outside the installation: no copy carries the way into
the place where the copies are, and a restored company does not start sending its own among those of the first. Neither
does another one installed later on the same server, which would also push out those of the first: see `whose.py`.
"""
import base64
from contextlib import suppress
from datetime import date, datetime, timedelta, timezone
import fcntl
import hashlib
import ipaddress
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
from zoneinfo import ZoneInfo
import applications
import cold
import whose
from addresses import HOST
from durable import flush_directory, store

FOLDER = Path("/var/lib/oiksys-nightly")
UNITS = Path("/etc/systemd/system")
SERVICE, REOPEN = "oiksys-nightly", "oiksys-reopen"
KEEP = 14
# What has to stay free for the database, which shares the disk and is open while this encrypts and sends.
MARGIN = 1024 ** 3
# How long it waits before each new attempt, in seconds: to find the other machine, and to send what is already made.
REACH, SEND = (30, 60), (60, 300, 600, 900)
# How long it waits for another operation of the installer to finish.
BUSY = 1800
LATE = timedelta(hours=26)
TEXT = json.loads(Path(__file__).with_name("nightly.es.json").read_text())
SSH = ("BatchMode=yes", "StrictHostKeyChecking=yes", "GlobalKnownHostsFile=/dev/null", "IdentitiesOnly=yes",
       "IdentityAgent=none", "UpdateHostKeys=no", "LogLevel=ERROR", "ConnectTimeout=20", "ServerAliveInterval=15",
       "ServerAliveCountMax=4")
HELD = []


class Host(NamedTuple):
    """What the installer lends to this: where things are, and its own ways of closing, repairing and telling."""
    state: Path
    release: Path
    lock: Path
    closed: Callable
    repair: Callable
    revision: Callable
    say: Callable


class Failure(Exception):
    """Why a copy did not leave, for the owner. `final` when trying again cannot change it."""
    def __init__(self, reason, final=False, **values):
        super().__init__(TEXT["failures"][reason].format(**values))
        self.reason, self.final = reason, final


def arguments(commands):
    parser = commands.add_parser("nightly", help="a copy every night, encrypted, on another machine")
    orders = parser.add_subparsers(dest="order", required=True)
    choose = orders.add_parser("set", help="say where the copies go, for which key and at what time")
    choose.add_argument("place", help="user@machine that receives them, by SFTP")
    choose.add_argument("--port", type=int, default=22)
    choose.add_argument("--folder", default="oiksys", help="inside the folder of that user")
    choose.add_argument("--key", required=True, help="the public key of the owner, which begins with age1")
    choose.add_argument("--at", required=True, help="HH:MM, in the time of the company")
    choose.add_argument("--fingerprint", help="SHA256:... of the other machine, read where its owner publishes it")
    orders.add_parser("now", help="make one now")
    orders.add_parser("off", help="stop making them. Those already sent stay")
    orders.add_parser("run", help="what the timer runs")
    orders.add_parser("reopen", help="open the portal if a copy was cut, which the server does by itself")


def path(name):
    return FOLDER / name


def read(name):
    with suppress(FileNotFoundError):
        return json.loads(path(name).read_text())


def write(name, value):
    store(path(name), (json.dumps(value, ensure_ascii=False, indent=1) + "\n").encode())
    flush_directory(FOLDER)


def chosen(state):
    # The releases before this one did not write whose they are: they are of the company that is here.
    return whose.chosen(read("settings.json"), state, untold=True)


def disown():
    # Settings that cannot be read are of nobody, and do not stop an installation.
    with suppress(ValueError):
        whose.disown(read("settings.json"), lambda place: write("settings.json", place))


def now():
    return datetime.now(timezone.utc).replace(microsecond=0)


def nameless(folder):
    return os.fdopen(os.open(folder, os.O_RDWR | os.O_TMPFILE, 0o600), "w+b")


def received(folder):
    """The archive that arrives through a pipe, as a path for `restore`. It never has a name on the disk."""
    if sys.stdin.isatty():
        sys.exit(TEXT["pipe"])
    file = nameless(folder)
    shutil.copyfileobj(sys.stdin.buffer, file, 1024 * 1024)
    file.flush()
    HELD.append(file)
    return Path(f"/proc/self/fd/{file.fileno()}")


# The other machine. Only SFTP, which every place reached by SSH offers.

def sftp(place, *orders):
    options = [part for option in (*SSH, f"UserKnownHostsFile={path('known_hosts')}") for part in ("-o", option)]
    done = subprocess.run(["sftp", "-F", "/dev/null", *options, "-i", path("ssh-key"), "-P", str(place["port"]),
                           "-b", "-", place["user"] + "@" + place["host"]],
                          input="\n".join(orders) + "\n", capture_output=True, text=True, errors="replace")
    if done.returncode:
        if "Host key verification failed" in done.stderr:
            raise Failure("stranger", final=True, host=place["host"])
        if "Permission denied (" in done.stderr:
            raise Failure("refused", final=True, host=place["host"])
        # How it ends says nothing. What went wrong is in the line before.
        detail = [line.strip() for line in done.stderr.splitlines()
                  if line.strip() and line.strip() not in ("Connection closed", "Connection closed.")] or ["sftp"]
        raise Failure("unreachable" if done.returncode == 255 else "rejected", host=place["host"], detail=detail[-1][:200])
    return done.stdout.splitlines()


def there(place):
    """The names in the folder of the copies, in the order in which they arrived. It is made if it is missing."""
    lines = sftp(place, "-mkdir " + place["folder"], f"ls -1tr {place['folder']}")
    return [line.strip().rsplit("/", 1)[-1] for line in lines if not line.startswith("sftp>")]


def patiently(action, pauses):
    for pause in (*pauses, None):
        try:
            return action()
        except Failure as error:
            if pause is None or error.final:
                raise
            print(error, flush=True)
            time.sleep(pause)


def digest(file):
    file.seek(0)
    return cold.digest(file)


def deliver(place, file, name):
    """Leave it there under its name, only once what the other machine gives back is the same as what was sent."""
    folder, part, expected = place["folder"], f"oiksys-{place['id']}.part", digest(file)
    own = f"/proc/{os.getpid()}/fd/"
    with nameless(FOLDER) as back:
        sftp(place, "-mkdir " + folder, f"put {own}{file.fileno()} {folder}/{part}",
             f"get {folder}/{part} {own}{back.fileno()}")
        if digest(back) != expected:
            raise Failure("changed", host=place["host"])
    sftp(place, f"rename {folder}/{part} {folder}/{name}")
    if name not in there(place):
        raise Failure("changed", host=place["host"])


def surplus(names, identifier, new):
    """What this server left there and is no longer kept, from its names in the order in which they arrived.

    The dates in the names come from the clock of this server, and the order from the other machine. When they do not
    agree, one of the two clocks was wrong or somebody copied the files there again, and nobody knows here which copies
    are the last ones: none is deleted.
    """
    ours = re.compile(rf"oiksys-\d{{8}}T\d{{6}}Z-[0-9a-f]{{12}}-{identifier}\.tar\.gz\.age")
    own = [name for name in names if ours.fullmatch(name)]
    if len(own) > KEEP and (own != sorted(own) or own[-1] != new):
        raise Failure("dates", count=len(own))
    return own[:-KEEP]


# One night

def size(folder):
    total = 0
    for directory, _, files in os.walk(folder):
        for file in files:
            with suppress(FileNotFoundError):
                total += os.lstat(os.path.join(directory, file)).st_size
    return total


def check_space(state, good):
    # At most the archive and its encrypted form, or this and what the other machine gives back, are there at once.
    # An archive takes less than what it holds. The one of last time says how much less.
    archive = size(state)
    if good:
        archive = min(archive, 2 * good["bytes"])
    disk = os.statvfs(FOLDER)
    free, needed = disk.f_bavail * disk.f_frsize, 2 * archive + MARGIN
    if free < needed:
        raise Failure("space", final=True, free=free // 1024 ** 2, needed=needed // 1024 ** 2)


def encrypt(key, archive):
    archive.seek(0)
    file = nameless(FOLDER)
    if subprocess.run(["age", "-r", key], stdin=archive, stdout=file).returncode:
        file.close()
        raise Failure("encrypt", final=True)
    return file


def hold(lock, patience=0):
    """The lock of the installer. Another operation has it while the portal may be closed."""
    stream = open(lock, "a")
    deadline = time.monotonic() + patience
    while True:
        try:
            fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return stream
        except BlockingIOError:
            if time.monotonic() >= deadline:
                stream.close()
                raise Failure("busy") from None
            time.sleep(2)


def is_open():
    return bool(subprocess.check_output(["docker", "ps", "-q", "--filter", "name=^/oiksys-proxy-1$"]).strip())


def archive_closed(host, place, good):
    """The archive of the whole company, in a file without a name, the moment it closed for it and its version."""
    with hold(host.lock, BUSY):
        # While it waited, another company may have taken the place of this one, and even have turned on its own copies.
        # What is archived now would go out with the key of the first. Nothing is written down: the notes may be of the other.
        if (chosen(host.state) or {}).get("id") != place["id"]:
            sys.exit(TEXT["off"])
        if (host.state / "maintenance").exists() or (host.state / "recovery").exists() or (host.state / "installing").exists():
            raise Failure("halfway", final=True)
        # Whoever stopped it, perhaps because the company lives in another server now, does not want it opened at night.
        if not is_open():
            raise Failure("stopped", final=True)
        check_space(host.state, good)
        # An update may begin as soon as this lets go of the lock.
        archive, taken, version = nameless(FOLDER), now(), host.revision()[:12]
        host.say(TEXT["closing"])
        try:
            host.closed(lambda: cold.pack(host.state, archive))
        except BaseException:
            archive.close()
            raise
        return archive, taken, version


def one_night(host, place, night):
    patiently(lambda: there(place), REACH)
    archive, taken, version = archive_closed(host, place, night.get("good"))
    # Only printed: the installer is free again, and what its lock says belongs to whoever takes it now.
    print(TEXT["encrypting"], flush=True)
    with archive:
        file = encrypt(place["key"], archive)
    with file:
        name = f"oiksys-{taken:%Y%m%dT%H%M%SZ}-{version}-{place['id']}.tar.gz.age"
        print(TEXT["sending"], flush=True)
        patiently(lambda: deliver(place, file, name), SEND)
        night.update(good={"taken": taken.isoformat(), "arrived": now().isoformat(), "name": name,
                           "bytes": file.seek(0, os.SEEK_END)}, pruning=None)
    # From here on it is a good copy, also if the rest is cut.
    write("last.json", night)
    try:
        old = surplus(there(place), place["id"], name)
        if old:
            sftp(place, *(f"rm {place['folder']}/{file}" for file in old))
    except Failure as error:
        night["pruning"] = str(error)


def run(host):
    place = chosen(host.state)
    if not place:
        sys.exit(TEXT["off"])
    with open(path("run.lock"), "a") as running:
        try:
            fcntl.flock(running, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            sys.exit(TEXT["running"])
        night = {**(read("last.json") or {}), "began": now().isoformat(), "ended": None, "failed": None}
        write("last.json", night)
        try:
            one_night(host, place, night)
        except Failure as error:
            night["failed"] = str(error)
        except subprocess.CalledProcessError:
            night["failed"] = TEXT["failures"]["command"]
        except Exception as error:
            night["failed"] = str(error) or type(error).__name__
        night["ended"] = now().isoformat()
        write("last.json", night)
    if night["failed"]:
        sys.exit(night["failed"])
    print(TEXT["sent"].format(name=night["good"]["name"]))


def reopen(host):
    """After a copy that was cut: at once if only it was killed, or when the server starts again."""
    with hold(host.lock, BUSY):
        marker = host.state / "maintenance"
        # It is empty if the cut came between making the file and writing in it.
        if marker.is_file() and marker.read_text() in ("backup", ""):
            host.repair()


# What the operator chooses

def fingerprint(key):
    return "SHA256:" + base64.b64encode(hashlib.sha256(base64.b64decode(key)).digest()).decode().rstrip("=")


def recognise(place, expected):
    """Keep the key of the other machine only if it is the one that its owner publishes."""
    seen = subprocess.run(["ssh-keyscan", "-T", "15", "-p", str(place["port"]), place["host"]],
                          stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True).stdout.splitlines()
    keys = {fingerprint(line.split()[2]): line for line in seen if len(line.split()) == 3 and not line.startswith("#")}
    if not keys:
        raise Failure("unreachable", host=place["host"], detail=f"ssh-keyscan, {place['port']}")
    if expected not in keys:
        listed = "\n".join(f"  {name} ({line.split()[1]})" for name, line in keys.items())
        sys.exit(TEXT["fingerprint"].format(host=place["host"], keys=listed))
    # Beside the others: until the new place has been tried, the copies still go to the one of before.
    others = path("known_hosts").read_text().splitlines() if path("known_hosts").exists() else []
    lines = [line for line in others if line.split()[0] != keys[expected].split()[0]] + [keys[expected]]
    store(path("known_hosts"), ("\n".join(lines) + "\n").encode())


def skipped(at, zone):
    """Whether the change of hour takes that time away one night of the year. The timer would jump that night."""
    hour, minute = map(int, at.split(":"))
    for day in range(366):
        there_is = datetime.combine(date.today() + timedelta(days=day), datetime.min.time(), ZoneInfo(zone)).replace(
            hour=hour, minute=minute)
        if there_is.astimezone(timezone.utc).astimezone(ZoneInfo(zone)).replace(tzinfo=None) != there_is.replace(tzinfo=None):
            return True
    return False


def zone_of(state):
    return json.loads((state / "site/site.json").read_text())["installation"].get("timeZone", "Europe/Madrid")


def supported(release):
    return (release / "deploy/server/nightly.py").is_file()


def ssh_key():
    # The public half is written last: without it, the pair is from an order that was cut.
    if not path("ssh-key.pub").exists():
        path("ssh-key").unlink(missing_ok=True)
        subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-C", SERVICE, "-f", path("ssh-key")], check=True)
    return path("ssh-key.pub").read_text().strip()


def try_place(place):
    """Do there, with a few letters, everything that a night needs. Better to find out now than at night."""
    folder, name = place["folder"], "oiksys-trial-" + secrets.token_hex(6)
    with nameless(FOLDER) as file:
        file.write(secrets.token_bytes(64))
        file.flush()
        with nameless(FOLDER) as back:
            own = f"/proc/{os.getpid()}/fd/"
            sftp(place, "-mkdir " + folder, f"put {own}{file.fileno()} {folder}/{name}.part",
                 f"rename {folder}/{name}.part {folder}/{name}", f"get {folder}/{name} {own}{back.fileno()}",
                 f"rm {folder}/{name}")
            if digest(back) != digest(file):
                raise Failure("changed", host=place["host"])


def choose(host, args):
    if not supported(host.release):
        sys.exit(TEXT["updateFirst"])
    if not whose.identifiers(host.state):
        # Without them the settings would not say whose they are, and the next company would take them for its own.
        sys.exit(TEXT["noOwners"])
    for program in ("age", "sftp", "ssh-keygen", "ssh-keyscan", "systemctl"):
        if not shutil.which(program):
            sys.exit(TEXT["missing"].format(program=program))
    if args.key.upper().startswith("AGE-SECRET-KEY"):
        sys.exit(TEXT["secret"])
    if not re.fullmatch("age1[0-9a-z]+", args.key) or subprocess.run(
            ["age", "-r", args.key], input=b"", stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode:
        sys.exit(TEXT["badKey"])
    user, _, machine = args.place.partition("@")
    with suppress(ValueError):
        machine = str(ipaddress.IPv4Address(machine))
    if not (re.fullmatch("[a-z0-9_][a-z0-9._-]*", user) and (re.fullmatch(HOST, machine) or re.fullmatch("[0-9.]+", machine))
            and 1 <= args.port <= 65535 and re.fullmatch(r"\w[\w.-]*", args.folder, re.ASCII)):
        sys.exit(TEXT["badPlace"])
    zone = zone_of(host.state)
    applications.known_zone(zone)
    if not re.fullmatch("([01][0-9]|2[0-3]):[0-5][0-9]", args.at):
        sys.exit(TEXT["badHour"])
    if skipped(args.at, zone):
        sys.exit(TEXT["skipped"].format(at=args.at, zone=zone))
    FOLDER.mkdir(mode=0o700, exist_ok=True)
    # With the identifier of another company, the fifteenth night of this one would begin to delete the copies of that one.
    before = read("settings.json") or {}
    same = whose.ours(before, host.state)
    place = whose.signed({"id": before["id"] if same else secrets.token_hex(3), "on": True, "user": user,
                          "host": machine, "port": args.port, "folder": args.folder, "key": args.key, "at": args.at}, host.state)
    public = ssh_key()
    try:
        recognise(place, args.fingerprint)
        try_place(place)
    except Failure as error:
        # The only one that adding the key there puts right.
        sys.exit(f"{error}\n\n{TEXT['authorise']}\n\n{public}" if error.reason == "refused" else str(error))
    if not same:
        # What it says of the last good copy is of another company.
        path("last.json").unlink(missing_ok=True)
    write("settings.json", place)
    arrange(host.state, host.release)
    print(TEXT["chosen"].format(at=place["at"], zone=zone, **{key: place[key] for key in ("user", "host", "folder")}))


def arrange(state, release):
    """The timer, in the time that the company has now. Each start repeats it, so that a new time zone counts."""
    if not (read("settings.json") or {}).get("on"):
        return
    place = chosen(state)
    if not place:
        # The settings stay for the company that turned it on, in case it comes back.
        subprocess.run(["systemctl", "--quiet", "disable", "--now", SERVICE + ".timer"], stderr=subprocess.DEVNULL)
        print(TEXT["off"], file=sys.stderr)
        return
    if not supported(release):
        print(TEXT["waits"], file=sys.stderr)
        return
    if whose.signed(place, state) != place:
        write("settings.json", whose.signed(place, state))
    program = release / "deploy/server/oiksys"
    # The one that opens has no limit of starts. Every run that fails starts it, also with the portal open, and those
    # count: with a limit, a few nights without network tried by hand left the portal closed after the next cut.
    units = {
        SERVICE + ".service": f"""[Unit]
Description=Nightly copy of OikSys
After=docker.service network-online.target
Wants=network-online.target
OnFailure={REOPEN}.service

[Service]
Type=oneshot
Environment=HOME=/root
ExecStart={program} nightly run
TimeoutStartSec=6h
""",
        SERVICE + ".timer": f"""[Unit]
Description=Nightly copy of OikSys

[Timer]
OnCalendar=*-*-* {place['at']}:00 {zone_of(state)}
AccuracySec=1min

[Install]
WantedBy=timers.target
""",
        REOPEN + ".service": f"""[Unit]
Description=Open OikSys again if a copy was cut
After=docker.service
StartLimitIntervalSec=0

[Service]
Type=oneshot
Environment=HOME=/root
ExecStart={program} nightly reopen
Restart=on-failure
RestartSec=1min

[Install]
WantedBy=multi-user.target
"""}
    if any(not (UNITS / name).is_file() or (UNITS / name).read_text() != text for name, text in units.items()):
        for name, text in units.items():
            store(UNITS / name, text.encode())
        subprocess.run(["systemctl", "daemon-reload"], check=True)
        # A timer that is already waiting keeps its earlier hour until it starts again.
        subprocess.run(["systemctl", "restart", SERVICE + ".timer"], check=True)
    subprocess.run(["systemctl", "--quiet", "enable", "--now", SERVICE + ".timer"], check=True)
    subprocess.run(["systemctl", "--quiet", "enable", REOPEN + ".service"], check=True)


def after_start(state, release):
    """The portal is open by now. A timer that cannot be put is no reason to say that it failed, nor to undo an update."""
    try:
        arrange(state, release)
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as error:
        print(TEXT["timer"].format(reason=error), file=sys.stderr)


def turn_off():
    place = read("settings.json")
    if place and place["on"]:
        # The one that opens the portal stays: a copy may be on its way at this moment.
        subprocess.run(["systemctl", "--quiet", "disable", "--now", SERVICE + ".timer"], check=True)
        write("settings.json", {**place, "on": False})
    print(TEXT["off"])


def status(state):
    tell(state)
    # Docker writes next, straight to the output. Through a pipe, what is held here would come after it, or never.
    sys.stdout.flush()


def tell(state):
    place, night = chosen(state), read("last.json") or {}
    if not place:
        print(TEXT["off"])
        return
    zone = ZoneInfo(zone_of(state))

    def when(moment):
        return datetime.fromisoformat(moment).astimezone(zone).strftime("%d/%m/%Y %H:%M")

    print(TEXT["every"].format(**place, zone=zone))
    good = night.get("good")
    if good:
        age = now() - datetime.fromisoformat(good["taken"])
        kind = "ahead" if age < timedelta(minutes=-5) else "late" if age > LATE else "good"
        print(TEXT[kind].format(when=when(good["taken"]), hours=max(0, int(age.total_seconds() // 3600)),
                                name=good["name"], megabytes=round(good["bytes"] / 1024 ** 2, 1)))
    else:
        print(TEXT["none"])
    if night.get("pruning"):
        print(TEXT["pruning"].format(reason=night["pruning"]))
    if night.get("failed"):
        print(TEXT["failed"].format(when=when(night["began"]), reason=night["failed"]))
    elif night.get("began") and not night.get("ended"):
        with open(path("run.lock"), "a") as running:
            try:
                fcntl.flock(running, fcntl.LOCK_SH | fcntl.LOCK_NB)
                print(TEXT["failed"].format(when=when(night["began"]), reason=TEXT["failures"]["cut"]))
            except BlockingIOError:
                print(TEXT["running"])


def main(host, args):
    try:
        obey(host, args)
    except Failure as error:
        sys.exit(str(error))


def obey(host, args):
    if args.order in ("set", "now", "run") and not (host.state / "settings.json").exists():
        sys.exit(TEXT["noInstall"])
    if args.order == "set":
        choose(host, args)
    elif args.order == "off":
        turn_off()
    elif args.order == "run":
        run(host)
    elif args.order == "reopen":
        reopen(host)
    else:
        if not chosen(host.state):
            sys.exit(TEXT["off"])
        print(TEXT["now"], flush=True)
        # The same unit as at night: it goes on without the terminal, and a cut opens the portal again.
        failed = subprocess.run(["systemctl", "start", SERVICE + ".service"], stderr=subprocess.DEVNULL).returncode
        status(host.state)
        sys.exit(1 if failed else 0)
