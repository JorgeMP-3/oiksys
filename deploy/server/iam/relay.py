"""The relay that the company chose for its mail."""
import os
from pathlib import Path
import smtplib
import ssl


def relay():
    """Signed in. Outside a lab nothing goes to it without TLS."""
    smtp = smtplib.SMTP(os.environ["SMTP_HOST"], int(os.environ["SMTP_PORT"]), timeout=8)
    try:
        if os.environ["LAB"] != "1":
            smtp.starttls(context=ssl.create_default_context())
            smtp.login(os.environ["SMTP_USER"], Path("/run/secrets/smtp").read_text())
    except BaseException:
        smtp.close()
        raise
    return smtp
