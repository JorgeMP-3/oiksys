"""One local bot, five private conversations and a shared test group."""
import hashlib
import json
import secrets
import sqlite3
import threading
import time
from contextlib import contextmanager
from pathlib import Path

from formatting import parse

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
S = json.loads((ROOT / "es.json").read_text())
BOT = dict(id=8100000001, is_bot=True, first_name=S["bot"], username="TejadoAvisosBot")
GROUP = dict(id=-5100000010, type="group", title=S["group"])
PEOPLE = {}
for index, (key, (first, last, _)) in enumerate(S["people"].items(), 1):
    PEOPLE[key] = dict(id=5100000000 + index, first_name=first, is_bot=False, language_code="es")
    if last:
        PEOPLE[key]["last_name"] = last


def private(user):
    return dict(type="private", **{k: user[k] for k in ("id", "first_name", "last_name") if k in user})


CHATS = {user["id"]: private(user) for user in PEOPLE.values()}
CHATS[GROUP["id"]] = GROUP


class Refused(Exception):
    def __init__(self, status, description, **extra):
        self.status = status
        self.body = dict(ok=False, error_code=status, description=description, **extra)


@contextmanager
def transaction():
    db = sqlite3.connect(DATA / "phone.db", isolation_level=None)
    try:
        with db:
            db.execute("BEGIN IMMEDIATE")
            yield db
    finally:
        db.close()


def get(db, key):
    row = db.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
    return row[0] if row else ""


def put(db, key, value):
    db.execute("INSERT OR REPLACE INTO settings VALUES (?,?)", (key, value))


def init(db, origin, lab):
    db.execute("CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT)")
    db.execute("CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY AUTOINCREMENT, chat INTEGER, body TEXT)")
    db.execute("CREATE TABLE IF NOT EXISTS updates(id INTEGER PRIMARY KEY AUTOINCREMENT, created INTEGER, body TEXT)")
    if get(db, "lab") != lab:
        put(db, "lab", lab)
        put(db, "digest", "")  # An Incus copy must issue its own credential.
    put(db, "origin", origin)


def reset(db):
    db.execute("DELETE FROM messages")
    db.execute("DELETE FROM updates")
    db.execute("DELETE FROM settings WHERE key NOT IN ('lab','origin','digest','created')")
    # Keep sequence numbers increasing past any offset already held by a client.


def week(db):
    """A week without a message. The Bot API then chooses the number of the next update at random: here, a lower one."""
    db.execute("DELETE FROM updates")
    row = db.execute("SELECT seq FROM sqlite_sequence WHERE name='updates'").fetchone()
    if row and row[0] > 1:
        db.execute("UPDATE sqlite_sequence SET seq=? WHERE name='updates'", (secrets.randbelow(row[0] - 1),))


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def issue(db):
    if get(db, "digest"):
        raise ValueError
    token = str(BOT["id"]) + ":" + secrets.token_urlsafe(26)
    put(db, "digest", digest(token))
    put(db, "created", "1")
    return token


def authenticate(db, token):
    if not secrets.compare_digest(get(db, "digest"), digest(token)):
        raise Refused(401, "Unauthorized")


def update(db, kind, value):
    allowed = json.loads(get(db, "allowed") or "[]")
    if not allowed or kind in allowed:
        db.execute("INSERT INTO updates(created,body) VALUES (?,?)", (int(time.time()), json.dumps({kind: value})))


def started(db, chat):
    return db.execute("SELECT 1 FROM messages WHERE chat=? LIMIT 1", (chat,)).fetchone() is not None


def blocked(db, chat):
    return bool(get(db, f"blocked:{chat}"))


def block(db, user, stop):
    key = user["id"]
    if not started(db, key) or blocked(db, key) == stop:
        raise ValueError
    put(db, f"blocked:{key}", "1" if stop else "")
    member = dict(status="member", user=BOT)
    banned = dict(status="kicked", user=BOT, until_date=0)
    update(db, "my_chat_member", {"chat": CHATS[key], "from": user, "date": int(time.time()),
           "old_chat_member": member if stop else banned, "new_chat_member": banned if stop else member})


def post(db, sender, chat, text=None, mode=None):
    if chat not in CHATS or (sender == BOT and not started(db, chat)):
        raise Refused(400, "Bad Request: chat not found")
    if blocked(db, chat):
        raise Refused(403, "Forbidden: bot was blocked by the user")
    message = {"chat": CHATS[chat], "from": sender, "date": int(time.time())}
    if text is None and sender != BOT and chat == GROUP["id"] and not started(db, chat):
        message["new_chat_members"] = [BOT]
    else:
        if chat == GROUP["id"] and not started(db, chat):
            raise ValueError
        text, entities = parse(text, mode)
        if not text.strip():
            raise Refused(400, "Bad Request: message text is empty")
        if len(text) > 4096:
            raise Refused(400, "Bad Request: message is too long")
        message["text"] = text
        if entities:
            message["entities"] = entities
    row = db.execute("INSERT INTO messages(chat,body) VALUES (?,?)", (chat, json.dumps(message)))
    message["message_id"] = row.lastrowid
    if sender != BOT:
        update(db, "message", message)
    return message


def history(db, chat):
    return [json.loads(row[0]) for row in db.execute("SELECT body FROM messages WHERE chat=? ORDER BY id", (chat,))]


def number(value):
    if type(value) is int or (isinstance(value, str) and value.removeprefix("-").isdecimal()):
        value = int(value)
        if -(2**63) < value < 2**63:
            return value
    raise ValueError


def pending(db, offset, limit):
    db.execute("DELETE FROM updates WHERE created<=?", (time.time() - 86400,))
    if offset < 0:
        rows = db.execute("SELECT id FROM updates ORDER BY id DESC LIMIT ?", (-offset,)).fetchall()
        offset = rows[-1][0] if rows else 0
    db.execute("DELETE FROM updates WHERE id<?", (offset,))
    rows = db.execute("SELECT id,body FROM updates ORDER BY id LIMIT ?", (limit,))
    return [dict(update_id=key, **json.loads(body)) for key, body in rows]


class Inbox:
    """A second valid poll terminates the older waiter. Never sleep in a database transaction."""
    def __init__(self):
        self.changed = threading.Condition()
        self.generation = 0

    def wake(self):
        with self.changed:
            self.changed.notify_all()

    def poll(self, token, args):
        limit, offset = number(args.get("limit", 100)), number(args.get("offset", 0))
        timeout = number(args.get("timeout", 0))
        if not 1 <= limit <= 100 or not 0 <= timeout <= 120:
            raise ValueError
        allowed = args.get("allowed_updates")
        if isinstance(allowed, str):
            allowed = json.loads(allowed)
        if allowed is not None and (not isinstance(allowed, list) or not all(isinstance(s, str) for s in allowed)):
            raise ValueError
        deadline = time.monotonic() + timeout
        with self.changed:
            with transaction() as db:
                authenticate(db, token)
                if allowed is not None:
                    put(db, "allowed", json.dumps(allowed))
                batch = pending(db, offset, limit)
            self.generation += 1
            mine = self.generation
            self.changed.notify_all()
            while not batch:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    break
                self.changed.wait(min(remaining, .5))
                if self.generation != mine:
                    raise Refused(409, "Conflict: terminated by other getUpdates request")
                with transaction() as db:
                    authenticate(db, token)
                    batch = pending(db, max(offset, 0), limit)
            return batch
