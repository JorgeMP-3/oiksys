#!/usr/bin/env python3
"""Puts the letters of letters.json in the mailboxes, once. The days count from the first time, and a run that was cut goes on where it was.

    fill.py DATA    the folder with keys.json and cert/root.crt. The server answers at 127.0.0.1:18993
"""
from datetime import datetime, timedelta
from email.message import EmailMessage
from email.policy import SMTP
from email.utils import format_datetime
import imaplib
import json
from pathlib import Path
import socket
import ssl
import sys
from zoneinfo import ZoneInfo

HERE, DATA, NAME = Path(__file__).resolve().parent, Path(sys.argv[1]), "correo.tejado.test"
WANTED, KEYS = json.loads((HERE / "letters.json").read_text()), json.loads((DATA / "keys.json").read_text())
ZONE, DONE, DAY = ZoneInfo("Europe/Madrid"), DATA / "filled", DATA / "day"


class Box(imaplib.IMAP4_SSL):
    """The certificate is of the name, and the port is only of this machine."""

    def _create_socket(self, timeout):
        return self.ssl_context.wrap_socket(socket.create_connection((self.host, self.port), 30), server_hostname=NAME)


def pdf(words):
    """One page with these lines: what is attached opens."""
    text = "BT /F1 14 Tf 60 760 Td 22 TL " + " ".join(f"({line}) Tj T*" for line in words) + " ET"
    parts = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>", "<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 4 0 R>>>>/Contents 5 0 R>>",
             "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>", f"<</Length {len(text)}>>stream\n{text}\nendstream"]
    out, places = b"%PDF-1.4\n", []
    for n, part in enumerate(parts, 1):
        places.append(len(out))
        out += f"{n} 0 obj{part}endobj\n".encode()
    table = "".join(f"{at:010d} 00000 n \n" for at in places)
    return out + f"xref\n0 6\n0000000000 65535 f \n{table}trailer<</Size 6/Root 1 0 R>>\nstartxref\n{len(out)}\n%%EOF\n".encode()


def who(one):
    if one in WANTED["people"]:
        return WANTED["people"][one], f"{one}@{WANTED['domain']}"
    return tuple(WANTED["outside"][one])


def written(one, at):
    letter, name = EmailMessage(policy=SMTP), lambda person: "{} <{}>".format(*who(person))
    domain = who(one["from"])[1].split("@")[1]
    letter["Authentication-Results"] = f"{NAME}; " + ("dkim=none" if one.get("unsigned") else f"dkim=pass header.d={domain}")
    letter["From"], letter["To"] = name(one["from"]), ", ".join(map(name, one["to"]))
    if one.get("copy"):
        letter["Cc"] = ", ".join(map(name, one["copy"]))
    letter["Subject"], letter["Date"], letter["Message-ID"] = one["subject"], format_datetime(at), f"<{one['id']}@{domain}>"
    if one.get("answers"):
        first = next(other for other in WANTED["letters"] if other["id"] == one["answers"])
        letter["In-Reply-To"] = letter["References"] = f"<{first['id']}@{who(first['from'])[1].split('@')[1]}>"
    letter.set_content(one["text"] + "\n")
    if one.get("attached"):
        letter.add_attachment(pdf(["Obrador Lumbre", "Calle Real: de 8:00 a 20:00", "Plaza Nueva: de 8:00 a 20:00", "La Estacion: de 7:00 a 21:00"]), maintype="application", subtype="pdf", filename=one["attached"])
    return letter


def main():
    open_ = {}
    for person in WANTED["people"]:  # Also when nothing has to be put: whoever waits for this wants the mailboxes open.
        open_[person] = Box("127.0.0.1", 18993, ssl_context=ssl.create_default_context(cafile=DATA / "cert/root.crt"))
        open_[person].login(KEYS[person]["address"], KEYS[person]["key"])
    if DONE.exists():
        return print("The letters were already there.")
    if not DAY.exists():
        DAY.write_text(datetime.now(ZONE).date().isoformat())
    today, put = datetime.fromisoformat(DAY.read_text()).date(), 0
    for one in sorted(WANTED["letters"], key=lambda letter: (-letter["days"], letter["time"])):
        hour, minute = map(int, one["time"].split(":"))
        at = datetime.combine(today - timedelta(days=one["days"]), datetime.min.time(), ZONE).replace(hour=hour, minute=minute)
        at, letter = min(at, datetime.now(ZONE) - timedelta(minutes=5)), None
        letter = written(one, at)
        places = [(person, "INBOX", "\\Seen" if person in one["read"] else "") for person in one["to"] + one.get("copy", [])]
        if one["from"] in WANTED["people"]:
            places.append((one["from"], "Sent", "\\Seen"))
        for person, folder, flags in places:
            box = open_[person]
            assert box.select(folder)[0] == "OK", folder
            if box.search(None, "HEADER", "Message-ID", f'"{letter["Message-ID"]}"')[1][0]:
                continue
            assert box.append(folder, flags, at, letter.as_bytes())[0] == "OK"
            put += 1
    for box in open_.values():
        box.logout()
    DONE.write_text(datetime.now(ZONE).isoformat())
    print(f"{len(WANTED['letters'])} letters, {put} put.")


main()
