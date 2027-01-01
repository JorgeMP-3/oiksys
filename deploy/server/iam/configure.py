"""Apply a small, closed set of Authentik flows on the dedicated instance."""
import json
import os
import re
import time
from datetime import timedelta
from pathlib import Path
from urllib.parse import quote

from django.db import transaction
from django.utils.timezone import now
from authentik.brands.models import Brand
from authentik.core.models import Application, User
from authentik.crypto.models import CertificateKeyPair
from authentik.flows.models import Flow, FlowStageBinding, FlowToken
from authentik.policies.expression.models import ExpressionPolicy
from authentik.policies.models import PolicyBinding
from authentik.policies.password.models import PasswordPolicy
from authentik.providers.oauth2.models import OAuth2Provider, RedirectURI, RedirectURIMatchingMode, ScopeMapping
from authentik.stages.authenticator_totp.models import AuthenticatorTOTPStage
from authentik.stages.authenticator_validate.models import AuthenticatorValidateStage
from authentik.stages.authenticator_webauthn.models import AuthenticatorWebAuthnStage
from authentik.stages.deny.models import DenyStage
from authentik.stages.identification.models import IdentificationStage
from authentik.stages.password.models import PasswordStage
from authentik.stages.prompt.models import Prompt, PromptStage
from authentik.stages.redirect.models import RedirectStage
from authentik.stages.user_login.models import UserLoginStage
from authentik.stages.user_logout.models import UserLogoutStage
from authentik.stages.user_write.models import UserWriteStage
from work_mail import EMAIL

TEXT = json.loads(Path("/app/es.json").read_text())
SITE = json.loads(Path("/site.json").read_text())["installation"]
SITE_NAME = SITE["name"]
ZONE = SITE.get("timeZone", "Europe/Madrid")  # an older company has none: the same one as applications.py and nightly.py
PORTAL = "https://" + os.environ["PORTAL"]
CLIENT = "oiksys-app"
SCOPES = ["goauthentik.io/providers/oauth2/scope-" + s for s in ("openid", "email", "profile")]
# Reserve an identifier for a per-source counter. Nobody can type it, because Authentik trims what is typed. The empty one
# is no longer good: Authentik lowers its score each time a page asks a visitor without a name for a face.
# Authentik's ordinary reputation combines successes and failures, caps scores
# per user and does not refresh expired rows on conflict. Count each password
# submission once, before authentication, including retries in an open plan.
COUNTER = " company-login"
ATTEMPTS = 10
# Behind Tailscale Serve each address of a device has a counter of its own: the one that Serve writes. A program that runs
# on the server could write any, so all of them together have a ceiling. What a counter refuses does not reach it, so one
# device cannot spend it: with an IPv4 and an IPv6 address it gets to twenty. Three devices with both do, and nobody else
# signs in with a password for the rest of that minute. With an address for each company there is no ceiling: there the
# proxy sees who asks.
EVERYONE = " company-login-all"
CEILING = 60 if ":" in PORTAL.removeprefix("https://") else 0
WINDOW = 60
LIMIT_EVENT = "company_login_limit"
ALLOW_LOGIN = f"""
from datetime import timedelta
from django.db import transaction
from django.utils.timezone import now
from authentik.events.models import Event
from authentik.policies.reputation.models import Reputation
if request.http_request.method != "POST":
    return True
if "uid_field" not in request.http_request.data:
    # A code typed for a sign-in that another tab has replaced. The next stage says so and what to do.
    request.context["flow_plan"].context["deny_message"] = {TEXT["signInAgain"]!r}
    return False
def count(ip, identifier, limit):
    counters = Reputation.objects.including_expired().select_for_update()
    counter, created = counters.get_or_create(ip=ip, identifier=identifier)
    instant = now()
    if created or counter.expires <= instant:
        counter.score = 0
        counter.expires = instant + timedelta(seconds={WINDOW})
    counter.score += 1
    counter.save(update_fields=["score", "expires", "updated"])
    if counter.score == limit + 1:
        # Which counter it was, never the address: the operator has to know whether to look for one device.
        Event.new("{LIMIT_EVENT}", app="oiksys", counter=identifier.strip()).save()
    return counter.score <= limit
with transaction.atomic():
    if not count(str(ak_client_ip), {COUNTER!r}, {ATTEMPTS}):
        return False
    if not {CEILING} or count("0.0.0.0", {EVERYONE!r}, {CEILING}):
        return True
    # Whoever reads this may have done nothing.
    request.context["flow_plan"].context["deny_message"] = {TEXT["pauseAll"]!r}
    return False
"""
# A failed stage policy skips that stage. Only a password authenticated by the
# configured backend may therefore advance to the factor and session stages.
DENY_UNVERIFIED = """
user = request.context.get("pending_user")
return getattr(user, "backend", None) != "authentik.core.auth.InbuiltBackend"
"""
# The portal can legitimately ask an authenticated user to sign in again.
# Only a login opened directly lacks the provider's application context. The page of the face, and the way back from it, are
# opened directly too, so there the address of the provider to go on to has to ask for a sign-in. One left open in another
# tab before somebody signed in does not ask for it.
# Say whose session is open: whoever reads this may have another account.
DIRECT_LOGIN = f"""
from urllib.parse import urlsplit
from django.http import QueryDict
user = request.http_request.user
following = urlsplit(QueryDict(request.http_request.GET.get("query", "")).get("next", ""))
again = following.path == "/application/o/authorize/" and QueryDict(following.query).get("prompt") == "login"
if not user.is_authenticated or request.context.get("application") or again:
    return False
request.context["flow_plan"].context["deny_message"] = {TEXT["whoseSession"]!r}.format(email=user.email)
return True
"""
# The only link that Authentik puts in the pages that ask for a face is «¿No eres tú?», and it carries where the session says
# that the person was going. There it is the other way in, for whoever cannot use a face: the proxy takes it to this address.
OTHER_WAY = """
def other_way(address):
    going = http.session["authentik/flows/get"].copy()
    going["next"] = address
    http.session["authentik/flows/get"] = going
"""
# As it opens, the page of the face tells Authentik which device it shows, in a request of its own that solves nothing. If that
# one ends after the answer of the face, it writes the session of before over the new one, and the page asks for ever. Its
# reply is not used, so what it leaves in the session is not kept.
NOTICE = """
http = request.http_request
notice = http.method == "POST" and "selected_challenge" in http.data and "webauthn" not in http.data
if notice:
    http.session.save = lambda *args, **kwargs: None
"""
# Sign in with the key of a phone or a computer, which its owner opens with the face, the fingerprint or the PIN. A key says
# in each answer if it has looked at the person. One that has not is refused, here and by Authentik. The key brings the
# account, so there is no name to type. A key of another company of this machine, or one deleted by a recovery, opens nothing.
# An answer to a question that another tab has replaced ends too: the page would go on answering the old one.
# An account has a note of the key that finished its enrolment, and no other opens it: one may still be being saved while a
# recovery runs, and end in the account after it. The note is good while the password is the one of that moment. Nobody can
# type that password, and each recovery writes another, also in the releases that know nothing of keys and leave them there.
FACE_LOGIN = f"""
import hashlib, json
from urllib.parse import urlencode
from django.http import QueryDict
from webauthn.helpers import base64url_to_bytes
from authentik.stages.authenticator_webauthn.models import WebAuthnDevice
from authentik.stages.authenticator_webauthn.stage import PLAN_CONTEXT_WEBAUTHN_CHALLENGE as QUESTION
{NOTICE}
plan = request.context["flow_plan"].context
{OTHER_WAY}
keys = WebAuthnDevice.objects.filter(user__is_active=True)
if http.user.is_authenticated:
    keys = keys.filter(user=http.user)
answer = http.data.get("webauthn") if http.method == "POST" else None
if answer is None:
    good = not http.user.is_authenticated or keys.exists()
else:
    flags = base64url_to_bytes(answer["response"]["authenticatorData"])[32]
    key = keys.filter(credential_id=answer["id"]).first()
    good = bool(flags & 4) and bool(key) and key.user.attributes.get("face") == dict(
        key=key.credential_id, password=hashlib.sha256(key.user.password.encode()).hexdigest())
    asked = json.loads(base64url_to_bytes(answer["response"]["clientDataJSON"]))["challenge"]
    if good and base64url_to_bytes(asked) != plan.get(QUESTION):
        plan["deny_message"] = {TEXT["faceAgain"]!r}
        good = False
if good:
    following = QueryDict(http.GET.get("query", "")).get("next", "")
    other_way("/if/flow/company-login/?" + urlencode(dict(next=following)))
    plan["pending_user_identifier"] = {TEXT["faceWho"]!r}
return good
"""
# Only a key that Authentik has checked may go on to the session. A failed policy skips its stage. The notice does not either.
DENY_FACE = f"""
{NOTICE}
return notice or request.context["flow_plan"].context.get("auth_method") != "auth_webauthn_pwl"
"""
# Once somebody goes on, how long an enrolment left halfway stays open in that browser. The first page says it too.
MINUTES = 15
# After the last answer, how many seconds the browser has to ask for the end of the enrolment, which it does by itself.
LOST = 60
# All the tabs of a browser share one Authentik session, and a session holds a single plan. Each request carries the
# address of its own tab, and with it the invitation that the person has in front of them. Every step compares it with
# the plan before showing or saving anything, so what they type can only reach that account.
TAB = """
from django.http import QueryDict
from authentik.flows.models import FlowToken
http = request.http_request
plan = request.context["flow_plan"].context
address = QueryDict(http.GET.get("query", ""))
# Authentik hides this name in its record of events, as it does with everything called token.
link = address.get("invitation_token")
# The portal sends the browser back with the state of the plan. It never sees the link.
if not link and address.get("state") and address["state"] == plan.get("state"):
    link = plan["invitation_token"]
# Going on spends the link: its grant takes another key, which only this browser has. It is in the plan, and in the
# session in case another tab replaces the plan. Whoever goes on with another link leaves a new session here, and an
# enrolment left halfway is of no use to anybody who has signed in.
started = http.session.get("company_started", {})
if plan.get("key") and plan["invitation_token"] == link:
    started = http.session["company_started"] = dict(link=link, key=plan["key"])
elif http.user.is_authenticated:
    started = {}
keys = [link, started["key"]] if link and started.get("link") == link else [link]
grant = FlowToken.objects.filter(key__in=keys, flow__slug="company-activate", user__is_active=True).first()
# Only finishing ends a link, and it deletes it. A sign-in does not: one that was under way when the recovery was asked for
# may end after it.
mine = bool(grant) and plan.get("invitation_token") == link
if mine:
    plan["pending_user"] = grant.user
# The enrolment of this tab has just signed its person in, and nobody else since.
entered = bool(plan.get("finished")) and plan["invitation_token"] == link and plan.get("pending_user") == http.user
"""
# From the password on, nobody may be signed in here, neither in Authentik nor in the portal.
INSIDE = TAB + """
mine = mine and bool(plan.get("portal_closed")) and not http.user.is_authenticated
"""
# The first page has done its work once the portal is closed. The password asked again does not come back to it.
FIRST = TAB + """
return mine and not plan.get("portal_closed")
"""
EXPIRED = TAB + f"""
if grant or entered:
    return False
message = {TEXT["reopen"]!r} if address.get("state") else {TEXT["expired"]!r}
if http.user.is_authenticated:
    message += " " + {TEXT["whoseSession"]!r}.format(email=http.user.email)
plan["deny_message"] = message
# The plan may be that of another tab. This page is not about its person.
plan.pop("pending_user", None)
return True
"""
# Start this tab again from its first page if the plan belongs to another invitation, if somebody has signed in since
# or if it was lost. The page says so. Only a request with nothing typed in it may begin a new plan.
# Authentik starts again with what the plan has: nothing, except when the page of the code was loaded again (CODE). That
# account goes back only to its password, and the one of before is gone: the page would show it.
OTHER = """
if mine and plan.pop("asked", 0) > 1:
    plan.pop("prompt_data", None)
    plan["again"] = True
    return True
if (mine and not plan.get("late")) or entered:
    return False
typed = http.method == "POST" and {"password", "code", "response"} & set(http.data)
if "invitation_token" not in plan and not typed:
    plan.update(invitation_token=link, pending_user=grant.user)
    return False
if http.method == "POST" or plan.get("late"):
    http.session["company_again"] = str(grant.user.uuid)
plan.clear()
return True
"""
# Signing out replaces the session, and only its answer brings the browser the new one. If that answer is lost, so is all
# that the session kept. So this step only prepares the key, and the next request, which already comes with the new
# session, spends the link. Whoever starts again with a link they had spent has nobody to sign out, and keeps the session.
LEAVE = TAB + """
import secrets
# The first page has done its work. Its text has the link inside, and Authentik copies into its record of events what the
# pages held when it saves a password.
plan.pop("prompt_data", None)
if not mine or grant.key != link:
    return False
plan["key"] = secrets.token_urlsafe(48)
return True
"""
# The portal keeps its own session in this browser, and only its own address can remove that cookie. Go there and back
# before asking for a password. The signature leaves out addresses that Authentik did not make.
# This is also the step that spends the link. If two browsers press at once only one changes the key, and the other finds
# a dead link. Nobody has finished with this grant, so a factor confirmed here belongs to an attempt that was abandoned.
PORTAL_SESSION = TAB + f"""
import hashlib, hmac, secrets, time
from datetime import timedelta
from urllib.parse import urlencode
from django.utils.timezone import now
from authentik.core.models import Token
from authentik.providers.oauth2.models import OAuth2Provider
from authentik.stages.authenticator_totp.models import TOTPDevice
from authentik.stages.authenticator_webauthn.models import WebAuthnDevice
if mine and address.get("state"):
    plan["portal_closed"] = True
    plan["redirect_stage_target"] = "/if/flow/company-activate/?" + urlencode(dict(invitation_token=link))
    return True
if mine and address.get("way") == "codes":
    plan["codes"] = True
if not mine or plan.get("portal_closed"):
    plan.pop("redirect_stage_target", None)
    return False
plan.setdefault("key", grant.key)
if plan["key"] == link or not Token.objects.filter(pk=grant.pk, key__in=[link, plan["key"]]).update(
        key=plan["key"], expires=now() + timedelta(minutes={MINUTES})):
    del plan["key"]
    return False
TOTPDevice.objects.filter(user=grant.user).delete()
WebAuthnDevice.objects.filter(user=grant.user).delete()
plan["state"] = str(int(time.time()) + 300) + "." + secrets.token_urlsafe(32)
key = OAuth2Provider.objects.get(name={CLIENT!r}).client_secret.encode()
proof = hmac.new(key, ("leave:" + plan["state"]).encode(), hashlib.sha256).hexdigest()
plan["redirect_stage_target"] = {PORTAL!r} + "/auth/oidc/leave?" + urlencode(dict(state=plan["state"], proof=proof))
return True
"""
# The device keeps a key for this account, and that is all the enrolment. Authentik asks it to look at the person, but saves
# the key even if it says that it has not. That key would be somebody's without anybody's face, so it is not saved, and the
# person goes on with a password and codes. So does whoever asks for them, here or on the first page.
FACE = INSIDE + f"""
import time
from urllib.parse import urlencode
from webauthn.helpers import base64url_to_bytes, parse_attestation_object
{OTHER_WAY}
if not mine:
    return False
if address.get("way") == "codes":
    plan["codes"] = True
if plan.get("codes"):
    return False
other_way("/if/flow/company-activate/?" + urlencode(dict(invitation_token=link, way="codes")))
if http.method != "POST":
    return True
plan["codes"] = True
answer = parse_attestation_object(base64url_to_bytes(http.data["response"]["response"]["attestationObject"]))
plan["codes"] = not answer.auth_data.flags.uv
plan["face"] = http.data["response"]["id"]
plan["answered"] = time.time()
return not plan["codes"]
"""
CODES = INSIDE + """
from authentik.stages.authenticator_webauthn.models import WebAuthnDevice
mine = mine and not WebAuthnDevice.objects.filter(user=grant.user, credential_id=plan.get("face")).exists()
"""
# The page of the code is shown once for each password. Whoever sits down at one that somebody left loads it again, or opens
# the mail: they would type a code and be in, and the person would sign in later as always, without noticing. So it goes back
# to the password (OTHER). The key stays the same, for whoever went to their code app and finds that the phone has loaded the
# page again. A page that is still open cannot be told from the person in front of it.
CODE = CODES + """
import time
if http.method == "POST":
    plan["answered"] = time.time()
else:
    plan["asked"] = plan.get("asked", 0) + 1
return mine and plan.get("asked", 0) < 2
"""
# The account is complete: from here on the link is worth nothing, and the person is in. They have just shown their face, or
# chosen the password and typed a good code, in this browser and for this account. The browser asks for this step by itself
# as soon as that answer is taken. If it comes later, somebody has loaded the page again after an answer that was lost, and it
# may be another person: they start again from the first page.
# Continuing deleted every earlier key and factor. A key of an earlier attempt can still arrive late, so only the one that this
# enrolment saved counts, and the account keeps a note of it. Without a key or a factor, nobody is signed in. The account is
# locked meanwhile, as `recover` does: if that one comes first, the grant is gone and nobody finishes. A session from before
# that ended up here, because its sign-in was under way during the recovery, ends too.
# The portal lets somebody administer only if the sign-in says that it had a second factor. Authentik reads that from here,
# where its own sign-in writes it: a key counts as one, because it is a device and what opens it. The same request signs them
# in: if its answer is lost, they sign in from the portal.
ENTER = INSIDE + f"""
import hashlib, time
from django.db import transaction
from authentik.core.models import AuthenticatedSession, User
from authentik.stages.authenticator_totp.models import TOTPDevice
from authentik.stages.authenticator_webauthn.models import WebAuthnDevice
if not mine:
    return False
if time.time() - plan.get("answered", 0) > {LOST}:
    plan["late"] = True
    return False
plan["redirect"] = {PORTAL + "/auth/oidc/login"!r}
with transaction.atomic():
    person = User.objects.select_for_update().get(pk=grant.user.pk)
    keys = WebAuthnDevice.objects.filter(user=person)
    key = keys.filter(credential_id=plan.get("face")).first()
    device = key or TOTPDevice.objects.filter(user=person, confirmed=True).first()
    if not device or not FlowToken.objects.filter(pk=grant.pk).delete()[0]:
        return False
    keys.exclude(pk=key and key.pk).delete()
    for session in AuthenticatedSession.objects.filter(user=person):
        session.delete()
    person.attributes["face"] = key and dict(
        key=key.credential_id, password=hashlib.sha256(person.password.encode()).hexdigest())
    User.objects.filter(pk=person.pk).update(attributes=person.attributes)
plan["auth_method"] = "auth_webauthn_pwl" if key else "password"
plan["auth_method_args"] = dict(mfa_devices=[device])
plan["finished"] = True
return True
"""
# «¿No eres tú?» and «Volver al portal»: whoever leaves by them ends what was halfway in this browser. Opening this flow
# has already replaced the plan.
CANCEL = """
from authentik.flows.models import FlowToken
started = request.http_request.session.pop("company_started", None)
if started:
    FlowToken.objects.filter(key=started["key"], flow__slug="company-activate").delete()
return True
"""
# Prompts show HTML. An address cannot carry any, and it is escaped all the same.
ACCOUNT = f"""
from django.utils.html import escape
return {TEXT["account"]!r}.format(email="<strong>" + escape(user.email) + "</strong>")
"""
# The page of the password also says why it comes back.
CHOOSE = ACCOUNT.replace("return ", "account = ", 1) + f"""
again = http_request.session["authentik/flows/plan"].context.get("again")
return account + ("<br><br>" + {TEXT["passwordAgain"]!r} if again else "")
"""
# The start prompt runs after the invitation and tab checks. Use only its pending account,
# never the person who happens to be signed in, and treat every name as text.
WELCOME = f"""
from datetime import datetime
from zoneinfo import ZoneInfo
from django.utils.html import escape
from authentik.brands.models import Brand
company = Brand.objects.get(default=True).attributes.get("company", {SITE_NAME!r})
grant = user.attributes.get("grant", {{}})
who = grant.get("inviter", "")
given = user.name.strip().split()[0] if user.name.strip() and user.name != {TEXT["owner"]!r} else ""
title = ({TEXT["place"]!r} if given else {TEXT["placeWithoutName"]!r}).format(name=given, company=company)
if "recovery" in grant and user.last_login:
    title = {TEXT["recoverSubject"]!r}.format(company=company)
by = ""
if who and grant.get("sent"):
    zone = ZoneInfo({ZONE!r})
    sent = datetime.fromtimestamp(grant["sent"], zone)
    day = (datetime.now(zone).date() - sent.date()).days
    when = ({TEXT["sentToday"]!r} if day == 0 else {TEXT["sentYesterday"]!r}).format(hour=sent.strftime("%H:%M"))
    if day not in (0, 1):
        when = sent.strftime("%d/%m/%Y %H:%M")
    words = who.split()
    initials = "".join(word[0] for word in words[:2]).upper()
    by = ('<span class="ok-by"><b aria-hidden="true">' + escape(initials) + '</b><span>' +
          escape({TEXT["who"]!r}.format(who=who)) + '<small>' + escape(when) + '</small></span></span>')
return ('<span class="ok-brand"><b>OikSys</b><span>' + escape(company) + '</span></span>' +
        '<strong class="ok-place" role="heading" aria-level="1">' + escape(title) + '</strong>' + by)
"""
START = f"""
again = http_request.session.get("company_again") == str(user.uuid)
from urllib.parse import urlencode
from django.http import QueryDict
from django.utils.html import escape
address = QueryDict(http_request.GET.get("query", ""))
codes = address.get("way") == "codes"
other = dict(invitation_token=address.get("invitation_token", ""), **({{}} if codes else dict(way="codes")))
switch = ('<a class="ok-other" href="?' + escape(urlencode(other)) + '">' +
          ({TEXT["useFace"]!r} if codes else {TEXT["useCodes"]!r}) + '</a>')
notice = '<span class="ok-again">' + {TEXT["again"]!r} + '</span>' if again else ""
account = {TEXT["account"]!r}.format(email="<strong>" + escape(user.email) + "</strong>")
if codes:
    explanation = ('<strong class="ok-heading" role="heading" aria-level="2">{TEXT["startCodes"]}</strong><span>{TEXT["codes"]}</span>' +
                   '<span>{TEXT["applications"]}</span>')
    caution = ""
else:
    explanation = ('<strong class="ok-heading" role="heading" aria-level="2">{TEXT["start"]}</strong><span>{TEXT["unlock"]}</span>' +
                   '<span class="ok-ways"><b>{TEXT["face"]}</b><b>{TEXT["finger"]}</b><b>{TEXT["pin"]}</b></span>' +
                   '<span>{TEXT["saveKey"]} <b>{TEXT["acceptKey"]}</b></span>')
    caution = {TEXT["guardPin"]!r} + " "
return ('<span class="ok-intro">' + notice + explanation + '</span>' +
        '<span class="ok-account">' + account + '</span><small class="ok-warning">' + caution +
        {TEXT["window"]!r} + '</small>' + switch)
"""


# An account with a link waiting enters only by that link. `recover` sends its mail before it lets go of the account, and that
# may take seconds, in which a sign-in still sees the keys and the password of before. So the door to the portal waits for it
# and looks again.
WAITING = f"""
from django.db import transaction
from authentik.core.models import User
from authentik.flows.models import FlowToken
with transaction.atomic():
    person = User.objects.select_for_update().get(pk=request.user.pk)
    waiting = FlowToken.objects.filter(user=person, flow__slug="company-activate").exists()
if waiting:
    ak_message({TEXT["waiting"]!r})
return not waiting
"""


def stage(model, name, **values):
    return model.objects.update_or_create(name="company-" + name, defaults=values)[0]


def flow(name, title, kind, stages=()):
    slug = "company-" + name
    obj, _ = Flow.objects.update_or_create(slug=slug, defaults=dict(
        name=slug, title=title, designation=kind, background="",
        authentication="require_authenticated" if kind == "authorization" else "none"))
    if stages:
        FlowStageBinding.objects.filter(target=obj).delete()
        for order, item in enumerate(stages, 1):
            FlowStageBinding.objects.create(target=obj, stage=item, order=order * 10)
    return obj


def company():
    """The name of now. The portal tells it, and it is kept here. Until then it is the one of the site folder."""
    return Brand.objects.get(default=True).attributes.get("company", SITE_NAME)


def titles(name):
    """The flows whose title says the name of the company."""
    sign_in = TEXT["signIn"].format(company=name)
    return dict(login=sign_in, face=sign_in, activate=TEXT["activate"].format(company=name),
                cancel=name, authorize=name)


def rename(name):
    """Change the name everywhere it is read. Nothing else moves: whoever is signing in or enrolling goes on."""
    for key, title in titles(name).items():
        Flow.objects.filter(slug="company-" + key).update(title=title)
    Application.objects.filter(slug=CLIENT).update(name=name)
    brand = Brand.objects.select_for_update().get(default=True)
    brand.branding_title = brand.attributes["company"] = name
    brand.branding_custom_css = theme(name)
    brand.save()


def policy(name, expression):
    return ExpressionPolicy.objects.update_or_create(name="company-" + name, defaults=dict(expression=expression))[0]


def activation(title, steps):
    """Each step first refuses a dead link and then restarts a tab that the plan does not belong to."""
    obj = flow("activate", title, "recovery")
    expired = stage(DenyStage, "expired", deny_message=TEXT["reopen"]), policy("expired", EXPIRED)
    restart = stage(DenyStage, "other")
    keep = []
    # The guards also follow the last step: a tab that loses it still ends in one of them. The numbers stay from one version
    # to the next, for the plans that are open during an update.
    for order, item, rule, inside in [*steps, (80, None, None, True)]:
        other = policy("other-inside" if inside else "other", (INSIDE if inside else TAB) + OTHER)
        # If a check fails to run, refuse. Never skip to the next step.
        for offset, target, rule, invalid, failure in [
                (-2, *expired, "retry", True), (-1, restart, other, "restart_with_context", False),
                (0, item, rule, "retry", False)]:
            if not target:
                continue
            # A plan already open in a browser refers to these by ID, and a binding without policies lets everybody
            # through. A restart of this service keeps them.
            binding, _ = FlowStageBinding.objects.update_or_create(
                target=obj, stage=target, order=order + offset, defaults=dict(
                    evaluate_on_plan=False, re_evaluate_policies=True, policy_engine_mode="all",
                    invalid_response_action=invalid))
            bound, _ = PolicyBinding.objects.update_or_create(target=binding, policy=rule, order=0,
                                                              defaults=dict(negate=False, failure_result=failure))
            PolicyBinding.objects.filter(target=binding).exclude(pk=bound.pk).delete()
            keep.append(binding.pk)
    FlowStageBinding.objects.filter(target=obj).exclude(pk__in=keep).delete()
    return obj


def stage_policy(target, step, expression, failure):
    rule, _ = ExpressionPolicy.objects.update_or_create(name=step.name, defaults=dict(expression=expression))
    binding = FlowStageBinding.objects.get(target=target, stage=step)
    binding.evaluate_on_plan = False
    binding.re_evaluate_policies = True
    binding.save()
    PolicyBinding.objects.update_or_create(target=binding, policy=rule, order=0, defaults=dict(failure_result=failure))


def prompt(name, key, order, kind="static", label="", text="", expression=False):
    return Prompt.objects.update_or_create(name="company-" + name, defaults=dict(
        field_key=key, label=label, type=kind, required=kind == "password", order=order,
        initial_value=text, initial_value_expression=expression))[0]


def theme(name):
    # The gateway has no public files of its own. Pack only the drawings beside the
    # stylesheet, leaving the installation's logo and fonts at their normal addresses.
    folder = Path("/app")
    css = (folder / "theme.css").read_text()
    media_type = "image/svg+xml"

    def drawing(match):
        svg = (folder / match[1]).read_text()
        return f'url("data:{media_type},{quote(svg)}")'

    css = re.sub(r'url\("([a-z]+\.svg)"\)', drawing, css)
    # The label below the mark is installation text. Escape every character for
    # a CSS string, including quotes and anything that could end the style tag.
    labels = dict(TEXT, companyLabel="".join(f"\\{ord(c):x} " for c in name))
    return re.sub(r"\{(\w+)\}", lambda word: labels[word[1]], css)


@transaction.atomic
def apply():
    # A company owner is never an Authentik administrator.
    User.objects.filter(username="akadmin").update(is_active=False)
    password = stage(PasswordStage, "password", backends=["authentik.core.auth.InbuiltBackend"])
    # With a combined form, hiding the match would pre-fill pending_user_identifier
    # only for an unknown address, making two otherwise identical errors differ.
    identify = stage(IdentificationStage, "identify", user_fields=["email"], password_stage=password,
                     case_insensitive_matching=True, pretend_user_exists=True, show_matched_user=True,
                     enrollment_flow=None, recovery_flow=None, passwordless_flow=None)
    keys = stage(AuthenticatorValidateStage, "face", device_classes=["webauthn"], webauthn_user_verification="required",
                 not_configured_action="deny", last_auth_threshold="seconds=0")
    verify = stage(AuthenticatorValidateStage, "verify", device_classes=["totp"],
                   not_configured_action="deny", last_auth_threshold="seconds=0")
    session = stage(UserLoginStage, "session", remember_device="seconds=0", session_duration="hours=8")
    pause = stage(DenyStage, "pause", deny_message=TEXT["pause"])
    signed_in = stage(DenyStage, "signed-in", deny_message=TEXT["alreadySignedIn"])
    name = company()
    title = titles(name)
    login = flow("login", title["login"], "authentication",
                 [signed_in, identify, pause, verify, session])
    stage_policy(login, signed_in, DIRECT_LOGIN, True)
    stage_policy(login, identify, ALLOW_LOGIN, False)
    stage_policy(login, pause, DENY_UNVERIFIED, True)
    refused = stage(DenyStage, "face-refused", deny_message=TEXT["faceRefused"])
    face = flow("face", title["face"], "authentication", [signed_in, keys, refused, session])
    stage_policy(face, signed_in, DIRECT_LOGIN, True)
    stage_policy(face, keys, FACE_LOGIN, False)
    stage_policy(face, refused, DENY_FACE, True)
    identify.passwordless_flow = face
    identify.save()
    # The enrolment used to end in a step that spent the grant and asked for a sign-in. Whoever was halfway when that step
    # goes would end without spending it, for the next person to use. Those enrolments end here.
    if FlowStageBinding.objects.filter(target__slug="company-activate", stage__name="company-done").delete()[0]:
        FlowToken.objects.filter(flow__slug="company-activate", expires__lt=now() + timedelta(minutes=MINUTES)).delete()
    account = prompt("account", "company_account", 0, text=WELCOME, expression=True)
    # A mail preview or a second look changes nothing. This page is where the person agrees to sign out here.
    start = stage(PromptStage, "start")
    start.fields.set([account, prompt("explain", "info", 1, text=START, expression=True)])
    choose = stage(PromptStage, "choose")
    choose.fields.set([prompt("account-again", "company_account", 0, text=CHOOSE, expression=True),
                       prompt("password", "password", 1, "password", TEXT["password"]),
                       prompt("password_repeat", "password_repeat", 2, "password", TEXT["repeat"])])
    length, _ = PasswordPolicy.objects.update_or_create(name="company-length", defaults=dict(
        length_min=12, error_message=TEXT["tooShort"]))
    choose.validation_policies.set([length])
    totp = stage(AuthenticatorTOTPStage, "totp", digits=6)
    save = stage(UserWriteStage, "save", user_creation_mode="never_create")
    portal = stage(RedirectStage, "portal", mode="static", target_static=PORTAL, keep_context=False)
    register = stage(AuthenticatorWebAuthnStage, "key", user_verification="required", resident_key_requirement="required")
    codes = policy("mine", CODES + "return mine")
    activate = activation(title["activate"], [
        (10, start, policy("start", FIRST), False),
        (20, stage(UserLogoutStage, "leave"), policy("leave", LEAVE), False),
        (30, portal, policy("portal", PORTAL_SESSION), False), (35, register, policy("key", FACE), True),
        (40, choose, codes, True), (50, totp, policy("code", CODE), True), (60, save, codes, True),
        (70, session, policy("enter", ENTER), True)])
    cancel = stage(RedirectStage, "cancel", mode="static", target_static=PORTAL, keep_context=False)
    stage_policy(flow("cancel", title["cancel"], "stage_configuration", [cancel]), cancel, CANCEL, False)
    # Links used to have a first page in a flow of their own. The proxy takes them to this one.
    Flow.objects.filter(slug="company-start").delete()
    ExpressionPolicy.objects.filter(name="company-grant").delete()
    authorize = flow("authorize", title["authorize"], "authorization")
    brand = Brand.objects.select_for_update().get(default=True)
    brand.flow_authentication = login
    brand.flow_recovery = activate
    brand.branding_title = name
    brand.branding_logo = brand.branding_favicon = "/static/brand/logo.svg"
    brand.branding_default_flow_background = ""
    brand.branding_custom_css = theme(name)
    # Its own pages are light whatever the device says: the stylesheet only draws the ones of an invitation for both.
    brand.attributes = {"settings": {"locale": "es", "theme": {"base": "light"}}, "company": name}
    brand.save()
    provider, _ = OAuth2Provider.objects.update_or_create(name=CLIENT, defaults=dict(
        client_id=CLIENT, client_secret=Path("/run/secrets/oidc").read_text(), client_type="confidential",
        grant_types=["authorization_code"], authentication_flow=login, authorization_flow=authorize,
        signing_key=CertificateKeyPair.objects.get(name="authentik Self-signed Certificate"),
        issuer_mode="per_provider", sub_mode="user_uuid", include_claims_in_id_token=True,
        access_code_validity="minutes=1", access_token_validity="minutes=5",
        redirect_uris=[RedirectURI(RedirectURIMatchingMode.STRICT, PORTAL + "/auth/oidc/callback")]))
    address, _ = ScopeMapping.objects.update_or_create(name="company-email", defaults=dict(
        scope_name="email", expression=EMAIL))
    provider.property_mappings.set([address, *ScopeMapping.objects.filter(managed__in=SCOPES).exclude(scope_name="email")])
    application, _ = Application.objects.update_or_create(slug=CLIENT, defaults=dict(name=name, provider=provider))
    PolicyBinding.objects.update_or_create(target=application, policy=policy("waiting", WAITING), order=0,
                                           defaults=dict(failure_result=False))


def configure():
    # The worker applies blueprints asynchronously after the server becomes healthy.
    for _ in range(75):
        if (Brand.objects.filter(default=True).exists() and User.objects.filter(username="akadmin").exists()
                and CertificateKeyPair.objects.filter(name="authentik Self-signed Certificate").exists()
                and ScopeMapping.objects.filter(managed__in=SCOPES).count() == len(SCOPES)):
            apply()
            return
        time.sleep(2)
    raise RuntimeError("Authentik blueprints incomplete")
