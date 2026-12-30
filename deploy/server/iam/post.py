"""Send the message that comes on the standard input, once: {"to": [...], "subject": "...", "text": "...", "missing": "..."}.

It goes to whoever the relay accepts. If it refuses somebody, the others read `missing` as the last line.

It answers in its last line with one word, and a detail without addresses: what a relay says of a refusal has the address
in it. The line before says that the message was going out, for whoever sees this cut.
"""
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
import json
import os
import smtplib
import sys
from relay import relay


def written(sender, to, subject, text):
    message = EmailMessage()
    message["From"], message["To"], message["Subject"] = sender, ", ".join(to), subject
    message["Date"], message["Message-ID"] = formatdate(), make_msgid(domain=sender.partition("@")[2])
    message.set_content(text, cte="quoted-printable")
    return message.as_bytes(policy=message.policy.clone(linesep="\r\n"))


def post(given, announce=True):
    sender = os.environ["SMTP_FROM"]
    try:
        smtp = relay()
    except (OSError, smtplib.SMTPException) as error:
        return "relay " + type(error).__name__
    try:
        smtp.ehlo_or_helo_if_needed()
        code, _ = smtp.mail(sender)
        if code != 250:
            return f"refused {code}"
        answers = {one: smtp.rcpt(one)[0] for one in given["to"]}
    except (OSError, smtplib.SMTPException) as error:
        smtp.close()
        return "relay " + type(error).__name__
    to = [one for one, code in answers.items() if code in (250, 251)]
    refused = next((f" {code}" for code in answers.values() if code not in (250, 251)), "")
    if not to:
        smtp.close()
        return "refused" + refused
    message = written(sender, to, given["subject"], given["text"] + (f"\n{given['missing']}\n" if refused else ""))
    if announce:
        print("going" + refused, flush=True)
    try:
        # With the whole message, a relay may take its time to accept it.
        smtp.sock.settimeout(60)
        code, _ = smtp.data(message)
    except smtplib.SMTPDataError as error:
        return f"refused {error.smtp_code}"
    except (OSError, smtplib.SMTPException):
        # It may have the whole message.
        return "unsure" + refused
    finally:
        smtp.close()
    return "sent" + refused if code == 250 else f"refused {code}"


if __name__ == "__main__":
    print(post(json.load(sys.stdin)))
