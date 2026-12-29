"""A mail to the owner every Friday: how much the company used OikSys in the week, only as totals.

It counts what is already kept: the texts and the questions in the database of the portal, and the sign-ins in the one of
the accounts. It never asks for a name, a text or a question, and the totals stay nowhere but in the mail. Nothing from
before it was turned on is counted, because the people of the company had not been told. What this needs is outside the
installation, so a restored company does not write in the place of the real one, nor a second time in its own. It says for
which installation it was turned on, because the people of the next company on the same server have not been told either.
"""
from contextlib import suppress
from datetime import datetime, timedelta, timezone
import fcntl
import json
from pathlib import Path
import re
import subprocess
import sys
from typing import NamedTuple
from zoneinfo import ZoneInfo
from durable import flush_directory, store
from nightly import zone_of

FOLDER = Path("/var/lib/oiksys-weekly")
UNITS = Path("/etc/systemd/system")
SERVICE = "oiksys-weekly"
# Friday, when the week of work is over. The change of hour never takes this one away.
DAY, HOUR = 4, 18
WEEK = timedelta(days=7)
TEXT = json.loads(Path(__file__).with_name("weekly.es.json").read_text())
# Only a new text is an answer written: a correction is another version of one. The one that comes from a question counts
# when it was approved, because its version keeps the hour of the draft. A reading without texts was only a list.
USED = """SELECT json_build_object(
 'written', (SELECT count(*) FROM oiksys_context_versions v LEFT JOIN oiksys_requests r
   ON r.text_id = v.context_id AND r.text_version = 1 AND r.choice = 'new'
   WHERE v.version = 1 AND coalesce(r.answered_at, v.at) >= {since} AND coalesce(r.answered_at, v.at) < {until}),
 'read', (SELECT count(*) FROM oiksys_context_reads WHERE versions <> '[]' AND at >= {since} AND at < {until}),
 'asked', (SELECT count(*) FROM oiksys_request_log WHERE action = 'asked' AND at >= {since} AND at < {until}),
 'answered', (SELECT count(*) FROM oiksys_request_log WHERE action = 'approved' AND at >= {since} AND at < {until}))"""
# A session lasts eight hours, here and in the portal, so each day of use has a sign-in of its own.
CAME = """SELECT json_build_object('came', count(*), 'again', count(*) FILTER (WHERE days > 1)) FROM (
 SELECT count(DISTINCT (created AT TIME ZONE '{zone}')::date) AS days FROM authentik_events_event
 WHERE action = 'login' AND created >= to_timestamp({since} / 1000.0) AND created < to_timestamp({until} / 1000.0)
 AND "user"->>'pk' NOT IN (SELECT id::text FROM authentik_core_user WHERE uuid::text IN ({owners}))
 GROUP BY "user"->>'pk') AS people"""
OWNERS = """SELECT json_agg(json_build_object('subject', i.subject, 'active', u.status = 'active'))
 FROM oiksys_users u JOIN oiksys_identities i ON i.user_id = u.id WHERE u.id IN ({owners})"""
ADDRESSES = """SELECT json_agg(DISTINCT email) FROM authentik_core_user
 WHERE uuid::text IN ({owners}) AND is_active AND email <> ''"""


class Host(NamedTuple):
    """What the installer lends to this: where things are."""
    state: Path
    release: Path


class Failure(Exception):
    """Why a mail did not leave. It never has an address."""
    def __init__(self, reason, **values):
        super().__init__(TEXT["failures"][reason].format(**values))


def arguments(commands):
    parser = commands.add_parser("weekly", help="a mail to the owner every Friday with how much OikSys was used")
    orders = parser.add_subparsers(dest="order", required=True)
    orders.add_parser("on", help="begin to count, once the people of the company know it")
    orders.add_parser("off", help="stop counting and writing")
    orders.add_parser("run", help="what the timer runs")


def read(name):
    with suppress(FileNotFoundError):
        return json.loads((FOLDER / name).read_text())


def write(name, value):
    store(FOLDER / name, (json.dumps(value) + "\n").encode())
    flush_directory(FOLDER)


def identifiers(state):
    """Of the owners. Each installation makes its own, and they travel in its copies."""
    with suppress(OSError, ValueError):
        return [one.lower() for one in json.loads((state / "secrets/owners").read_text())]
    return []


def chosen(state):
    """The settings, if it was turned on for this installation: one owner of then is enough."""
    place = read("settings.json") or {}
    if place.get("on") and set(place.get("owners", [])) & set(identifiers(state)):
        return place


def now():
    return datetime.now(timezone.utc)


def supported(release):
    return (release / "deploy/server/weekly.py").is_file()


# The weeks

def last_friday(moment, zone):
    """The last Friday at the hour of the mail, by the clock of the company."""
    here = moment.astimezone(zone)
    friday = here.replace(hour=HOUR, minute=0, second=0, microsecond=0, tzinfo=None) - timedelta(days=(here.weekday() - DAY) % 7)
    if friday > here.replace(tzinfo=None):
        friday -= WEEK
    return friday.replace(tzinfo=zone)


def weeks(friday, since):
    """This week and the one before, without what came before `since`. None for a week that nobody counted."""
    # By the clock and not by hours: the week of the change of hour also goes from Friday to Friday.
    edges = [(friday.replace(tzinfo=None) - WEEK * back).replace(tzinfo=friday.tzinfo) for back in range(3)]
    return [(max(start, since), end) if since < end else None for end, start in zip(edges, edges[1:])]


# What is counted

def ask(database, query):
    """One answer of the database, which cannot be changed from here. The question goes in by the pipe, out of any list."""
    try:
        done = subprocess.run(["docker", "exec", "-i", "-e", "PGOPTIONS=-c default_transaction_read_only=on -c statement_timeout=60s",
                               "oiksys-postgres-1", "psql", "-U", database, "-d", database, "-v", "ON_ERROR_STOP=1", "-qAtX", "-f", "-"],
                              input=query, capture_output=True, text=True, timeout=120, check=True)
        return json.loads(done.stdout or "null")
    except (OSError, ValueError, subprocess.SubprocessError):
        raise Failure("count") from None


def listed(values):
    """For a query. Only identifiers: anything else is a mistake, and nothing is asked."""
    if not values or not all(re.fullmatch("[0-9a-f-]{36}", value) for value in values):
        raise Failure("nobody")
    return ", ".join(f"'{value}'" for value in values)


def owners(state):
    """Those who own the company, as the accounts know them, and which of them are still active."""
    found = ask("bff", OWNERS.format(owners=listed(identifiers(state)))) or []
    return [one["subject"] for one in found], [one["subject"] for one in found if one["active"]]


def count(week, zone, everybody):
    since, until = (int(edge.timestamp() * 1000) for edge in week)
    return {**ask("bff", USED.format(since=since, until=until)),
            **ask("authentik", CAME.format(since=since, until=until, zone=zone.key, owners=listed(everybody)))}


# What is said

def day(moment):
    return TEXT["day"].format(weekday=TEXT["weekdays"][moment.weekday()], day=moment.day, month=TEXT["months"][moment.month - 1])


def letter(both, figures, zone):
    """The mail, as it is read. `figures`: of this week and, if somebody counted it, of the one before."""
    (since, until), before = both
    this, last = figures
    lines = [TEXT["week"].format(since=day(since.astimezone(zone)), until=day(until), hour=f"{HOUR}:00"),
             TEXT["before"].format(since=day(before[0].astimezone(zone))) if last else TEXT["first"], ""]
    for name, words in TEXT["figures"].items():
        if name == "came":
            lines.append("")
        lines.append(f"{words}: {this[name]}" + (f" ({last[name]})" if last else ""))
    return "\n".join([*lines, "", TEXT["people"], "", TEXT["end"]]) + "\n"


def send(to, text):
    """Whether it arrived at the relay, or None if nobody can know, and the code with which it refused some owner."""
    message = {"to": to, "subject": TEXT["subject"], "text": text, "missing": TEXT["missing"]}
    try:
        done = subprocess.run(["docker", "exec", "-i", "oiksys-invitations-1", "python3", "/app/post.py"], capture_output=True,
                              input=json.dumps(message), text=True, timeout=120)
    except subprocess.TimeoutExpired:
        return None, ""
    except OSError:
        raise Failure("closed") from None
    said = done.stdout.split("\n")[-2:-1]
    word, _, detail = said[0].partition(" ") if said else ("", "", "")
    if word in ("relay", "refused"):
        raise Failure(word, detail=detail)
    if word not in ("sent", "unsure", "going"):
        raise Failure("closed")
    return word == "sent" or None, detail


def run(host):
    """What the timer runs every hour: the mail of the last Friday, if it has not left."""
    place = chosen(host.state)
    if not place:
        sys.exit(TEXT["off"])
    with open(FOLDER / "run.lock", "a") as running:
        # Whoever runs it by hand on the hour waits for the timer, and then finds that it has left.
        fcntl.flock(running, fcntl.LOCK_EX)
        last_mail(host, place)


def last_mail(host, place):
    last = read("last.json") or {}
    zone, since = ZoneInfo(zone_of(host.state)), datetime.fromisoformat(place["since"])
    friday = last_friday(now(), zone)
    # By its date: with another time zone, the same Friday comes at another moment.
    name = friday.date().isoformat()
    if friday <= since or name <= last.get("friday", ""):
        return
    both = weeks(friday, since)
    try:
        if last.get("sending") == name:
            # It was cut just there. Better a mail less, and `status` says it, than the same one twice.
            sent, refused = None, ""
        else:
            everybody, active = owners(host.state)
            to = ask("authentik", ADDRESSES.format(owners=listed(active)))
            if not to:
                raise Failure("nobody")
            text = letter(both, [week and count(week, zone, everybody) for week in both], zone)
            write("last.json", {**last, "sending": name})
            sent, refused = send(to, text)
    except Failure as error:
        write("last.json", {**last, "failed": [name, str(error)]})
        sys.exit(str(error))
    write("last.json", {"friday": name, "unsure": not sent, "refused": refused})


# What the operator chooses

def turn_on(host):
    if not supported(host.release):
        sys.exit(TEXT["updateFirst"])
    zone = zone_of(host.state)
    if not chosen(host.state):
        print(TEXT["tell"].format(hour=f"{HOUR}:00", zone=zone))
        try:
            told = input(TEXT["told"])
        except EOFError:
            told = ""
        if told.strip().lower() not in ("sí", "si"):
            sys.exit(TEXT["notYet"])
        FOLDER.mkdir(mode=0o700, exist_ok=True)
        # The last mail may be of another company.
        (FOLDER / "last.json").unlink(missing_ok=True)
        write("settings.json", {"on": True, "since": now().replace(microsecond=0).isoformat(), "owners": identifiers(host.state)})
    arrange(host.state, host.release)
    status(host.state, host.release)


def turn_off():
    place = read("settings.json")
    if place and place["on"]:
        subprocess.run(["systemctl", "--quiet", "disable", "--now", SERVICE + ".timer"], check=True)
        write("settings.json", {**place, "on": False})
    print(TEXT["off"])


def arrange(state, release):
    """The timer, by the clock that the company has now. Each start repeats it, so that a new time zone counts."""
    if not (read("settings.json") or {}).get("on"):
        return
    place = chosen(state)
    if not place or not supported(release):
        # Another company, or a release that does not know the order and would fail every hour. The settings stay: the
        # company that turned it on, or the next release that knows it, puts the timer back.
        subprocess.run(["systemctl", "--quiet", "disable", "--now", SERVICE + ".timer"], stderr=subprocess.DEVNULL)
        print(TEXT["waits" if place else "off"], file=sys.stderr)
        return
    if place["owners"] != identifiers(state):
        # So that a change of owners, one after another, is still the same company.
        write("settings.json", {**place, "owners": identifiers(state)})
    program = release / "deploy/server/oiksys"
    # Every hour and not only on Fridays: a server that was off, a portal closed for a copy or a relay that did not answer
    # only make it late.
    units = {
        SERVICE + ".service": f"""[Unit]
Description=Mail of the week of OikSys
After=docker.service network-online.target
Wants=network-online.target

[Service]
Type=oneshot
Environment=HOME=/root
ExecStart={program} weekly run
TimeoutStartSec=20min
""",
        SERVICE + ".timer": f"""[Unit]
Description=Mail of the week of OikSys

[Timer]
OnCalendar=*-*-* *:00:00 {zone_of(state)}
AccuracySec=1min

[Install]
WantedBy=timers.target
"""}
    if any(not (UNITS / name).is_file() or (UNITS / name).read_text() != text for name, text in units.items()):
        for name, text in units.items():
            store(UNITS / name, text.encode())
        subprocess.run(["systemctl", "daemon-reload"], check=True)
        # A timer that is already waiting keeps its earlier hour until it starts again.
        subprocess.run(["systemctl", "restart", SERVICE + ".timer"], check=True)
    subprocess.run(["systemctl", "--quiet", "enable", "--now", SERVICE + ".timer"], check=True)


def after_start(state, release):
    """The portal is open by now. A timer that cannot be put is no reason to undo an update."""
    try:
        arrange(state, release)
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as error:
        print(TEXT["timer"].format(reason=error), file=sys.stderr)


def status(state, release):
    place, last = chosen(state), read("last.json") or {}
    if not place:
        print(TEXT["off"])
    elif not supported(release):
        print(TEXT["waits"])
    else:
        zone, since = ZoneInfo(zone_of(state)), datetime.fromisoformat(place["since"])
        named = lambda name: day(datetime.fromisoformat(name))
        print(TEXT["on"].format(hour=f"{HOUR}:00", zone=zone.key, since=day(since.astimezone(zone))))
        friday, done = last_friday(now(), zone), last.get("friday", "")
        if since < friday and done < friday.date().isoformat():
            name, reason = last.get("failed") or [None, None]
            if name == friday.date().isoformat():
                print(TEXT["failed"].format(day=named(name), reason=reason))
            elif now() - friday > timedelta(hours=2):
                print(TEXT["late"].format(day=day(friday)))
        elif not done:
            print(TEXT["none"])
        else:
            print(TEXT["unsure" if last["unsure"] else "sent"].format(day=named(done)))
            if last.get("refused"):
                print(TEXT["missed"].format(day=named(done), code=last["refused"]))
    # Docker writes next, straight to the output.
    sys.stdout.flush()


def main(host, args):
    if args.order in ("on", "run") and not (host.state / "settings.json").exists():
        sys.exit(TEXT["noInstall"])
    {"on": lambda: turn_on(host), "off": turn_off, "run": lambda: run(host)}[args.order]()
