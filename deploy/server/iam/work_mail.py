"""The address proved by activation, and the only work message the gateway accepts."""
from post import post


# The stock mapping always says false. Here only an invitation creates a user, with its address
# as immutable username. ENTER writes "face" (also for codes) only as it consumes the emailed
# link and checks the device. A changed address or an incomplete enrolment proves nothing.
EMAIL = """
user = request.user
return {
    "email": user.email,
    "email_verified": bool(user.is_active and user.last_login and user.email and user.email == user.username
                           and user.attributes.get("invitation") and "face" in user.attributes),
}
"""


def deliver(user, portal, subject):
    if not (user.is_active and user.last_login and user.attributes.get("invitation")
            and "face" in user.attributes and user.username == user.email
            and user.last_login.timestamp() > user.attributes.get("grant", {}).get("recovery", 0)):
        return {"retry": False}
    result = post({"to": [user.email], "subject": subject, "text": portal + "/pendiente/"}, announce=False)
    return {"retry": result.startswith(("relay ", "refused 4"))}
