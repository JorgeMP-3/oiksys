"""Private Authentik adapter for enrolment, sign-out and operator recovery."""
from datetime import timedelta
from email.message import EmailMessage
from html import escape
import hmac
from http.server import BaseHTTPRequestHandler, HTTPServer
from importlib import import_module
import json
import os
from pathlib import Path
import re
import secrets
import smtplib
import ssl
import sys
from urllib.parse import quote
import uuid

from django.conf import settings
from django.contrib.auth.models import AnonymousUser
from django.db import close_old_connections, transaction
from django.db.models import Q
from django.test import RequestFactory
from django.utils.timezone import now
from authentik.brands.models import Brand
from authentik.core.models import AuthenticatedSession, User
from authentik.flows.models import FlowToken
from authentik.flows.planner import FlowPlanner, PLAN_CONTEXT_PENDING_USER
from authentik.flows.views.executor import QS_KEY_TOKEN
from authentik.providers.oauth2.id_token import hash_session_key
from authentik.stages.authenticator_totp.models import TOTPDevice

sys.path.insert(0, "/app")
from configure import COMPANY, configure, TEXT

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


def send(address, url):
    message = EmailMessage()
    message["From"] = os.environ["SMTP_FROM"]
    message["To"] = address
    message["Subject"] = TEXT["subject"].format(company=COMPANY)
    message.set_content(f'{message["Subject"]}\n\n{TEXT["body"]}\n\n{url}\n')
    # Keep a plain text alternative. No images, fonts or tracking requests leave the mail reader.
    message.add_alternative(f"""
<html lang="es"><body style="margin:0;padding:24px;background:#eceef2;color:#0b0b0f">
<main style="max-width:480px;margin:auto;padding:28px;background:white;border-top:4px solid #0047ff;font:16px/1.5 Archivo,Arial,sans-serif">
<strong style="font-family:'JetBrains Mono',monospace;color:#0047ff">OikSys</strong>
<h1 style="font-size:24px">{escape(message['Subject'])}</h1>
<p>{escape(TEXT['body'])}</p>
<a href="{escape(url)}" style="display:inline-block;padding:10px 18px;background:#0047ff;color:white;font-weight:600;text-decoration:none">{escape(TEXT['button'])}</a>
</main></body></html>""", subtype="html")
    with smtplib.SMTP(os.environ["SMTP_HOST"], int(os.environ["SMTP_PORT"]), timeout=8) as smtp:
        if os.environ["LAB"] != "1":
            smtp.starttls(context=ssl.create_default_context())
            smtp.login(os.environ["SMTP_USER"], Path("/run/secrets/smtp").read_text())
        smtp.send_message(message)


def reset(user):
    FlowToken.objects.including_expired().filter(user=user).delete()
    TOTPDevice.objects.filter(user=user).delete()
    user.set_unusable_password()
    user.attributes.pop("grant", None)


def sign_out(user, sid=None):
    # Use Authentik's own session deletion hooks. Older portal sessions have no sid.
    for session in AuthenticatedSession.objects.filter(user=user):
        if sid is None or hmac.compare_digest(hash_session_key(session.session_id), sid):
            session.delete()


def issue(user, request_id, recovery=False):
    check(user.is_active and (recovery or user.last_login is None))
    if user.attributes.get("delivery") == request_id:
        return
    reset(user)
    expires = now() + timedelta(hours=24)
    nonce = secrets.token_urlsafe(32)
    user.attributes.update(delivery=request_id, grant={"nonce": nonce, "expires": expires.timestamp()})
    if recovery:
        sign_out(user)
        user.attributes["grant"]["recovery"] = now().timestamp()
    user.save()
    request = RequestFactory().get("/")
    request.user = AnonymousUser()
    request.session = import_module(settings.SESSION_ENGINE).SessionStore()
    request.brand = Brand.objects.get(default=True)
    flow = request.brand.flow_recovery
    if not flow or flow.slug != "company-activate":
        raise RuntimeError("Activation not configured")
    planner = FlowPlanner(flow)
    planner.allow_empty_flows = True
    plan = planner.plan(request, {PLAN_CONTEXT_PENDING_USER: user, "grant": nonce})
    token = FlowToken.objects.create(identifier="invite-" + str(user.uuid), user=user, flow=flow,
                                     _plan=FlowToken.pickle(plan), revoke_on_execution=True, expires=expires)
    next_path = "/if/flow/company-activate/?" + QS_KEY_TOKEN + "=" + token.key
    send(user.email, "https://" + os.environ["LOGIN"] + "/if/flow/company-start/?next=" + quote(next_path, safe=""))


@transaction.atomic
def handle(path, data):
    check(isinstance(data, dict))
    users = User.objects.select_for_update()
    if path == "/invitar":
        check(set(data) == {"solicitud", "nombre", "correo", "admin"})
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
            issue(user, request_id)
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
        check(set(data) == {"subject", "solicitud"})
        issue(user, identifier(data["solicitud"]))
        return {"ok": True, "expires_at": int(user.attributes["grant"]["expires"] * 1000)}
    else:
        # The installation requires TOTP for everyone. Lifting a role requirement
        # can never weaken this independent site-wide minimum.
        check(path == "/grupo-mfa" and set(data) == {"subject", "opcional"}
              and isinstance(data["opcional"], bool))
    return {"ok": True}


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
                status, body = 200, handle(self.path, json.loads(self.rfile.read(size)))
        except (Rejected, json.JSONDecodeError):
            status, body = 409, {}
        except Exception as error:
            print("Invitation unavailable:", type(error).__name__, flush=True)
            status, body = 503, {}
        finally:
            close_old_connections()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(body).encode())


configure()
HTTPServer(("0.0.0.0", 8082), Door).serve_forever()
