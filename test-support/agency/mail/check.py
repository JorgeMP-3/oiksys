#!/usr/bin/env python3
"""Uses the invented mail as OikSys does, and takes away what it wrote: an answer arrives in the same conversation, once, and nothing leaves.

    check.py DATA [--keep]    where the server runs, after up.sh. --keep: once more with a restart in the middle
"""
import email
import json
from pathlib import Path
import smtplib
import ssl
import subprocess
import sys
import time
import imaplib
import socket
from email.message import EmailMessage

DATA, NAME, MARK = Path(sys.argv[1]), "correo.tejado.test", str(time.time_ns())
KEYS, TRUST = json.loads((DATA / "keys.json").read_text()), ssl.create_default_context(cafile=DATA / "cert/root.crt")
bad = []


class Box(imaplib.IMAP4_SSL):
    def _create_socket(self, timeout):
        return self.ssl_context.wrap_socket(socket.create_connection((self.host, self.port), 20), server_hostname=NAME)


class Post(smtplib.SMTP_SSL):
    def _get_socket(self, host, port, timeout):
        return self.context.wrap_socket(socket.create_connection((host, port), timeout), server_hostname=NAME)


def expect(what, good):
    print("ok  " if good else "BAD ", what)
    if not good:
        bad.append(what)


def box(who):
    one = Box("172.17.0.1", 993, ssl_context=TRUST)
    one.login(KEYS[who]["address"], KEYS[who]["key"])
    return one


def found(who, folder, ident, seconds=0):
    """The letters with that Message-ID, with their flags, waiting for the first one if it is said."""
    end = time.monotonic() + seconds
    while True:
        with box(who) as one:
            one.select(folder, readonly=True)
            numbers = one.search(None, "HEADER", "Message-ID", f'"{ident}"')[1][0].split()
            letters = [one.fetch(n, "(FLAGS BODY.PEEK[])")[1] for n in numbers]
        if letters or time.monotonic() > end:
            return [(str(parts[0][0]) + str(parts[-1]), email.message_from_bytes(parts[0][1])) for parts in letters]
        time.sleep(0.3)


def send(who, to, ident, sender=None, first=None):
    letter = EmailMessage()
    letter["From"], letter["To"], letter["Subject"], letter["Message-ID"] = KEYS[who]["address"], to, "Re: prueba", ident
    if first:
        letter["In-Reply-To"] = letter["References"] = first
    letter.set_content("Dile que sí.\n")
    with Post("172.17.0.1", 465, timeout=20, context=TRUST) as post:
        post.login(KEYS[who]["address"], KEYS[who]["key"])
        try:
            post.send_message(letter, from_addr=sender or KEYS[who]["address"])
            return "accepted"
        except (smtplib.SMTPRecipientsRefused, smtplib.SMTPSenderRefused, smtplib.SMTPDataError):
            return "refused"


def drop(who, folder, ident):
    with box(who) as one:
        one.select(folder)
        for n in one.search(None, "HEADER", "Message-ID", f'"{ident}"')[1][0].split():
            one.store(n, "+FLAGS", "\\Deleted")
        one.expunge()


first, inner, outer = "<budget@tejado.test>", f"<in-{MARK}@tejado.test>", f"<out-{MARK}@tejado.test>"
expect("the letter of Luis is there, once", len(found("marta", "INBOX", first)) == 1)
expect("Marta answers Luis", send("marta", "luis@tejado.test", inner, first=first) == "accepted")
arrived = found("luis", "INBOX", inner, 20)
expect("it arrives once, unread", len(arrived) == 1 and "\\Seen" not in arrived[0][0])
letter = arrived[0][1] if arrived else EmailMessage()
expect("in the same conversation", letter["In-Reply-To"] == first and letter["References"] == first and len(found("luis", "Sent", first)) == 1)
expect("signed by the company, above anything else", (letter.get_all("Authentication-Results") or [""])[0].startswith(NAME) and "dkim=pass header.d=tejado.test" in " ".join((letter.get_all("Authentication-Results") or [""])[0].split()))
sent = found("marta", "Sent", inner, 20)
expect("the copy of Marta is in what she sent, once, read, and not in her inbox", len(sent) == 1 and "\\Seen" in sent[0][0] and not found("marta", "INBOX", inner))
expect("what is for a client is accepted", send("marta", "ines@obradorlumbre.example", outer) == "accepted")
expect("and stays in the lab, with whom it was for", [one["To"] for _, one in found("out", "INBOX", outer, 20)] == ["ines@obradorlumbre.example"])
expect("nobody sends as another person", send("marta", "nora@tejado.test", f"<as-{MARK}@tejado.test>", sender="luis@tejado.test") == "refused")
expect("a colleague who does not exist is refused", send("marta", "nadie@tejado.test", f"<no-{MARK}@tejado.test>") == "refused")
try:
    with Box("172.17.0.1", 993, ssl_context=TRUST) as other:
        other.login(KEYS["marta"]["address"], KEYS["luis"]["key"])
        expect("the key of another person does not open", False)
except imaplib.IMAP4.error:
    expect("the key of another person does not open", True)
if "--keep" in sys.argv:
    subprocess.run(["docker", "restart", "agency-mail-mail-1"], check=True, capture_output=True)
    for _ in range(40):
        try:
            box("luis").logout()
            break
        except (OSError, imaplib.IMAP4.error):
            time.sleep(1)
    expect("after a restart the answer is still there, once", len(found("luis", "INBOX", inner)) == 1 and len(found("marta", "INBOX", first)) == 1)
queue = subprocess.run(["docker", "exec", "agency-mail-mail-1", "postqueue", "-p"], capture_output=True, text=True).stdout
expect("nothing waits to leave", "is empty" in queue)
for who, folder, ident in (("luis", "INBOX", inner), ("marta", "Sent", inner), ("marta", "Sent", outer), ("out", "INBOX", outer)):
    drop(who, folder, ident)
expect("and nothing of this check is left", not any(found(*one) for one in (("luis", "INBOX", inner), ("marta", "Sent", inner), ("marta", "Sent", outer), ("out", "INBOX", outer))))
print("THE MAIL HOLDS" if not bad else f"{len(bad)} BAD")
sys.exit(bool(bad))
