"""What the sign-in verifies and what may leave the installation."""
from datetime import datetime, timezone
from pathlib import Path
import json
import sys
import textwrap
from types import SimpleNamespace
import unittest
from unittest.mock import patch

IAM = Path(__file__).resolve().parents[1] / "iam"
sys.path.insert(0, str(IAM))
import work_mail

PORTAL = "https://portal.workshop.test"
SUBJECT = json.loads((IAM / "es.json").read_text())["workWaiting"]
ADDRESS = "marta@workshop.test"


def person(**more):
    return SimpleNamespace(**dict({"is_active": True, "username": ADDRESS, "email": ADDRESS,
                                  "last_login": datetime.now(timezone.utc),
                                  "attributes": {"invitation": "original", "face": None}}, **more))


class WorkMail(unittest.TestCase):
    def test_only_a_completed_enrolment_at_the_same_address(self):
        scope = {}
        exec("def claim(request):\n" + textwrap.indent(work_mail.EMAIL, "    "), scope)
        verified = lambda user: scope["claim"](SimpleNamespace(user=user))["email_verified"]
        self.assertTrue(verified(person()))
        self.assertTrue(verified(person(attributes={"face": {"device": True}, "invitation": "original"})))
        with patch.object(work_mail, "post") as send:
            for user in [person(is_active=False), person(last_login=None), person(email="another@workshop.test"),
                         person(attributes={"invitation": "open"}), person(attributes={"face": None})]:
                self.assertFalse(verified(user))
                work_mail.deliver(user, PORTAL, SUBJECT)
            send.assert_not_called()

    def test_only_a_certain_transient_failure_retries(self):
        for result, retry in [("sent", False), ("unsure", False), ("refused 550", False),
                              ("refused 452", True), ("relay TimeoutError", True)]:
            with patch.object(work_mail, "post", return_value=result) as send:
                self.assertEqual(work_mail.deliver(person(), PORTAL, SUBJECT), {"retry": retry})
                send.assert_called_once_with({"to": [ADDRESS], "subject": SUBJECT,
                                              "text": PORTAL + "/pendiente/"}, announce=False)


if __name__ == "__main__":
    unittest.main()
