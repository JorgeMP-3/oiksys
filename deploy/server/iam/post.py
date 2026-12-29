"""Send the message that comes on the standard input, once: {"to": [...], "subject": "...", "text": "..."}.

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


def post(given):
    sender = os.environ["SMTP_FROM"]
    message = EmailMessage()
    message["From"], message["To"], message["Subject"] = sender, ", ".join(given["to"]), given["subject"]
    message["Date"], message["Message-ID"] = formatdate(), make_msgid(domain=sender.partition("@")[2])
    message.set_content(given["text"], cte="quoted-printable")
    try:
        smtp = relay()
    except (OSError, smtplib.SMTPException) as error:
        return "relay " + type(error).__name__
    try:
        smtp.ehlo_or_helo_if_needed()
        # One owner that the relay does not know leaves the others without the mail, or it would never say so.
        for code, _ in (smtp.mail(sender), *map(smtp.rcpt, given["to"])):
            if code not in (250, 251):
                return f"refused {code}"
    except (OSError, smtplib.SMTPException) as error:
        smtp.close()
        return "relay " + type(error).__name__
    print("going", flush=True)
    try:
        code, _ = smtp.data(message.as_bytes(policy=message.policy.clone(linesep="\r\n")))
    except smtplib.SMTPDataError as error:
        return f"refused {error.smtp_code}"
    except (OSError, smtplib.SMTPException):
        # It may have the whole message.
        return "unsure"
    finally:
        smtp.close()
    return "sent" if code == 250 else f"refused {code}"


if __name__ == "__main__":
    print(post(json.load(sys.stdin)))
