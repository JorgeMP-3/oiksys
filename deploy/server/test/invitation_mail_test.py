"""The message in a reader with and without HTML, including a change to summer time."""
from datetime import datetime, timezone
from email import policy
from email.parser import BytesParser
import json
from pathlib import Path
import sys
import unittest

IAM = Path(__file__).resolve().parents[1] / "iam"
sys.path.insert(0, str(IAM))
from invitation_mail import invitation

TEXT = json.loads((IAM / "es.json").read_text())
SENDER = "portal@workshop.test"
URL = "https://login.workshop.test/if/flow/company-activate/"


def sent(**changes):
    values = dict(sender=SENDER, address="nuria@workshop.test", recipient="Nuria Gil", company="Estudio Azul",
                  who="Marta Roble", url=URL, zone="Europe/Madrid",
                  expires=datetime(2026, 3, 29, 1, 5, tzinfo=timezone.utc))
    message = invitation(TEXT, **{**values, **changes})
    copy = BytesParser(policy=policy.default).parsebytes(message.as_bytes())
    return copy, [part.get_content() for part in copy.iter_parts()]


class InvitationMail(unittest.TestCase):
    def test_both_versions_have_one_link_the_local_expiry_and_who_to_ask(self):
        message, parts = sent()
        self.assertEqual(len(parts), 2)
        self.assertEqual(message["From"].addresses[0].display_name, "Marta Roble, de Estudio Azul")
        self.assertEqual(message["From"].addresses[0].addr_spec, SENDER)
        self.assertEqual(message["Subject"], "Nuria, ya puedes entrar en Estudio Azul")
        for part in parts:
            self.assertEqual(part.count(URL), 1)
            self.assertIn("Hola, Nuria:", part)
            self.assertIn("domingo 29 de marzo a las 03:05", part)
            self.assertIn("Pregúntaselo a Marta", part)
            self.assertIn("te ha invitado Marta Roble", part)
            self.assertLess(part.index(TEXT["openOn"]), part.index(URL))
        self.assertNotRegex(parts[1], r"<img\b|\bsrc=|url\(")

    def test_no_inviter_or_personal_name_is_invented_for_the_first_owner(self):
        message, parts = sent(who=None, recipient=TEXT["owner"])
        self.assertEqual(message["From"].addresses[0].display_name, "")
        self.assertEqual(message["Subject"], "Ya puedes entrar en Estudio Azul")
        for part in parts:
            self.assertNotIn(TEXT["owner"], part)
            self.assertNotIn("te ha invitado", part)
            self.assertIn(TEXT["askWithoutName"], part)

    def test_the_names_cannot_add_a_recipient_or_supply_markup(self):
        message, (_, html) = sent(who='Luz, <b>Hola</b>\r\nBcc: other@workshop.test',
                                  company='A & B', recipient='Núria<i> Cruz')
        self.assertEqual(len(message["From"].addresses), 1)
        self.assertIsNone(message["Bcc"])
        self.assertIn("A &amp; B", html)
        self.assertIn("Núria&lt;i&gt;", html)
        self.assertNotIn("<b>Hola</b>", html)


if __name__ == "__main__":
    unittest.main()
