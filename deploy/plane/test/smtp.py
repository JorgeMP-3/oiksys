"""Verify the disposable relay before using it with Plane."""
import smtplib
import ssl
import mail

server = mail.start(1587)
try:
    with smtplib.SMTP("127.0.0.1", 1587, timeout=4) as client:
        client._host = "relay.example.test"
        client.starttls(context=ssl.create_default_context(cafile=mail.cert))
        client.login("plane@example.test", mail.password)
        client.sendmail("plane@example.test", ["owner@example.test"], "Subject: Test\r\n\r\nTest")
        print("STARTTLS, certificate, login and local delivery OK")
finally:
    server.shutdown()
    server.server_close()
