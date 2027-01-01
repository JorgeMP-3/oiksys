"""Private Authentik adapter for enrolment, sign-out and operator recovery."""
from datetime import timedelta
from email.message import EmailMessage
from html import escape
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import sys
from threading import Lock
import uuid

from django.db import connections, transaction
from django.db.models import Q
from django.utils.timezone import now
from authentik.brands.models import Brand
from authentik.core.models import AuthenticatedSession, User
from authentik.flows.models import FlowToken
from authentik.flows.planner import FlowPlan
from authentik.providers.oauth2.id_token import hash_session_key
from authentik.stages.authenticator_totp.models import TOTPDevice
from authentik.stages.authenticator_webauthn.models import WebAuthnDevice

sys.path.insert(0, "/app")
from configure import company, configure, rename, TEXT, PORTAL, ZONE
from invitation_mail import invitation
from work_mail import deliver
from relay import relay

CREDENTIAL = "Bearer " + Path("/run/secrets/door").read_text()
if not re.fullmatch("Bearer [0-9a-f]{80}", CREDENTIAL):
    raise RuntimeError("Invalid invitation credential")


class Rejected(Exception):
    pass


def check(ok):
    if not ok:
        raise Rejected()


def identifier(value):
    try:
        check(isinstance(value, str) and str(uuid.UUID(value)) == value)
        return value
    except ValueError:
        raise Rejected() from None


def recovery_message(address, url):
    subject, reason, button = TEXT["recoverSubject"], TEXT["recover"], TEXT["recoverButton"]
    name = company()
    lines = [reason.format(company=name), TEXT["app"], TEXT["time"]]
    message = EmailMessage()
    message["From"] = os.environ["SMTP_FROM"]
    message["To"] = address
    message["Subject"] = subject.format(company=name)
    message.set_content("\n\n".join([message["Subject"], *lines, url]) + "\n")
    # Keep a plain text alternative. No images, fonts or tracking requests leave the mail reader.
    message.add_alternative(f"""
<html lang="es"><body style="margin:0;padding:24px;background:#eceef2;color:#0b0b0f">
<main style="max-width:480px;margin:auto;padding:28px;background:white;border-top:4px solid #0047ff;font:16px/1.5 Archivo,Arial,sans-serif">
<strong style="font-family:'JetBrains Mono',monospace;color:#0047ff">OikSys</strong>
<h1 style="font-size:24px">{escape(message['Subject'])}</h1>
{"".join(f"<p>{escape(line)}</p>" for line in lines)}
<a href="{escape(url)}" style="display:inline-block;padding:10px 18px;background:#0047ff;color:white;font-weight:600;text-decoration:none">{escape(button)}</a>
</main></body></html>""", subtype="html")
    return message


def reset(user):
    FlowToken.objects.including_expired().filter(user=user).delete()
    TOTPDevice.objects.filter(user=user).delete()
    WebAuthnDevice.objects.filter(user=user).delete()
    user.set_unusable_password()
    user.attributes.pop("grant", None)


def sign_out(user, sid=None):
    # Use Authentik's own session deletion hooks. Older portal sessions have no sid.
    for session in AuthenticatedSession.objects.filter(user=user):
        if sid is None or hmac.compare_digest(hash_session_key(session.session_id), sid):
            session.delete()


def inviter(data):
    """The name of who invites, if the portal gives it. An owner who gave no name has only that word."""
    if "invita" not in data:
        return None
    who = data["invita"]
    check(isinstance(who, str) and 1 <= len(who.strip()) <= 150)
    return None if who == TEXT["owner"] else who


def issue(user, request_id, who=None, recovery=False):
    check(user.is_active and (recovery or user.last_login is None))
    if user.attributes.get("delivery") == request_id:
        return
    reset(user)
    sent = now()
    expires = sent + timedelta(hours=24)
    user.attributes.update(delivery=request_id, grant={"expires": expires.timestamp()})
    if who and not recovery:
        user.attributes["grant"].update(inviter=who, sent=sent.timestamp())
    if recovery:
        sign_out(user)
        user.attributes["grant"]["recovery"] = now().timestamp()
    user.save()
    flow = Brand.objects.get(default=True).flow_recovery
    if not flow or flow.slug != "company-activate":
        raise RuntimeError("Activation not configured")
    # The flow reads this grant on every step, gives it another key when the person goes on and deletes it at the end.
    # Resuming the plan of a token instead would spend the link on the first page and add to it whatever plan the
    # browser already had.
    token = FlowToken.objects.create(identifier="invite-" + str(user.uuid), user=user, flow=flow, expires=expires,
                                     _plan=FlowToken.pickle(FlowPlan(flow.pk.hex)))
    # Whoever never entered has nothing to recover: theirs is still the invitation.
    url = "https://" + os.environ["LOGIN"] + "/if/flow/company-activate/?invitation_token=" + token.key
    if recovery and user.last_login is not None:
        message = recovery_message(user.email, url)
    else:
        message = invitation(TEXT, sender=os.environ["SMTP_FROM"], address=user.email, recipient=user.name,
                             company=company(), who=who, expires=expires, zone=ZONE, url=url)
    with relay() as smtp:
        smtp.send_message(message)


@transaction.atomic
def handle(path, data):
    check(isinstance(data, dict))
    if path == "/company":
        name = data.get("name")
        check(set(data) == {"name"} and isinstance(name, str) and 1 <= len(name.strip()) <= 60 and name.isprintable())
        rename(name)
        return {"ok": True}
    users = User.objects.select_for_update()
    if path == "/invitar":
        check(set(data) - {"invita"} == {"solicitud", "nombre", "correo", "admin"})
        who = inviter(data)
        request_id = identifier(data["solicitud"])
        email, name = data["correo"], data["nombre"]
        check(isinstance(email, str) and len(email) <= 254
              and re.fullmatch(r"[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}", email))
        check(isinstance(name, str) and 1 <= len(name.strip()) <= 150 and isinstance(data["admin"], bool))
        user = users.filter(attributes__invitation=request_id).first()
        if user is None:
            check(not users.filter(Q(email__iexact=email) | Q(username__iexact=email)).exists())
            user = User.objects.create(username=email, email=email, name=name, is_active=True,
                                       attributes={"invitation": request_id})
            issue(user, request_id, who)
        check(user.email == email and user.name == name and user.is_active)
        return {"subject": str(user.uuid), "completada": user.last_login is not None,
                "expires_at": int(user.attributes["grant"]["expires"] * 1000)}
    if path == "/suspend":
        check(set(data) == {"solicitud"})
        # Only the original invitation can select the account. A replacement
        # identity link is not authority to close someone else's sessions.
        user = users.get(attributes__invitation=identifier(data["solicitud"]))
        sign_out(user)
        grant = user.attributes.get("grant", {})
        if user.last_login is None or user.last_login.timestamp() <= grant.get("recovery", 0):
            reset(user)
        else:
            FlowToken.objects.including_expired().filter(user=user).delete()
            user.attributes.pop("grant", None)
        user.attributes.pop("delivery", None)
        user.save()
        return {"ok": True}
    if path == "/anular":
        check(set(data) == {"solicitud"})
        user = users.filter(attributes__invitation=identifier(data["solicitud"])).first()
        if user:
            check(user.last_login is None)
            reset(user)
            user.is_active = False
            user.email = user.name = ""
            user.username = "cancelled-" + str(user.uuid)
            user.attributes = {"invitation": user.attributes["invitation"]}
            user.save()
        return {"ok": True}
    user = users.filter(uuid=identifier(data.get("subject"))).first()
    check(user and user.is_active and user.attributes.get("invitation"))
    if path == "/logout":
        check(set(data) == {"subject", "sid"})
        sid = data["sid"]
        check(sid is None or isinstance(sid, str) and re.fullmatch("[a-f0-9]{64}", sid))
        sign_out(user, sid)
    elif path == "/recover":
        check(set(data) == {"subject", "email", "solicitud"} and data["email"] == user.email)
        issue(user, identifier(data["solicitud"]), recovery=True)
    elif path == "/reenviar":
        check(set(data) - {"invita"} == {"subject", "solicitud"})
        issue(user, identifier(data["solicitud"]), inviter(data))
        return {"ok": True, "expires_at": int(user.attributes["grant"]["expires"] * 1000)}
    else:
        # The installation requires a second factor of everyone. Lifting a role requirement
        # can never weaken this independent site-wide minimum.
        check(path == "/grupo-mfa" and set(data) == {"subject", "opcional"}
              and isinstance(data["opcional"], bool))
    return {"ok": True}


# Keep the existing serial order of account commands. A slow relay for a work notice must never
# hold up signing out or suspending an account, or hold a database lock.
accounts = Lock()
delivery = Lock()


def notice(data):
    check(isinstance(data, dict) and set(data) == {"subject", "email"})
    user = User.objects.filter(uuid=identifier(data["subject"]), is_active=True).first()
    check(user and user.email == data["email"])
    if not delivery.acquire(blocking=False):
        return {"retry": True}
    try:
        return deliver(user, PORTAL, TEXT["workWaiting"])
    finally:
        delivery.release()


class Door(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        try:
            self.connection.settimeout(10)
            status, body = 401, {}
            if hmac.compare_digest(self.headers.get("Authorization", ""), CREDENTIAL):
                size = int(self.headers.get("Content-Length", "0"))
                check(0 < size <= 4096 and self.headers.get_content_type() == "application/json")
                data = json.loads(self.rfile.read(size))
                if self.path == "/notice":
                    status, body = 200, notice(data)
                else:
                    with accounts:
                        status, body = 200, handle(self.path, data)
        except (Rejected, json.JSONDecodeError):
            status, body = 409, {}
        except Exception as error:
            print("Invitation unavailable:", type(error).__name__, flush=True)
            status, body = 503, {}
        finally:
            connections.close_all()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(body).encode())


configure()
ThreadingHTTPServer(("0.0.0.0", 8082), Door).serve_forever()
