"""Verify the disposable relay before using it with Plane."""
from email.message import EmailMessage
import smtplib
import secrets
import ssl
import uuid
import mail

server = mail.start(1587)
try:
    with smtplib.SMTP("127.0.0.1", 1587, timeout=4) as client:
        client._host = "relay.example.test"
        client.starttls(context=ssl.create_default_context(cafile=mail.cert))
        client.login("plane@example.test", mail.password)
        for address in mail.addresses:
            code = str(secrets.randbelow(90000000) + 10000000)
            client.sendmail("plane@example.test", [address], f"Subject: Your unique Plane login code is {code}\r\n\r\nTest")
            assert mail.codes.get(timeout=2) == (address, code)
        invitation = EmailMessage()
        invitation["To"], invitation["From"] = mail.invitee, "plane@example.test"
        invite_id, value = str(uuid.uuid4()), secrets.token_urlsafe(32)
        invitation.set_content("Test")
        invitation.add_alternative(
            f'<a href="https://plane.example.test/workspace-invitations/?invitation_id={invite_id}'
            f'&amp;slug=equipo&amp;token={value}">Join</a>', subtype="html")
        client.send_message(invitation)
        assert mail.invitations.get(timeout=2) == (invite_id, value)
        try:
            client.sendmail("plane@example.test", ["unknown@example.test"], "Subject: Test\r\n\r\nTest")
        except smtplib.SMTPRecipientsRefused:
            pass
        else:
            raise RuntimeError("Unknown recipient accepted")
        print("STARTTLS, certificate, login, two separate mailboxes, invitation and unknown recipient OK")
finally:
    server.shutdown()
    server.server_close()
