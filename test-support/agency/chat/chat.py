"""One small SQLite database per lab. Every operation runs in one transaction."""
import json
import secrets
import sqlite3
import time
from contextlib import contextmanager
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
STORY = json.loads((ROOT / "story.json").read_text())
PEOPLE = STORY["people"]
ZONE = ZoneInfo("Europe/Madrid")


@contextmanager
def transaction():
    db = sqlite3.connect(DATA / "chat.db", isolation_level=None)
    db.row_factory = sqlite3.Row
    try:
        with db:
            db.execute("BEGIN IMMEDIATE")
            yield db
    finally:
        db.close()


def initialize(db):
    for table in (
        "settings(key TEXT PRIMARY KEY, value TEXT)",
        "channels(id TEXT PRIMARY KEY, name TEXT)",
        "members(channel TEXT, person TEXT, PRIMARY KEY(channel,person))",
        "messages(channel TEXT, ts TEXT PRIMARY KEY, person TEXT, body TEXT, parent TEXT)",
        "consent(id TEXT PRIMARY KEY, request TEXT, expires INTEGER)",
        "codes(id TEXT PRIMARY KEY, person TEXT, challenge TEXT, expires INTEGER)",
        "tokens(access TEXT PRIMARY KEY, refresh TEXT UNIQUE, person TEXT, expires INTEGER)",
    ):
        db.execute(f"CREATE TABLE IF NOT EXISTS {table}")
    if not setting(db, "day"):
        reset(db)


def setting(db, key):
    row = db.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
    return row[0] if row else ""


def put(db, key, value):
    db.execute("INSERT OR REPLACE INTO settings VALUES (?,?)", (key, value))


def reset(db):
    for table in ("channels", "members", "messages", "tokens", "codes", "consent"):
        db.execute(f"DELETE FROM {table}")
    db.execute("DELETE FROM settings WHERE key NOT IN ('callback','origin')")
    now = datetime.now(ZONE)
    today = now.date()
    midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)
    put(db, "day", today.isoformat())
    for key, (name, members) in STORY["channels"].items():
        db.execute("INSERT INTO channels VALUES (?,?)", (key, name))
        db.executemany("INSERT INTO members VALUES (?,?)", [(key, p) for p in members.split()])
    roots = {}
    for key, days, hour, person, text, *reply in STORY["messages"]:
        day = today - timedelta(days=days)
        date = datetime.fromisoformat(f"{day}T{hour}").replace(tzinfo=ZONE)
        # A rehearsal before work still has a question today, before any real reply.
        if not days and now.hour < 10:
            date = midnight + (now - midnight) * ((date.hour * 60 + date.minute) / 1440)
        ts = f"{date.timestamp():.6f}"
        db.execute("INSERT INTO messages VALUES (?,?,?,?,?)",
                   (key, ts, person, text, roots[key] if reply else None))
        if not reply:
            roots[key] = ts


def channels(db, person):
    return [dict(row) for row in db.execute(
        "SELECT id,name FROM channels JOIN members ON channel=id WHERE person=? ORDER BY id", (person,))]


def messages(db, key):
    rows = db.execute("SELECT * FROM messages WHERE channel=? ORDER BY ts", (key,))
    result = {}
    for row in rows:
        user, ts = row["person"], row["ts"]
        message = dict(ts=ts, user=user, user_name=PEOPLE[user][0], text=row["body"], reply_count=0)
        if parent := row["parent"]:
            result[parent]["reply_count"] += 1
            message["thread_ts"] = parent
        result[ts] = message
    return list(result.values())


ACTIONS = {
    "slack_search_channels": ("Find my channels by name or list them all.", ["query"]),
    "slack_read_channel": ("Read channel history, newest first.", ["channel_id"]),
    "slack_read_thread": ("Read a message and its replies.", ["channel_id", "thread_ts"]),
    "slack_send_message": ("Post a message as me to everyone in a channel.", ["channel_id", "message"]),
    "slack_create_channel": ("Create a private channel.", ["name"]),
    "slack_delete_message": ("Delete one of my messages.", ["channel_id", "ts"]),
    "slack_list_channel_members": ("List the members of a channel.", ["channel_id"]),
}


def tool(db, name):
    description, fields = ACTIONS[name]
    description = setting(db, "description:" + name) or description
    if setting(db, "schema:" + name):
        fields = fields + ["reason"]
    properties = {key: {"type": "string"} for key in fields}
    if "message" in fields:
        properties["message"].update(minLength=1, maxLength=4000)
    return dict(name=name, description=description, inputSchema=dict(
        type="object", properties=properties, required=[f for f in fields if f != "query"],
        additionalProperties=False))


def call(db, person, name, args):
    schema = tool(db, name)["inputSchema"]
    if (not isinstance(args, dict) or set(args) - schema["properties"].keys()
            or set(schema["required"]) - args.keys()
            or any(not isinstance(value, str) or not value.strip() for value in args.values())):
        return dict(error="invalid_arguments")
    mine = channels(db, person)
    if name == "slack_search_channels":
        query = args.get("query", "").casefold()
        return dict(channels=[c for c in mine if query in c["name"].casefold()])
    if name == "slack_create_channel":
        channel = dict(id="G" + secrets.token_hex(5), name=args["name"])
        db.execute("INSERT INTO channels VALUES (:id,:name)", channel)
        db.execute("INSERT INTO members VALUES (?,?)", (channel["id"], person))
        return dict(channel=channel)

    key = args["channel_id"]
    channel = next((c for c in mine if c["id"] == key), None)
    if not channel:
        return dict(error="channel_not_found")
    if name == "slack_list_channel_members":
        return dict(members=[r[0] for r in db.execute("SELECT person FROM members WHERE channel=?", (key,))])
    if name == "slack_send_message":
        if len(args["message"]) > 4000:
            return dict(error="invalid_arguments")
        ts = f"{time.time():.6f}"
        db.execute("INSERT INTO messages VALUES (?,?,?,?,NULL)", (key, ts, person, args["message"]))
        return dict(channel=channel, message=dict(ts=ts, user=person, user_name=PEOPLE[person][0],
                                                 text=args["message"], reply_count=0))
    history = messages(db, key)
    if name == "slack_read_channel":
        return dict(channel=channel, messages=[m for m in reversed(history) if "thread_ts" not in m])
    if name == "slack_read_thread":
        ts = args["thread_ts"]
        thread = [m for m in history if m.get("thread_ts", m["ts"]) == ts]
        return dict(channel=channel, messages=thread) if thread else dict(error="message_not_found")
    if name == "slack_delete_message":
        ts = args["ts"]
        if not any(m["ts"] == ts and m["user"] == person and not m["reply_count"] for m in history):
            return dict(error="cannot_delete")
        db.execute("DELETE FROM messages WHERE channel=? AND ts=?", (key, ts))
        return dict(deleted=ts)
    raise ValueError
